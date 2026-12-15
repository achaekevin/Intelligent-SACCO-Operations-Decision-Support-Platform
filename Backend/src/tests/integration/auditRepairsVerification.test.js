import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { sequelize } from '../../models/index.js';
import { getJwtAccessSecret, resolveContainedPath } from '../../utils/security.js';
import backupService, { BACKUP_ARCHIVE_DIR } from '../../services/backupService.js';
import standingOrderService from '../../services/standingOrderService.js';
import SmartAlertService from '../../services/SmartAlertService.js';

const signToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: `${user.first_name} ${user.last_name}`,
      role: user.role,
      organizationId: user.organization_id,
      branchId: user.branch_id,
      memberId: user.memberId || null,
      permissions: [],
    },
    getJwtAccessSecret(),
    { expiresIn: '30m' }
  );

describe('Codebase Audit & Repair Regression Verification', () => {
  const app = createApp();
  const suffix = `${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;

  let orgId;
  let branchId;
  let savingsProductId;
  let adminUser;
  let accountantUser;
  let loanOfficerUser;
  let adminToken;
  let accountantToken;
  let officerToken;

  let memberA;
  let memberB;
  let memberAToken;
  let memberBToken;
  let savA;
  let savB;
  let shareA;
  let depositTxIdA;

  const createdUserIds = [];
  const createdMemberIds = [];
  const createdSavIds = [];
  const createdShareIds = [];
  const createdBranchIds = [];
  const createdOrderIds = [];
  const createdPeriodIds = [];
  const createdBackupIds = [];
  const createdBackupFiles = [];
  const createdSettingKeys = [];

  beforeAll(async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations ORDER BY created_at ASC LIMIT 1');
    orgId = orgs[0].id;
    const [branches] = await sequelize.query(
      'SELECT id FROM branches WHERE organization_id = ? ORDER BY created_at ASC LIMIT 1',
      { replacements: [orgId] }
    );
    branchId = branches[0].id;
    const [sProds] = await sequelize.query(
      "SELECT id FROM savings_products WHERE organization_id = ? AND UPPER(status) = 'ACTIVE' LIMIT 1",
      { replacements: [orgId] }
    );
    savingsProductId = sProds[0].id;

    const createUser = async (role, userType, tag) => {
      const id = crypto.randomUUID();
      const email = `audrep-${tag}-${suffix}@sacco.co.ke`;
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'hashed-pw', ?, 'Audit', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id,
            orgId,
            branchId,
            `audrep_${tag}_${suffix}`.slice(0, 48),
            email,
            tag.toUpperCase(),
            `077${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userType,
            role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: tag.toUpperCase(), last_name: 'Audit', role, organization_id: orgId, branch_id: branchId };
    };

    adminUser = await createUser('sacco_admin', 'ADMIN', 'admin');
    accountantUser = await createUser('accountant', 'STAFF', 'acct');
    loanOfficerUser = await createUser('loan_officer', 'STAFF', 'lo');
    const userMemA = await createUser('member', 'MEMBER', 'mema');
    const userMemB = await createUser('member', 'MEMBER', 'memb');

    adminToken = signToken(adminUser);
    accountantToken = signToken(accountantUser);
    officerToken = signToken(loanOfficerUser);

    const createMemberWithAccounts = async (u, tag, numOffset) => {
      const mId = crypto.randomUUID();
      const sId = crypto.randomUUID();
      const shId = crypto.randomUUID();
      const memNo = `AUD-${suffix}-${numOffset}`;
      const natId = `${71 + numOffset}${suffix.slice(0, 6)}`;
      await sequelize.query(
        `INSERT INTO members (id, organization_id, branch_id, user_id, member_number, first_name, last_name, id_number, id_type, status, joined_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'TestMember', ?, 'NATIONAL_ID', 'ACTIVE', CURDATE(), NOW(), NOW())`,
        { replacements: [mId, orgId, branchId, u.id, memNo, tag, natId] }
      );
      createdMemberIds.push(mId);

      await sequelize.query(
        `INSERT INTO member_contacts (id, member_id, contact_type, contact_value, is_verified, created_at)
         VALUES (UUID(), ?, 'PRIMARY_PHONE', ?, 1, NOW()), (UUID(), ?, 'EMAIL', ?, 1, NOW())`,
        { replacements: [mId, `071${numOffset}${suffix}`, mId, u.email] }
      );

      await sequelize.query(
        `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0.00, 'ACTIVE', CURDATE(), NOW(), NOW())`,
        { replacements: [sId, mId, savingsProductId, `SAV-AUD-${suffix}-${numOffset}`, 2500.0] }
      );
      createdSavIds.push(sId);

      await sequelize.query(
        `INSERT INTO share_accounts (id, member_id, account_number, total_shares, share_value, total_amount, status, created_at, updated_at)
         VALUES (?, ?, ?, 10.00, 100.00, 1000.00, 'ACTIVE', NOW(), NOW())`,
        { replacements: [shId, mId, `SHR-AUD-${suffix}-${numOffset}`] }
      );
      createdShareIds.push(shId);

      return { mId, sId, shId };
    };

    const aRec = await createMemberWithAccounts(userMemA, 'Alpha', 1);
    const bRec = await createMemberWithAccounts(userMemB, 'Beta', 2);
    memberA = { ...userMemA, memberId: aRec.mId };
    memberB = { ...userMemB, memberId: bRec.mId };
    savA = aRec.sId;
    savB = bRec.sId;
    shareA = aRec.shId;
    memberAToken = signToken(memberA);
    memberBToken = signToken(memberB);
  }, 60000);

  afterAll(async () => {
    try {
      for (const fname of createdBackupFiles) {
        try {
          const fp = resolveContainedPath(BACKUP_ARCHIVE_DIR, fname);
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        } catch {
          // ignore
        }
      }
      if (createdBackupIds.length > 0) {
        const ph = createdBackupIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM audit_logs WHERE entity_id IN (${ph})`, { replacements: createdBackupIds }).catch(() => {});
        await sequelize.query(`DELETE FROM backup_logs WHERE id IN (${ph})`, { replacements: createdBackupIds }).catch(() => {});
      }
      if (createdSettingKeys.length > 0) {
        const ph = createdSettingKeys.map(() => '?').join(',');
        await sequelize.query(
          `DELETE FROM organization_settings WHERE organization_id = ? AND setting_key IN (${ph})`,
          { replacements: [orgId, ...createdSettingKeys] }
        ).catch(() => {});
      }
      if (createdPeriodIds.length > 0) {
        const ph = createdPeriodIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM financial_periods WHERE id IN (${ph})`, { replacements: createdPeriodIds }).catch(() => {});
      }
      if (createdOrderIds.length > 0) {
        const ph = createdOrderIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM standing_orders WHERE id IN (${ph})`, { replacements: createdOrderIds }).catch(() => {});
      }
      if (createdShareIds.length > 0) {
        const ph = createdShareIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM share_transactions WHERE share_account_id IN (${ph})`, { replacements: createdShareIds }).catch(() => {});
        await sequelize.query(`DELETE FROM share_accounts WHERE id IN (${ph})`, { replacements: createdShareIds }).catch(() => {});
      }
      if (createdSavIds.length > 0) {
        const ph = createdSavIds.map(() => '?').join(',');
        const [txRefs] = await sequelize.query(
          `SELECT transaction_reference FROM deposits WHERE savings_account_id IN (${ph})
           UNION SELECT transaction_reference FROM withdrawals WHERE savings_account_id IN (${ph})`,
          { replacements: [...createdSavIds, ...createdSavIds] }
        );
        const refs = txRefs.map((r) => r.transaction_reference).filter(Boolean);
        if (refs.length > 0) {
          const rph = refs.map(() => '?').join(',');
          await sequelize.query(
            `DELETE FROM transactions WHERE organization_id = ? AND transaction_number IN (${rph})`,
            { replacements: [orgId, ...refs] }
          ).catch(() => {});
        }
        await sequelize.query(`DELETE FROM deposits WHERE savings_account_id IN (${ph})`, { replacements: createdSavIds }).catch(() => {});
        await sequelize.query(`DELETE FROM withdrawals WHERE savings_account_id IN (${ph})`, { replacements: createdSavIds }).catch(() => {});
        await sequelize.query(`DELETE FROM savings_accounts WHERE id IN (${ph})`, { replacements: createdSavIds }).catch(() => {});
      }
      if (createdMemberIds.length > 0) {
        const ph = createdMemberIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM member_contacts WHERE member_id IN (${ph})`, { replacements: createdMemberIds }).catch(() => {});
        await sequelize.query(`DELETE FROM member_addresses WHERE member_id IN (${ph})`, { replacements: createdMemberIds }).catch(() => {});
        await sequelize.query(`DELETE FROM member_employment WHERE member_id IN (${ph})`, { replacements: createdMemberIds }).catch(() => {});
        await sequelize.query(`DELETE FROM next_of_kin WHERE member_id IN (${ph})`, { replacements: createdMemberIds }).catch(() => {});
        await sequelize.query(`DELETE FROM members WHERE id IN (${ph})`, { replacements: createdMemberIds }).catch(() => {});
      }
      if (createdBranchIds.length > 0) {
        const ph = createdBranchIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM branches WHERE id IN (${ph})`, { replacements: createdBranchIds }).catch(() => {});
      }
      if (createdUserIds.length > 0) {
        const ph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM notifications WHERE user_id IN (${ph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM error_diagnostics WHERE user_id IN (${ph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM idempotency_keys WHERE user_id IN (${ph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM login_history WHERE user_id IN (${ph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM user_sessions WHERE user_id IN (${ph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM refresh_tokens WHERE user_id IN (${ph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM audit_logs WHERE user_id IN (${ph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM users WHERE id IN (${ph})`, { replacements: createdUserIds }).catch(() => {});
      }
    } finally {
      await sequelize.close();
    }
  }, 45000);

  it('blocks cross-member IDOR on savings transaction receipts while allowing owning member', async () => {
    const depRes = await request(app)
      .post('/api/v1/savings/deposit')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ accountId: savA, amount: 500, paymentMethod: 'cash', description: 'Audit receipt deposit' });
    expect(depRes.status).toBe(201);
    depositTxIdA = depRes.body?.data?.transaction?.id;
    expect(depositTxIdA).toBeTruthy();

    const ownerRes = await request(app)
      .get(`/api/v1/savings/transactions/${depositTxIdA}/receipt`)
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body?.data?.member?.id).toBe(memberA.memberId);

    const otherMemberRes = await request(app)
      .get(`/api/v1/savings/transactions/${depositTxIdA}/receipt`)
      .set('Authorization', `Bearer ${memberBToken}`);
    expect(otherMemberRes.status).toBe(403);
  });

  it('scopes and filters savings account transactions and member statements accurately', async () => {
    const accTxRes = await request(app)
      .get(`/api/v1/savings/accounts/${savA}/transactions?type=deposit`)
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(accTxRes.status).toBe(200);
    expect(Array.isArray(accTxRes.body.data)).toBe(true);
    expect(accTxRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(accTxRes.body.data.every((tx) => tx.type === 'deposit' && tx.savingsAccountId === savA)).toBe(true);

    const stmtRes = await request(app)
      .get(`/api/v1/members/${memberA.memberId}/statement?type=deposit`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(stmtRes.status).toBe(200);
    expect(stmtRes.body?.data?.member?.id).toBe(memberA.memberId);
    expect(stmtRes.body.data.transactions.every((tx) => tx.memberId === memberA.memberId && tx.type === 'deposit')).toBe(true);
  });

  it('persists county/occupation profile updates and resolves direct SQL member getById', async () => {
    const profRes = await request(app)
      .put('/api/v1/members/me/profile')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({ county: 'Nairobi', city: 'Westlands', occupation: 'Software Engineer', address: 'P.O. Box 100' });
    expect(profRes.status).toBe(200);
    expect(profRes.body?.data?.county).toBe('Nairobi');
    expect(profRes.body?.data?.occupation).toBe('Software Engineer');

    const staffEditRes = await request(app)
      .put(`/api/v1/members/${memberA.memberId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ firstName: 'AlphaUpdated', occupation: 'Systems Architect' });
    expect(staffEditRes.status).toBe(200);
    expect(staffEditRes.body?.data?.firstName).toBe('AlphaUpdated');
    expect(staffEditRes.body?.data?.occupation).toBe('Systems Architect');
  });

  it('returns 400 BAD_REQUEST without throwing ReferenceError when notification targets are missing', async () => {
    const res = await request(app)
      .post('/api/v1/notifications')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Notice', message: 'Missing recipient arrays' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('BAD_REQUEST');
  });

  it('supports loan officer access to support tickets and blocks members from staff-only standing order execution', async () => {
    const loRes = await request(app)
      .get('/api/v1/operations/tickets')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(loRes.status).toBe(200);
    expect(Array.isArray(loRes.body.data)).toBe(true);

    const memExecRes = await request(app)
      .post('/api/v1/operations/standing-orders/execute-due')
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(memExecRes.status).toBe(403);
  });

  it('computes single share increment on SHARE_PURCHASE standing order and rolls back atomic failure cleanly', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const validOrderId = crypto.randomUUID();
    await sequelize.query(
      `INSERT INTO standing_orders (id, organization_id, member_id, source_account_id, target_type, target_id, amount, frequency, next_run_date, status, created_by, created_at)
       VALUES (?, ?, ?, ?, 'SHARE_PURCHASE', ?, 500.00, 'MONTHLY', ?, 'ACTIVE', ?, NOW())`,
      { replacements: [validOrderId, orgId, memberA.memberId, savA, shareA, today, adminUser.id] }
    );
    createdOrderIds.push(validOrderId);

    const [savBeforeRows] = await sequelize.query(`SELECT balance FROM savings_accounts WHERE id = ?`, { replacements: [savA] });
    const savBefore = parseFloat(savBeforeRows[0].balance);

    const brokenOrderId = crypto.randomUUID();
    const missingShareTarget = crypto.randomUUID();
    await sequelize.query(
      `INSERT INTO standing_orders (id, organization_id, member_id, source_account_id, target_type, target_id, amount, frequency, next_run_date, status, created_by, created_at)
       VALUES (?, ?, ?, ?, 'SHARE_PURCHASE', ?, 400.00, 'MONTHLY', ?, 'ACTIVE', ?, NOW())`,
      { replacements: [brokenOrderId, orgId, memberB.memberId, savB, missingShareTarget, today, adminUser.id] }
    );
    createdOrderIds.push(brokenOrderId);

    const [savBBeforeRows] = await sequelize.query(`SELECT balance FROM savings_accounts WHERE id = ?`, { replacements: [savB] });
    const savBBefore = parseFloat(savBBeforeRows[0].balance);

    const summary = await standingOrderService.executeDueOrders(orgId, adminUser.id);
    expect(summary.executedCount).toBeGreaterThanOrEqual(1);
    expect(summary.failedCount).toBeGreaterThanOrEqual(1);

    const [shareAfterRows] = await sequelize.query(`SELECT total_amount, total_shares FROM share_accounts WHERE id = ?`, { replacements: [shareA] });
    expect(parseFloat(shareAfterRows[0].total_amount)).toBeCloseTo(1500.0, 2);
    expect(parseFloat(shareAfterRows[0].total_shares)).toBeCloseTo(15.0, 2);

    const [savAfterRows] = await sequelize.query(`SELECT balance FROM savings_accounts WHERE id = ?`, { replacements: [savA] });
    expect(parseFloat(savAfterRows[0].balance)).toBeCloseTo(savBefore - 500.0, 2);

    const [savBAfterRows] = await sequelize.query(`SELECT balance FROM savings_accounts WHERE id = ?`, { replacements: [savB] });
    expect(parseFloat(savBAfterRows[0].balance)).toBeCloseTo(savBBefore, 2);
  });

  it('rolls back income_expenses insertion when GL posting rejects a CLOSED financial period', async () => {
    const closedStart = '2019-06-01';
    const closedEnd = '2019-06-30';
    const uniqueRef = `INC-CLSD-${suffix}`;

    const createPeriodRes = await request(app)
      .post('/api/v1/accounting/periods')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ periodName: `Closed Test ${suffix}`, startDate: closedStart, endDate: closedEnd });
    expect(createPeriodRes.status).toBe(201);
    const periodId = createPeriodRes.body?.data?.id;
    expect(periodId).toBeTruthy();
    createdPeriodIds.push(periodId);

    const closeRes = await request(app)
      .post(`/api/v1/accounting/periods/${periodId}/close`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ closingNotes: 'Audit rollback verification period closure' });
    expect(closeRes.status).toBe(200);

    const res = await request(app)
      .post('/api/v1/accounting/income-expenses')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        kind: 'INCOME',
        amount: 750,
        reference: uniqueRef,
        party: 'Audit Test',
        description: 'Should roll back on closed period',
        date: '2019-06-15',
      });
    expect(res.status).toBe(403);

    const [orphanRows] = await sequelize.query(
      `SELECT id FROM income WHERE reference = ?`,
      { replacements: [uniqueRef] }
    );
    expect(orphanRows.length).toBe(0);
  });

  it('executes backup export with general_ledger org filter and isolated restore trial balance check', async () => {
    const createRes = await request(app)
      .post('/api/v1/admin/backups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ scope: 'FULL_ORGANIZATION', notes: `Audit verification backup ${suffix}` });
    expect(createRes.status).toBe(201);
    const bkpId = createRes.body?.data?.id;
    const fileName = createRes.body?.data?.file_name;
    expect(bkpId).toBeTruthy();
    createdBackupIds.push(bkpId);
    if (fileName) createdBackupFiles.push(fileName);

    const [bkpRow] = await sequelize.query(`SELECT * FROM backup_logs WHERE id = ? LIMIT 1`, { replacements: [bkpId] });
    const decoded = backupService._readAndDecodeArchive(bkpRow[0]);
    expect(Array.isArray(decoded.payload.generalLedger)).toBe(true);

    const restoreRes = await request(app)
      .post(`/api/v1/admin/backups/${bkpId}/verify-restore`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body?.data?.isolatedMode).toBe(true);
    expect(restoreRes.body?.data?.restoreReady).toBe(true);
    expect(restoreRes.body?.data?.integrityChecks?.ledgerDoubleEntryBalanced).toBe(true);
  });

  it('handles branch CRUD, stats, and 404 responses plus snake_case user lookup cleanly', async () => {
    const createRes = await request(app)
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Audit Branch ${suffix}`, code: `AUD${suffix.slice(-4)}`, location: 'Westlands, Nairobi' });
    expect(createRes.status).toBe(201);
    const bId = createRes.body?.data?.id;
    createdBranchIds.push(bId);

    const getRes = await request(app)
      .get(`/api/v1/branches/${bId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body?.data?.organizationId).toBe(orgId);

    const missingRes = await request(app)
      .get(`/api/v1/branches/${crypto.randomUUID()}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(missingRes.status).toBe(404);

    const statsRes = await request(app)
      .get(`/api/v1/branches/${bId}/stats`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(typeof statsRes.body?.data?.totalMembers).toBe('number');

    const delRes = await request(app)
      .delete(`/api/v1/branches/${bId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);

    const userRes = await request(app)
      .get(`/api/v1/users/${adminUser.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(userRes.status).toBe(200);
    expect(userRes.body?.data?.email).toBe(adminUser.email);
    expect(userRes.body?.data?.password_hash).toBeUndefined();
  });

  it('queries fraud alerts with valid snake_case columns and persists smart alert resolutions across restarts', async () => {
    const fraudRes = await request(app)
      .get('/api/v1/enterprise/fraud-alerts')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(fraudRes.status).toBe(200);
    expect(Array.isArray(fraudRes.body.data)).toBe(true);

    const testAlertId = `alt_test_${suffix}`;
    createdSettingKeys.push(`smart_alert_resolution:${testAlertId}`);

    const resolveRes = await request(app)
      .post('/api/v1/enterprise/smart-alerts/resolve')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ alertId: testAlertId, note: 'Verified false positive during audit' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body?.data?.status).toBe('RESOLVED');

    SmartAlertService.resolvedMap.clear();
    const persisted = await SmartAlertService._loadResolutions(orgId);
    expect(persisted.get(testAlertId)?.note).toBe('Verified false positive during audit');
  });
});

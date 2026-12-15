import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { validateIdentityPair } from '../../utils/kenyanIdentity.js';
import { sequelize } from '../../models/index.js';

const buildUniqueKenyanPair = (seedOffset = 0) => {
  const base = ((Date.now() % 8000) + 1000 + seedOffset * 149) % 9000 + 1000;
  for (let i = 0; i < 60; i += 1) {
    const tail = String((base + i * 23) % 10000).padStart(4, '0');
    const nationalId = `26${tail.slice(0, 2)}3${tail.slice(2)}5`;
    const kraPin = `A058${tail}41P`;
    if (validateIdentityPair(nationalId, kraPin).valid) {
      return { nationalId, kraPin };
    }
  }
  return {
    nationalId: `26483${String(100 + seedOffset).slice(-3)}`,
    kraPin: `A058392${String(10 + seedOffset).slice(-2)}1P`,
  };
};

const makeToken = (user, memberId = null) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: `${user.first_name} ${user.last_name}`,
      role: user.role,
      organizationId: user.organization_id,
      branchId: user.branch_id,
      memberId,
      permissions: [],
    },
    getJwtAccessSecret(),
    { expiresIn: '30m' }
  );

describe('Share Capital Management (Feature 8)', () => {
  const app = createApp();
  let orgId;
  let branchId;
  let savingsProductId;

  const createdUserIds = [];
  const createdMemberIds = [];
  const createdSavIds = [];
  const createdApprovalIds = [];

  let accountantToken;
  let managerToken;
  let memberAId;
  let memberAToken;
  let memberBId;
  let memberBToken;

  beforeAll(async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    orgId = orgs[0].id;
    const [branches] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    branchId = branches[0].id;
    const [sProds] = await sequelize.query('SELECT id FROM savings_products WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    savingsProductId = sProds[0].id;

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const insertUser = async (role, userType, tag) => {
      const id = crypto.randomUUID();
      const email = `shr-${tag}-${suffix}@sacco.co.ke`;
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'hashed-pw', ?, 'ShareCap', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id,
            orgId,
            branchId,
            `shr_${tag}_${suffix}`.slice(0, 48),
            email,
            tag.toUpperCase(),
            `071${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userType,
            role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: tag.toUpperCase(), last_name: 'ShareCap', role, organization_id: orgId, branch_id: branchId };
    };

    const acct = await insertUser('accountant', 'STAFF', 'acct');
    const mgr = await insertUser('manager', 'STAFF', 'mgr');
    const uA = await insertUser('member', 'MEMBER', 'memA');
    const uB = await insertUser('member', 'MEMBER', 'memB');

    const pA = buildUniqueKenyanPair(41);
    const pB = buildUniqueKenyanPair(89);
    memberAId = crypto.randomUUID();
    memberBId = crypto.randomUUID();
    createdMemberIds.push(memberAId, memberBId);

    for (const [mId, uObj, pr, nSuf] of [
      [memberAId, uA, pA, 'A'],
      [memberBId, uB, pB, 'B'],
    ]) {
      await sequelize.query(
        `INSERT INTO members (id, organization_id, branch_id, user_id, member_number, first_name, last_name, id_number, tax_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ShareCap', ?, ?, '1992-03-10', 'MALE', 'ACTIVE', CURDATE(), NOW(), NOW())`,
        { replacements: [mId, orgId, branchId, uObj.id, `SHR-${suffix}-${nSuf}`, uObj.first_name, pr.nationalId, pr.kraPin] }
      );
    }

    const savId = crypto.randomUUID();
    createdSavIds.push(savId);
    await sequelize.query(
      `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, 12000.00, 0.00, 'ACTIVE', CURDATE(), NOW(), NOW())`,
      { replacements: [savId, memberAId, savingsProductId, `SAV-SHR-${suffix}`] }
    );

    accountantToken = makeToken(acct);
    managerToken = makeToken(mgr);
    memberAToken = makeToken(uA, memberAId);
    memberBToken = makeToken(uB, memberBId);
  }, 45000);

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        const [postedJes] = await sequelize.query(`SELECT id FROM journal_entries WHERE posted_by IN (${uph})`, {
          replacements: createdUserIds,
        });
        for (const je of postedJes) {
          await sequelize.query('DELETE FROM general_ledger WHERE journal_entry_id = ?', { replacements: [je.id] });
          await sequelize.query('DELETE FROM journal_entry_lines WHERE journal_entry_id = ?', { replacements: [je.id] });
          await sequelize.query('DELETE FROM journal_entries WHERE id = ?', { replacements: [je.id] });
        }
      }
      if (createdMemberIds.length > 0) {
        const mph = createdMemberIds.map(() => '?').join(',');
        const [shAccs] = await sequelize.query(`SELECT id, account_number FROM share_accounts WHERE member_id IN (${mph})`, {
          replacements: createdMemberIds,
        });
        for (const sa of shAccs) {
          const [jeRows] = await sequelize.query('SELECT id FROM journal_entries WHERE narration LIKE ?', {
            replacements: [`%${sa.account_number}%`],
          });
          for (const je of jeRows) {
            await sequelize.query('DELETE FROM general_ledger WHERE journal_entry_id = ?', { replacements: [je.id] });
            await sequelize.query('DELETE FROM journal_entry_lines WHERE journal_entry_id = ?', { replacements: [je.id] });
            await sequelize.query('DELETE FROM journal_entries WHERE id = ?', { replacements: [je.id] });
          }
          await sequelize.query('DELETE FROM share_transactions WHERE share_account_id = ?', { replacements: [sa.id] });
        }
        await sequelize.query(`DELETE FROM share_accounts WHERE member_id IN (${mph})`, { replacements: createdMemberIds });
      }
      if (createdApprovalIds.length > 0) {
        const aph = createdApprovalIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM approval_requests WHERE id IN (${aph})`, { replacements: createdApprovalIds });
      }
      if (createdSavIds.length > 0) {
        const sph = createdSavIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM withdrawals WHERE savings_account_id IN (${sph})`, { replacements: createdSavIds });
        await sequelize.query(`DELETE FROM savings_accounts WHERE id IN (${sph})`, { replacements: createdSavIds });
      }
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM transactions WHERE narrative LIKE '%SHR-%' OR narrative = 'Initial equity purchase'`);
        await sequelize.query(`DELETE FROM error_diagnostics WHERE user_id IN (${uph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM notifications WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM audit_logs WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM idempotency_keys WHERE user_id IN (${uph})`, { replacements: createdUserIds });
      }
      if (createdMemberIds.length > 0) {
        const mph = createdMemberIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM members WHERE id IN (${mph})`, { replacements: createdMemberIds });
      }
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM users WHERE id IN (${uph})`, { replacements: createdUserIds });
      }
    } catch {
      // ignore cleanup warnings
    }
  }, 45000);

  it('records share contributions separated from savings, prevents duplicate refs, executes maker-checker transfers & adjustments with GL integration', async () => {
    const extRef = `SHREF-${Date.now().toString().slice(-6)}`;

    // 1. Member contributes cash/M-Pesa share capital
    const contRes = await request(app)
      .post('/api/v1/shares/contribute')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        amount: 3000,
        paymentMethod: 'MPESA',
        externalReference: extRef,
        description: 'Initial equity purchase',
      });
    expect(contRes.status).toBe(201);
    expect(contRes.body.data.account.totalAmount).toBe(3000);
    expect(contRes.body.data.transaction.sharesAdded).toBeGreaterThan(0);

    // Duplicate externalReference blocked (409 Conflict)
    const dupRes = await request(app)
      .post('/api/v1/shares/contribute')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        memberId: memberAId,
        amount: 3000,
        paymentMethod: 'MPESA',
        externalReference: extRef,
      });
    expect(dupRes.status).toBe(409);

    // 2. Member transfers KES 2,000 from withdrawable savings to permanent share capital
    const savToShareRes = await request(app)
      .post('/api/v1/shares/contribute')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        amount: 2000,
        paymentMethod: 'SAVINGS_TRANSFER',
      });
    expect(savToShareRes.status).toBe(201);
    expect(savToShareRes.body.data.account.totalAmount).toBe(5000);

    // Check savings decreased to 10,000 cleanly (clear distinction between savings & share capital!)
    const [savCheck] = await sequelize.query(`SELECT balance FROM savings_accounts WHERE member_id = ? LIMIT 1`, {
      replacements: [memberAId],
    });
    expect(parseFloat(savCheck[0].balance)).toBe(10000);

    // 3. Member B cannot adjust or access Member A's share statement (403)
    const memAdjBlocked = await request(app)
      .post('/api/v1/shares/adjust')
      .set('Authorization', `Bearer ${memberBToken}`)
      .send({ memberId: memberAId, amountDelta: 1000, reason: 'Unauthorized attempt' });
    expect(memAdjBlocked.status).toBe(403);

    const idorShareStmt = await request(app)
      .get(`/api/v1/shares/${memberAId}/statement`)
      .set('Authorization', `Bearer ${memberBToken}`);
    expect(idorShareStmt.status).toBe(403);

    // 4. Maker-checker share transfer from Member A -> Member B (1,000)
    const reqTrfRes = await request(app)
      .post('/api/v1/shares/transfer')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        fromMemberId: memberAId,
        toMemberId: memberBId,
        amount: 1000,
        reason: 'Approved spousal equity transfer',
      });
    expect(reqTrfRes.status).toBe(202);
    const reqId = reqTrfRes.body.data.id;
    createdApprovalIds.push(reqId);

    const approveTrfRes = await request(app)
      .post(`/api/v1/operations/approvals/${reqId}/decide`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ decision: 'APPROVED', decisionNotes: 'Transfer authorized' });
    expect(approveTrfRes.status).toBe(200);

    const execTrfRes = await request(app)
      .post('/api/v1/shares/transfer')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        fromMemberId: memberAId,
        toMemberId: memberBId,
        amount: 1000,
        reason: 'Approved spousal equity transfer',
        approvalRequestId: reqId,
      });
    expect(execTrfRes.status).toBe(200);

    // 5. Authorized share adjustment (+500) on Member B
    const adjRes = await request(app)
      .post('/api/v1/shares/adjust')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        memberId: memberBId,
        amountDelta: 500,
        reason: 'Share certificate reconciliation credit',
      });
    expect(adjRes.status).toBe(200);
    expect(adjRes.body.data.totalAmount).toBe(1500);

    // 6. Member A reads own /shares/my summary
    const myRes = await request(app)
      .get('/api/v1/shares/my')
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(myRes.status).toBe(200);
    expect(myRes.body.data.account.totalAmount).toBe(4000);
    expect(myRes.body.data.policy.withdrawable).toBe(false);
  }, 120000);
});

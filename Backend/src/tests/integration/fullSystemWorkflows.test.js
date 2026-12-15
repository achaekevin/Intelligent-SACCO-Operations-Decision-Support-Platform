import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import fs from 'fs';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import ProcessAutomationEngine from '../../services/ProcessAutomationEngine.js';
import { BACKUP_ARCHIVE_DIR } from '../../services/backupService.js';
import { getJwtAccessSecret, resolveContainedPath } from '../../utils/security.js';
import { validateIdentityPair } from '../../utils/kenyanIdentity.js';
import { sequelize } from '../../models/index.js';

const buildUniqueKenyanPair = (seedOffset = 0) => {
  const base = ((Date.now() % 8000) + 1000 + seedOffset * 151) % 9000 + 1000;
  for (let i = 0; i < 60; i += 1) {
    const tail = String((base + i * 29) % 10000).padStart(4, '0');
    const nationalId = `24${tail.slice(0, 2)}8${tail.slice(2)}3`;
    const kraPin = `A039${tail}51R`;
    if (validateIdentityPair(nationalId, kraPin).valid) {
      return { nationalId, kraPin };
    }
  }
  return {
    nationalId: `24488${String(100 + seedOffset).slice(-3)}`,
    kraPin: `A039392${String(10 + seedOffset).slice(-2)}1R`,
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

describe('Phase 16: End-to-End 8-Workflow System Integration Suite', () => {
  const app = createApp();
  let orgId;
  let branchId;
  let savingsProductId;
  let loanProductId;
  const dividendYear = 2018;
  const rawPassword = 'FullSys!2026';

  const createdUserIds = [];
  const createdMemberIds = [];
  const createdSavIds = [];
  const createdAppIds = [];
  const createdLoanIds = [];
  const createdDeclIds = [];
  const createdBackupIds = [];
  const createdBackupFiles = [];

  let adminUser;
  let officerUser;
  let managerUser;
  let accountantUser;
  let memberUser;
  let memberId;
  let savAccountId;
  let savAccountNumber;

  let adminToken;
  let officerToken;
  let managerToken;
  let accountantToken;
  let memberToken;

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
    const [lProds] = await sequelize.query(
      `SELECT id FROM loan_products WHERE organization_id = ? AND status = 'ACTIVE' AND max_amount >= 30000 ORDER BY max_amount DESC LIMIT 1`,
      { replacements: [orgId] }
    );
    loanProductId = lProds[0].id;

    // Reset synthetic FY 2018 dividends if leftover
    await sequelize.query(`DELETE FROM dividends WHERE financial_year = ?`, { replacements: [dividendYear] });
    await sequelize.query(`DELETE FROM dividend_declarations WHERE organization_id = ? AND financial_year = ?`, {
      replacements: [orgId, dividendYear],
    });

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const hash = await bcrypt.hash(rawPassword, 8);
    const insertUser = async (role, userType, tag) => {
      const id = crypto.randomUUID();
      const email = `e2e-${tag}-${suffix}@sacco.co.ke`;
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'E2E', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id,
            orgId,
            branchId,
            `e2e_${tag}_${suffix}`.slice(0, 48),
            email,
            hash,
            tag.toUpperCase(),
            `070${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userType,
            role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: tag.toUpperCase(), last_name: 'E2E', role, organization_id: orgId, branch_id: branchId };
    };

    adminUser = await insertUser('sacco_admin', 'ADMIN', 'admin');
    officerUser = await insertUser('loan_officer', 'STAFF', 'officer');
    managerUser = await insertUser('manager', 'STAFF', 'manager');
    accountantUser = await insertUser('accountant', 'STAFF', 'acct');
    memberUser = await insertUser('member', 'MEMBER', 'mem');

    const pair = buildUniqueKenyanPair(94);
    memberId = crypto.randomUUID();
    createdMemberIds.push(memberId);
    await sequelize.query(
      `INSERT INTO members (id, organization_id, branch_id, user_id, member_number, first_name, last_name, id_number, tax_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'E2E', 'Member', ?, ?, '1993-02-14', 'MALE', 'ACTIVE', CURDATE(), NOW(), NOW())`,
      { replacements: [memberId, orgId, branchId, memberUser.id, `E2E-${suffix}`, pair.nationalId, pair.kraPin] }
    );

    savAccountId = crypto.randomUUID();
    savAccountNumber = `SAV-E2E-${suffix}`;
    createdSavIds.push(savAccountId);
    await sequelize.query(
      `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, 10000.00, 0.00, 'ACTIVE', CURDATE(), NOW(), NOW())`,
      { replacements: [savAccountId, memberId, savingsProductId, savAccountNumber] }
    );

    adminToken = makeToken(adminUser);
    officerToken = makeToken(officerUser);
    managerToken = makeToken(managerUser);
    accountantToken = makeToken(accountantUser);
    memberToken = makeToken(memberUser, memberId);
  }, 60000);

  afterAll(async () => {
    try {
      for (const f of createdBackupFiles) {
        try {
          const p = resolveContainedPath(BACKUP_ARCHIVE_DIR, f);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {
          // ignore
        }
      }
      if (createdBackupIds.length > 0) {
        const bph = createdBackupIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM audit_logs WHERE entity_id IN (${bph})`, { replacements: createdBackupIds });
        await sequelize.query(`DELETE FROM backup_logs WHERE id IN (${bph})`, { replacements: createdBackupIds });
      }
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM automation_job_runs WHERE triggered_by IN (${uph})`, {
          replacements: createdUserIds,
        }).catch(() => {});
        const [jeRows] = await sequelize.query(`SELECT id FROM journal_entries WHERE posted_by IN (${uph})`, {
          replacements: createdUserIds,
        });
        for (const je of jeRows) {
          await sequelize.query('DELETE FROM general_ledger WHERE journal_entry_id = ?', { replacements: [je.id] });
          await sequelize.query('DELETE FROM journal_entry_lines WHERE journal_entry_id = ?', { replacements: [je.id] });
          await sequelize.query('DELETE FROM journal_entries WHERE id = ?', { replacements: [je.id] });
        }
      }
      await sequelize.query(`DELETE FROM transactions WHERE narrative LIKE ?`, { replacements: [`%FY ${dividendYear}%`] }).catch(() => {});
      await sequelize.query(`DELETE FROM dividends WHERE financial_year = ?`, { replacements: [dividendYear] });
      if (createdDeclIds.length > 0) {
        const dph = createdDeclIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM audit_logs WHERE entity_id IN (${dph})`, { replacements: createdDeclIds }).catch(() => {});
        await sequelize.query(`DELETE FROM dividend_declarations WHERE id IN (${dph})`, { replacements: createdDeclIds });
      }
      if (createdAppIds.length > 0) {
        const aph = createdAppIds.map(() => '?').join(',');
        const [loans] = await sequelize.query(`SELECT id, loan_number FROM loans WHERE application_id IN (${aph})`, {
          replacements: createdAppIds,
        });
        for (const l of loans) {
          createdLoanIds.push(l.id);
          await sequelize.query('DELETE FROM email_logs WHERE subject LIKE ?', { replacements: [`%${l.loan_number}%`] }).catch(() => {});
          await sequelize.query('DELETE FROM sms_logs WHERE message LIKE ?', { replacements: [`%${l.loan_number}%`] }).catch(() => {});
          await sequelize.query('DELETE FROM transactions WHERE narrative LIKE ?', { replacements: [`%${l.loan_number}%`] }).catch(() => {});
        }
        if (createdLoanIds.length > 0) {
          const lph = createdLoanIds.map(() => '?').join(',');
          await sequelize.query(`DELETE FROM loan_repayments WHERE loan_id IN (${lph})`, { replacements: createdLoanIds });
          await sequelize.query(`DELETE FROM loan_penalties WHERE loan_id IN (${lph})`, { replacements: createdLoanIds }).catch(() => {});
          await sequelize.query(`DELETE FROM loan_schedules WHERE loan_id IN (${lph})`, { replacements: createdLoanIds });
          await sequelize.query(`DELETE FROM loan_guarantors WHERE loan_id IN (${lph})`, { replacements: createdLoanIds }).catch(() => {});
          await sequelize.query(`DELETE FROM loans WHERE id IN (${lph})`, { replacements: createdLoanIds });
        }
        await sequelize.query(`DELETE FROM loan_appraisals WHERE loan_id IN (${aph})`, { replacements: createdAppIds });
        await sequelize.query(`DELETE FROM loan_application_documents WHERE application_id IN (${aph})`, { replacements: createdAppIds });
        await sequelize.query(`DELETE FROM staged_loan_guarantors WHERE application_id IN (${aph})`, { replacements: createdAppIds }).catch(() => {});
        await sequelize.query(`DELETE FROM approval_requests WHERE entity_id IN (${aph})`, { replacements: createdAppIds });
        await sequelize.query(`DELETE FROM loan_applications WHERE id IN (${aph})`, { replacements: createdAppIds });
      }
      if (createdMemberIds.length > 0) {
        const mph = createdMemberIds.map(() => '?').join(',');
        const [shAccs] = await sequelize.query(`SELECT id FROM share_accounts WHERE member_id IN (${mph})`, {
          replacements: createdMemberIds,
        });
        for (const sa of shAccs) {
          await sequelize.query('DELETE FROM dividends WHERE share_account_id = ?', { replacements: [sa.id] }).catch(() => {});
          await sequelize.query('DELETE FROM share_transactions WHERE share_account_id = ?', { replacements: [sa.id] });
        }
        await sequelize.query(`DELETE FROM share_accounts WHERE member_id IN (${mph})`, { replacements: createdMemberIds });
      }
      if (createdSavIds.length > 0) {
        const sph = createdSavIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM deposits WHERE savings_account_id IN (${sph})`, { replacements: createdSavIds });
        await sequelize.query(`DELETE FROM withdrawals WHERE savings_account_id IN (${sph})`, { replacements: createdSavIds });
        await sequelize.query(`DELETE FROM savings_accounts WHERE id IN (${sph})`, { replacements: createdSavIds });
      }
      if (savAccountNumber) {
        await sequelize.query(`DELETE FROM transactions WHERE narrative LIKE ?`, { replacements: [`%${savAccountNumber}%`] });
      }
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM error_diagnostics WHERE user_id IN (${uph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM notifications WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM login_history WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM user_sessions WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM refresh_tokens WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM audit_logs WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM idempotency_keys WHERE user_id IN (${uph})`, { replacements: createdUserIds });
      }
      if (createdMemberIds.length > 0) {
        const mph = createdMemberIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM member_contacts WHERE member_id IN (${mph})`, { replacements: createdMemberIds }).catch(() => {});
        await sequelize.query(`DELETE FROM members WHERE id IN (${mph})`, { replacements: createdMemberIds });
      }
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM users WHERE id IN (${uph})`, { replacements: createdUserIds });
      }
    } catch {
      // ignore cleanup warnings
    }
  }, 60000);

  it('executes all 8 integrated SACCO financial, governance, security & recovery workflows seamlessly', async () => {
    // ── WORKFLOW 1: MEMBER SAVINGS ─────────────────────────────────────────────
    const depRes = await request(app)
      .post('/api/v1/savings/deposit')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        accountId: savAccountId,
        amount: 5000,
        paymentMethod: 'cash',
        description: 'E2E savings deposit',
      });
    expect(depRes.status).toBe(201);
    expect(depRes.body.data.account.balance).toBe(15000);

    // ── WORKFLOW 2: LOAN MANAGEMENT ────────────────────────────────────────────
    const applyRes = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        loanProductId,
        principalAmount: 10000,
        termMonths: 4,
        purpose: 'E2E agribusiness equipment loan',
        guarantorMemberNumbers: [],
        declarationAccepted: true,
        declarationVersion: 'v1.0',
      });
    expect(applyRes.status).toBe(201);
    const appId = applyRes.body.data.id;
    createdAppIds.push(appId);

    const minimalPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 100 100]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'
    );
    const docRes = await request(app)
      .post(`/api/v1/loans/${appId}/documents`)
      .set('Authorization', `Bearer ${memberToken}`)
      .field('documentType', 'IDENTITY_DOC')
      .field('documentLabel', 'National ID Copy')
      .attach('file', minimalPdf, { filename: 'e2e-id.pdf', contentType: 'application/pdf' });
    expect([200, 201]).toContain(docRes.status);

    const verRes = await request(app)
      .patch(`/api/v1/loans/${appId}/verify-details`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ verified: true, approveUploadedDocs: true, notes: 'KYC Verified' });
    expect(verRes.status).toBe(200);

    const assessRes = await request(app)
      .post(`/api/v1/loans/${appId}/assess`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        monthlyIncome: 75000,
        monthlyExpenses: 15000,
        collateralVerified: false,
        guarantorsVerified: false,
        riskRating: 'LOW',
        recommendation: 'APPROVE',
      });
    expect(assessRes.status).toBe(200);

    const apprRes = await request(app)
      .patch(`/api/v1/loans/${appId}/approve`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ notes: 'Approved in E2E suite' });
    expect(apprRes.status).toBe(200);

    const disbRes = await request(app)
      .patch(`/api/v1/loans/${appId}/disburse`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        disbursementMethod: 'account_credit',
        disbursementReference: `E2E-DISB-${Date.now().toString().slice(-5)}`,
      });
    expect(disbRes.status).toBe(200);
    const loanId = disbRes.body.data.loanId || disbRes.body.data.id;
    expect(loanId).toBeTruthy();
    createdLoanIds.push(loanId);

    // ── WORKFLOW 3 & 4: LOAN REPAYMENT & ARREARS MANAGEMENT ────────────────────
    // Backdate installment #1 to simulate overdue installment and run reminder job
    await sequelize.query(
      `UPDATE loan_schedules SET due_date = DATE_SUB(CURDATE(), INTERVAL 10 DAY), status = 'OVERDUE'
       WHERE loan_id = ? AND installment_number = 1`,
      { replacements: [loanId] }
    );
    const remJob = await ProcessAutomationEngine.runJob('job_due_reminders', orgId, adminUser.id);
    expect(remJob).toBeDefined();

    const arrRes = await request(app)
      .get('/api/v1/loans/arrears')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(arrRes.status).toBe(200);
    expect((arrRes.body.data?.items || []).some((l) => l.loanId === loanId)).toBe(true);

    const repRes = await request(app)
      .post(`/api/v1/loans/${loanId}/repay`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        amount: 4000,
        paymentMethod: 'mpesa',
        externalReference: `E2E-REP-${Date.now().toString().slice(-6)}`,
      });
    expect(repRes.status).toBe(200);

    // ── WORKFLOW 5: SHARE CAPITAL ──────────────────────────────────────────────
    const shRes = await request(app)
      .post('/api/v1/shares/contribute')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ amount: 5000, paymentMethod: 'MPESA', externalReference: `E2E-SH-${Date.now().toString().slice(-6)}` });
    expect(shRes.status).toBe(201);
    expect(shRes.body.data.account.totalAmount).toBe(5000);

    // ── WORKFLOW 6: DIVIDEND MANAGEMENT ────────────────────────────────────────
    const declRes = await request(app)
      .post('/api/v1/operations/dividends/declare')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ financialYear: dividendYear, dividendRate: 10, withholdingTaxRate: 5 });
    expect(declRes.status).toBe(201);
    const declId = declRes.body.data.id;
    createdDeclIds.push(declId);

    const payDivRes = await request(app)
      .post(`/api/v1/operations/dividends/${declId}/approve-payout`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({});
    expect(payDivRes.status).toBe(200);
    expect(payDivRes.body.data.status).toBe('PAID');

    // Member Statement reconciles savings, loans, repayments, shares & dividends together
    const stmtRes = await request(app)
      .get('/api/v1/reports/statement')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(stmtRes.status).toBe(200);
    expect(stmtRes.body.data.summary.totalShareCapital).toBe(5000);
    expect(stmtRes.body.data.repayments.length).toBeGreaterThanOrEqual(1);
    expect(stmtRes.body.data.dividends.length).toBeGreaterThanOrEqual(1);

    // ── WORKFLOW 7: SECURITY & AUDITING ────────────────────────────────────────
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: memberUser.email, password: rawPassword });
    expect(loginRes.status).toBe(200);

    const forbiddenAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(forbiddenAudit.status).toBe(403);

    const auditReview = await request(app)
      .get(`/api/v1/audit-logs?userId=${memberUser.id}&limit=50`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditReview.status).toBe(200);
    expect(auditReview.body.data.length).toBeGreaterThanOrEqual(1);

    // ── WORKFLOW 8: BACKUP & RECOVERY ──────────────────────────────────────────
    const bkpRes = await request(app)
      .post('/api/v1/admin/backups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ scope: 'FULL_ORGANIZATION', notes: 'E2E Phase 16 backup' });
    expect(bkpRes.status).toBe(201);
    createdBackupIds.push(bkpRes.body.data.id);
    if (bkpRes.body.data.fileName) createdBackupFiles.push(bkpRes.body.data.fileName);

    const verBkp = await request(app)
      .post(`/api/v1/admin/backups/${bkpRes.body.data.id}/verify`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(verBkp.status).toBe(200);
    expect(verBkp.body.data.status).toBe('VERIFIED');

    const restBkp = await request(app)
      .post(`/api/v1/admin/backups/${bkpRes.body.data.id}/verify-restore`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(restBkp.status).toBe(200);
    expect(restBkp.body.data.liveDatabaseUntouched).toBe(true);
    expect(restBkp.body.data.restoreReady).toBe(true);

    // Check GL Trial Balance remains strictly in balance across all postings
    const tbRes = await request(app)
      .get('/api/v1/accounting/trial-balance')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(tbRes.status).toBe(200);
    expect(tbRes.body.data.isBalanced).toBe(true);
  }, 150000);
});

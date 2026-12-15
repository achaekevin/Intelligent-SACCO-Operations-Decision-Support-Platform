import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { validateIdentityPair } from '../../utils/kenyanIdentity.js';
import { sequelize } from '../../models/index.js';

const buildUniqueKenyanPair = (seedOffset = 0) => {
  const base = ((Date.now() % 8000) + 1000 + seedOffset * 173) % 9000 + 1000;
  for (let i = 0; i < 60; i += 1) {
    const tail = String((base + i * 31) % 10000).padStart(4, '0');
    const nationalId = `29${tail.slice(0, 2)}5${tail.slice(2)}8`;
    const kraPin = `A048${tail}71N`;
    if (validateIdentityPair(nationalId, kraPin).valid) {
      return { nationalId, kraPin };
    }
  }
  return {
    nationalId: `29485${String(100 + seedOffset).slice(-3)}`,
    kraPin: `A048392${String(10 + seedOffset).slice(-2)}1N`,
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

describe('Loan Approval and Workflow Management (Feature 3)', () => {
  const app = createApp();
  let orgId;
  let branchId;
  let productId;
  let savingsProductId;

  const createdUserIds = [];
  const createdMemberIds = [];
  const createdSavIds = [];
  const createdAppIds = [];
  const createdLoanIds = [];

  let officerUser;
  let officerToken;
  let managerUser;
  let managerToken;
  let accountantUser;
  let accountantToken;
  let memberUser;
  let memberToken;
  let otherMemberUser;
  let otherMemberToken;
  let memberId;
  let otherMemberId;

  beforeAll(async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    orgId = orgs[0].id;
    const [branches] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    branchId = branches[0].id;
    const [prods] = await sequelize.query(
      `SELECT id FROM loan_products WHERE organization_id = ? AND status = 'ACTIVE' AND max_amount >= 30000 ORDER BY max_amount DESC LIMIT 1`,
      { replacements: [orgId] }
    );
    productId = prods[0].id;
    const [sProds] = await sequelize.query(`SELECT id FROM savings_products WHERE organization_id = ? LIMIT 1`, {
      replacements: [orgId],
    });
    savingsProductId = sProds[0].id;

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const insertUser = async (role, userType, tag) => {
      const id = crypto.randomUUID();
      const email = `wf-${tag}-${suffix}@sacco.test`;
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'hashed-pw', ?, 'Workflow', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id,
            orgId,
            branchId,
            `wf_${tag}_${suffix}`.slice(0, 48),
            email,
            tag.toUpperCase(),
            `074${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userType,
            role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: tag.toUpperCase(), last_name: 'Workflow', role, organization_id: orgId, branch_id: branchId };
    };

    officerUser = await insertUser('loan_officer', 'STAFF', 'officer');
    managerUser = await insertUser('manager', 'STAFF', 'manager');
    accountantUser = await insertUser('accountant', 'STAFF', 'acct');
    memberUser = await insertUser('member', 'MEMBER', 'mem1');
    otherMemberUser = await insertUser('member', 'MEMBER', 'mem2');

    officerToken = makeToken(officerUser);
    managerToken = makeToken(managerUser);
    accountantToken = makeToken(accountantUser);

    const p1 = buildUniqueKenyanPair(51);
    const p2 = buildUniqueKenyanPair(87);
    memberId = crypto.randomUUID();
    otherMemberId = crypto.randomUUID();
    createdMemberIds.push(memberId, otherMemberId);

    const insertMember = async (mId, userObj, pair, numSuffix) => {
      await sequelize.query(
        `INSERT INTO members (id, organization_id, branch_id, user_id, member_number, first_name, last_name, id_number, tax_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '1991-05-12', 'MALE', 'ACTIVE', CURDATE(), NOW(), NOW())`,
        {
          replacements: [
            mId,
            orgId,
            branchId,
            userObj.id,
            `WF-${suffix}-${numSuffix}`,
            userObj.first_name,
            userObj.last_name,
            pair.nationalId,
            pair.kraPin,
          ],
        }
      );
      await sequelize.query(
        `INSERT INTO member_contacts (id, member_id, phone_primary, email) VALUES (UUID(), ?, ?, ?)`,
        {
          replacements: [
            mId,
            `075${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userObj.email,
          ],
        }
      ).catch(() => {});
    };

    await insertMember(memberId, memberUser, p1, '01');
    await insertMember(otherMemberId, otherMemberUser, p2, '02');

    const savId = crypto.randomUUID();
    createdSavIds.push(savId);
    await sequelize.query(
      `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, 60000.00, 0.00, 'ACTIVE', CURDATE(), NOW(), NOW())`,
      { replacements: [savId, memberId, savingsProductId, `SAV-WF-${suffix}`] }
    );

    memberToken = makeToken(memberUser, memberId);
    otherMemberToken = makeToken(otherMemberUser, otherMemberId);
  }, 45000);

  afterAll(async () => {
    try {
      if (createdAppIds.length > 0) {
        const ph = createdAppIds.map(() => '?').join(',');
        const [loans] = await sequelize.query(`SELECT id, loan_number FROM loans WHERE application_id IN (${ph})`, {
          replacements: createdAppIds,
        });
        for (const l of loans) {
          createdLoanIds.push(l.id);
          const [jeRows] = await sequelize.query('SELECT id FROM journal_entries WHERE narration LIKE ?', {
            replacements: [`%${l.loan_number}%`],
          });
          for (const je of jeRows) {
            await sequelize.query('DELETE FROM general_ledger WHERE journal_entry_id = ?', { replacements: [je.id] });
            await sequelize.query('DELETE FROM journal_entry_lines WHERE journal_entry_id = ?', { replacements: [je.id] });
            await sequelize.query('DELETE FROM journal_entries WHERE id = ?', { replacements: [je.id] });
          }
          await sequelize.query('DELETE FROM transactions WHERE narrative LIKE ?', { replacements: [`%${l.loan_number}%`] });
        }
        if (createdLoanIds.length > 0) {
          const lph = createdLoanIds.map(() => '?').join(',');
          await sequelize.query(`DELETE FROM loan_schedules WHERE loan_id IN (${lph})`, { replacements: createdLoanIds });
          await sequelize.query(`DELETE FROM loan_guarantors WHERE loan_id IN (${lph})`, { replacements: createdLoanIds });
          await sequelize.query(`DELETE FROM loan_collateral WHERE loan_id IN (${lph})`, { replacements: createdLoanIds });
          await sequelize.query(`DELETE FROM loans WHERE id IN (${lph})`, { replacements: createdLoanIds });
        }
        await sequelize.query(`DELETE FROM loan_appraisals WHERE loan_id IN (${ph})`, { replacements: createdAppIds });
        await sequelize.query(`DELETE FROM loan_application_documents WHERE application_id IN (${ph})`, { replacements: createdAppIds });
        await sequelize.query(`DELETE FROM staged_loan_guarantors WHERE application_id IN (${ph})`, { replacements: createdAppIds });
        await sequelize.query(`DELETE FROM approval_requests WHERE entity_id IN (${ph})`, { replacements: createdAppIds });
        await sequelize.query(`DELETE FROM audit_logs WHERE entity_id IN (${ph})`, { replacements: createdAppIds });
        await sequelize.query(`DELETE FROM loan_applications WHERE id IN (${ph})`, { replacements: createdAppIds });
      }
      if (createdSavIds.length > 0) {
        const sph = createdSavIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM deposits WHERE savings_account_id IN (${sph})`, { replacements: createdSavIds }).catch(() => {});
        await sequelize.query(`DELETE FROM withdrawals WHERE savings_account_id IN (${sph})`, { replacements: createdSavIds }).catch(() => {});
        await sequelize.query(`DELETE FROM savings_accounts WHERE id IN (${sph})`, { replacements: createdSavIds });
      }
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM error_diagnostics WHERE user_id IN (${uph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM notifications WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM audit_logs WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM idempotency_keys WHERE user_id IN (${uph})`, { replacements: createdUserIds });
      }
      if (createdMemberIds.length > 0) {
        const mph = createdMemberIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM member_contacts WHERE member_id IN (${mph})`, { replacements: createdMemberIds });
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

  it('executes full workflow: apply -> return -> unauthorized block -> resubmit -> defer -> assess -> approve -> disburse + decision history', async () => {
    // 1. Member submits application
    const applyRes = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        loanProductId: productId,
        principalAmount: 15000,
        termMonths: 6,
        purpose: 'Dairy fodder purchase and farm expansion',
        guarantorMemberNumbers: [],
        declarationAccepted: true,
        declarationVersion: 'v1.0',
      });
    expect(applyRes.status).toBe(201);
    const appId = applyRes.body.data.id;
    createdAppIds.push(appId);
    expect(applyRes.body.data.status).toBe('pending');

    // 2. Unauthorized approvals blocked (member & loan officer)
    const memApprove = await request(app)
      .patch(`/api/v1/loans/${appId}/approve`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ notes: 'Unauthorized self-approval attempt' });
    expect(memApprove.status).toBe(403);

    const officerApprove = await request(app)
      .patch(`/api/v1/loans/${appId}/approve`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ notes: 'Officer cannot approve directly' });
    expect(officerApprove.status).toBe(403);

    // 3. Loan officer returns application for correction
    const retRes = await request(app)
      .patch(`/api/v1/loans/${appId}/return`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ reason: 'Please clarify projected monthly farm yield and cashflow details.' });
    expect(retRes.status).toBe(200);
    expect(retRes.body.data.status).toBe('returned');
    expect(retRes.body.data.decisionNotes).toContain('cashflow');

    // Another member cannot resubmit this loan
    const otherResub = await request(app)
      .patch(`/api/v1/loans/${appId}/resubmit`)
      .set('Authorization', `Bearer ${otherMemberToken}`)
      .send({ purpose: 'Hijack attempt', notes: 'Should fail' });
    expect(otherResub.status).toBe(403);

    // 4. Owner resubmits application
    const resubRes = await request(app)
      .patch(`/api/v1/loans/${appId}/resubmit`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        purpose: 'Dairy fodder purchase and milk cooling unit deposit (KES 15,000)',
        notes: 'Updated purpose with exact dairy expansion breakdown.',
      });
    expect(resubRes.status).toBe(200);
    expect(resubRes.body.data.status).toBe('pending');

    // 5. Officer defers application pending committee review
    const deferDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const deferRes = await request(app)
      .patch(`/api/v1/loans/${appId}/defer`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        reason: 'Deferred for weekly credit committee review and reference confirmation.',
        deferUntil: deferDate,
      });
    expect(deferRes.status).toBe(200);
    expect(deferRes.body.data.status).toBe('deferred');
    expect(String(deferRes.body.data.deferredUntil).slice(0, 10)).toBe(deferDate);

    // 6. Officer appraises & forwards for authorization
    const assessRes = await request(app)
      .post(`/api/v1/loans/${appId}/assess`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        monthlyIncome: 85000,
        monthlyExpenses: 20000,
        collateralVerified: false,
        guarantorsVerified: false,
        riskRating: 'LOW',
        recommendation: 'APPROVE',
        affordabilityNotes: 'Strong dairy cashflow and adequate savings buffer.',
      });
    expect(assessRes.status).toBe(200);
    expect(assessRes.body.data.status).toBe('under_review');

    // 7. Member uploads National ID / KRA PDF copy, and Officer verifies details & docs
    const minimalPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 100 100]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'
    );
    const upRes = await request(app)
      .post(`/api/v1/loans/${appId}/documents`)
      .set('Authorization', `Bearer ${memberToken}`)
      .field('documentType', 'IDENTITY_DOC')
      .field('documentLabel', 'National ID Copy')
      .attach('file', minimalPdf, { filename: 'national-id.pdf', contentType: 'application/pdf' });
    expect([200, 201]).toContain(upRes.status);

    await request(app)
      .patch(`/api/v1/loans/${appId}/verify-details`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ verified: true, approveUploadedDocs: true, notes: 'KYC checked' });

    // 8. Manager approves loan (Maker-Checker: distinct from officer & member)
    const apprRes = await request(app)
      .patch(`/api/v1/loans/${appId}/approve`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ notes: 'Credit committee approved facility' });
    expect(apprRes.status).toBe(200);
    expect(apprRes.body.data.status).toBe('approved');

    // Approver cannot disburse own approval (Maker-Checker)
    const selfDisb = await request(app)
      .patch(`/api/v1/loans/${appId}/disburse`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ disbursementMethod: 'account_credit', disbursementReference: `SELF-${Date.now()}` });
    expect(selfDisb.status).toBe(403);

    // 9. Accountant disburses loan
    const disbRes = await request(app)
      .patch(`/api/v1/loans/${appId}/disburse`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        disbursementMethod: 'account_credit',
        disbursementReference: `WF-DISB-${Date.now().toString().slice(-6)}`,
        notes: 'Disbursed to member active savings account',
      });
    expect(disbRes.status).toBe(200);
    expect(disbRes.body.data.status).toBe('disbursed');

    // 10. Consolidated workflow decision history & member notifications verified
    const detailRes = await request(app)
      .get(`/api/v1/loans/${appId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(detailRes.status).toBe(200);
    const actions = (detailRes.body.data.workflowHistory || []).map((h) => h.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'LOAN_APPLIED',
        'LOAN_RETURNED',
        'LOAN_RESUBMITTED',
        'LOAN_DEFERRED',
        'LOAN_ASSESSED',
        'LOAN_APPROVED',
        'LOAN_DISBURSED',
      ])
    );

    const [notifs] = await sequelize.query(
      `SELECT title, type FROM notifications WHERE user_id = ? ORDER BY created_at ASC`,
      { replacements: [memberUser.id] }
    );
    expect(notifs.length).toBeGreaterThanOrEqual(4);

    // 11. Second application tests controlled rejection workflow with explicit reason
    const app2Res = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        loanProductId: productId,
        principalAmount: 20000,
        termMonths: 6,
        purpose: 'Second loan request to test controlled rejection reason tracking',
        guarantorMemberNumbers: [],
        declarationAccepted: true,
        declarationVersion: 'v1.0',
      });
    expect(app2Res.status).toBe(201);
    const app2Id = app2Res.body.data.id;
    createdAppIds.push(app2Id);

    const rejRes = await request(app)
      .patch(`/api/v1/loans/${app2Id}/reject`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ reason: 'Active facility just disbursed; cooling-off period applies.' });
    expect(rejRes.status).toBe(200);
    expect(rejRes.body.data.status).toBe('rejected');
    expect(rejRes.body.data.rejectedReason).toContain('cooling-off');
  }, 120000);
});

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { validateIdentityPair } from '../../utils/kenyanIdentity.js';
import ProcessAutomationEngine from '../../services/ProcessAutomationEngine.js';
import { sequelize } from '../../models/index.js';

const buildUniqueKenyanPair = (seedOffset = 0) => {
  const base = ((Date.now() % 8000) + 1000 + seedOffset * 137) % 9000 + 1000;
  for (let i = 0; i < 50; i += 1) {
    const tail = String((base + i * 29) % 10000).padStart(4, '0');
    const nationalId = `28${tail.slice(0, 2)}5${tail.slice(2)}9`;
    const kraPin = `A058${tail}91M`;
    if (validateIdentityPair(nationalId, kraPin).valid) {
      return { nationalId, kraPin };
    }
  }
  return {
    nationalId: `28481${String(100 + seedOffset).slice(-3)}`,
    kraPin: `A058392${String(10 + seedOffset).slice(-2)}1M`,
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

describe('Loan Repayment Waterfall, Penalties, Reversals, Arrears & Clearance Statements', () => {
  const app = createApp();

  let orgId;
  let branchId;
  let product;
  let savingsProductId;

  const createdUserIds = [];
  const createdMemberIds = [];
  const createdSavingsIds = [];
  const createdApplicationIds = [];
  const createdLoanIds = [];
  const createdReceiptRefs = [];

  let borrowerUser;
  let borrowerMember;
  let borrowerToken;
  let outsiderUser;
  let outsiderMember;
  let outsiderToken;
  let adminUser;
  let adminToken;
  let managerUser;
  let managerToken;
  let accountantUser;
  let accountantToken;

  beforeAll(async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    orgId = orgs[0].id;
    const [branches] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    branchId = branches[0].id;
    const [savProds] = await sequelize.query('SELECT id FROM savings_products WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    savingsProductId = savProds[0].id;
    const [loanProds] = await sequelize.query(
      `SELECT id, code, name, interest_rate, min_amount, max_amount FROM loan_products WHERE organization_id = ? AND status = 'ACTIVE' ORDER BY min_amount ASC`,
      { replacements: [orgId] }
    );
    product = loanProds.find((p) => Number(p.max_amount) >= 100000) || loanProds[0];

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;

    const insertUser = async ({ firstName, lastName, role, userType, tag }) => {
      const id = crypto.randomUUID();
      const email = `repay-${tag}-${suffix}@sacco.test`;
      const username = `rep_${tag}_${suffix}`.slice(0, 48);
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'hashed-test-pw', ?, ?, ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id, orgId, branchId, username, email, firstName, lastName,
            `072${String(Math.floor(1000000 + Math.random() * 8999999))}`, userType, role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: firstName, last_name: lastName, role, organization_id: orgId, branch_id: branchId };
    };

    const insertMember = async ({ user, memberNumber, idPair, savingsBalance = 50000 }) => {
      const id = crypto.randomUUID();
      await sequelize.query(
        `INSERT INTO members (id, organization_id, branch_id, user_id, member_number, first_name, last_name, id_number, tax_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '1992-05-10', 'MALE', 'ACTIVE', CURDATE(), NOW(), NOW())`,
        { replacements: [id, orgId, branchId, user.id, memberNumber, user.first_name, user.last_name, idPair.nationalId, idPair.kraPin] }
      );
      createdMemberIds.push(id);
      const savId = crypto.randomUUID();
      await sequelize.query(
        `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, 'ACTIVE', CURDATE(), NOW(), NOW())`,
        { replacements: [savId, id, savingsProductId, `SAV-${memberNumber}`, savingsBalance] }
      );
      createdSavingsIds.push(savId);
      return { id, member_number: memberNumber };
    };

    borrowerUser = await insertUser({ firstName: 'Samuel', lastName: 'Kibet', role: 'member', userType: 'MEMBER', tag: 'bor' });
    borrowerMember = await insertMember({ user: borrowerUser, memberNumber: `MBR-RP-${suffix}`, idPair: buildUniqueKenyanPair(1) });
    borrowerToken = makeToken(borrowerUser, borrowerMember.id);

    outsiderUser = await insertUser({ firstName: 'Other', lastName: 'Member', role: 'member', userType: 'MEMBER', tag: 'out' });
    outsiderMember = await insertMember({ user: outsiderUser, memberNumber: `MBR-RO-${suffix}`, idPair: buildUniqueKenyanPair(3) });
    outsiderToken = makeToken(outsiderUser, outsiderMember.id);

    adminUser = await insertUser({ firstName: 'Repay', lastName: 'Admin', role: 'sacco_admin', userType: 'STAFF', tag: 'adm' });
    adminToken = makeToken(adminUser, null);

    managerUser = await insertUser({ firstName: 'Repay', lastName: 'Manager', role: 'manager', userType: 'STAFF', tag: 'mgr' });
    managerToken = makeToken(managerUser, null);

    accountantUser = await insertUser({ firstName: 'Repay', lastName: 'Accountant', role: 'accountant', userType: 'STAFF', tag: 'acc' });
    accountantToken = makeToken(accountantUser, null);
  }, 45000);

  afterAll(async () => {
    if (createdUserIds.length) {
      const [jeRows] = await sequelize.query(
        `SELECT id FROM journal_entries WHERE posted_by IN (:uids)`,
        { replacements: { uids: createdUserIds } }
      ).catch(() => [[]]);
      const jeIds = (jeRows || []).map((r) => r.id);
      if (jeIds.length) {
        await sequelize.query('DELETE FROM general_ledger WHERE journal_entry_id IN (:jids)', { replacements: { jids: jeIds } }).catch(() => {});
        await sequelize.query('DELETE FROM journal_entry_lines WHERE journal_entry_id IN (:jids)', { replacements: { jids: jeIds } }).catch(() => {});
        await sequelize.query('DELETE FROM journal_entries WHERE id IN (:jids)', { replacements: { jids: jeIds } }).catch(() => {});
      }
      await sequelize.query('DELETE FROM audit_logs WHERE user_id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
    }
    if (createdLoanIds.length) {
      await sequelize.query(
        `DELETE tr FROM transaction_reversals tr JOIN loan_repayments lr ON lr.id = tr.original_transaction_id WHERE lr.loan_id IN (:lids)`,
        { replacements: { lids: createdLoanIds } }
      ).catch(() => {});
      await sequelize.query('DELETE FROM loan_repayments WHERE loan_id IN (:lids)', { replacements: { lids: createdLoanIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_penalties WHERE loan_id IN (:lids)', { replacements: { lids: createdLoanIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_schedules WHERE loan_id IN (:lids)', { replacements: { lids: createdLoanIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_guarantors WHERE loan_id IN (:lids)', { replacements: { lids: createdLoanIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_followups WHERE loan_id IN (:lids)', { replacements: { lids: createdLoanIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loans WHERE id IN (:lids)', { replacements: { lids: createdLoanIds } }).catch(() => {});
    }
    if (createdReceiptRefs.length) {
      await sequelize.query(
        `DELETE tr FROM transaction_reversals tr JOIN transactions t ON t.id = tr.original_transaction_id WHERE t.transaction_number IN (:refs)`,
        { replacements: { refs: createdReceiptRefs } }
      ).catch(() => {});
      await sequelize.query('DELETE FROM transactions WHERE transaction_number IN (:refs)', { replacements: { refs: createdReceiptRefs } }).catch(() => {});
      await sequelize.query('DELETE FROM idempotency_keys WHERE idempotency_key IN (:refs)', { replacements: { refs: createdReceiptRefs } }).catch(() => {});
    }
    if (createdApplicationIds.length) {
      await sequelize.query('DELETE FROM approval_requests WHERE entity_id IN (:aids)', { replacements: { aids: createdApplicationIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_application_documents WHERE application_id IN (:aids)', { replacements: { aids: createdApplicationIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_applications WHERE id IN (:aids)', { replacements: { aids: createdApplicationIds } }).catch(() => {});
    }
    if (createdSavingsIds.length) {
      await sequelize.query('DELETE FROM savings_accounts WHERE id IN (:sids)', { replacements: { sids: createdSavingsIds } }).catch(() => {});
    }
    if (createdMemberIds.length) {
      await sequelize.query('DELETE FROM member_contacts WHERE member_id IN (:mids)', { replacements: { mids: createdMemberIds } }).catch(() => {});
      await sequelize.query('DELETE FROM members WHERE id IN (:mids)', { replacements: { mids: createdMemberIds } }).catch(() => {});
    }
    if (createdUserIds.length) {
      await sequelize.query('DELETE FROM users WHERE id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
    }
    try {
      await sequelize.close();
    } catch {
      // ignore
    }
  }, 45000);

  it('supports waterfall schedule allocation, penalty settlement, overdue arrears reporting, receipt lookup, maker-checker reversal, clearance statement, and IDOR checks', async () => {
    // 1. Apply -> Approve -> Disburse a 4-month KES 24,000 loan
    const applyRes = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: borrowerMember.id,
        loanProductId: product.id,
        principalAmount: 24000,
        termMonths: 4,
        purpose: 'Small business inventory restock for quarterly working capital',
      });
    expect(applyRes.status).toBe(201);
    const appId = applyRes.body.data.id;
    createdApplicationIds.push(appId);

    const approveRes = await request(app)
      .patch(`/api/v1/loans/${appId}/approve`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ notes: 'Approved by committee manager' });
    expect(approveRes.status).toBe(200);

    const disbRef = `DISB-TEST-${Date.now()}`;
    createdReceiptRefs.push(disbRef);
    const disbRes = await request(app)
      .patch(`/api/v1/loans/${appId}/disburse`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        disbursementMethod: 'bank_transfer',
        disbursementReference: disbRef,
        notes: 'EFT disbursed for test',
      });
    expect(disbRes.status).toBe(200);
    const loanId = disbRes.body.data.loanId;
    const loanNumber = disbRes.body.data.loanNumber;
    const totalRepayable = Number(disbRes.body.data.totalRepayable);
    createdLoanIds.push(loanId);

    // 2. Backdate 2 installments to create genuine arrears and assess late penalty
    await sequelize.query(
      `UPDATE loan_schedules SET due_date = DATE_SUB(CURDATE(), INTERVAL 40 DAY) WHERE loan_id = ? AND installment_number = 1`,
      { replacements: [loanId] }
    );
    await sequelize.query(
      `UPDATE loan_schedules SET due_date = DATE_SUB(CURDATE(), INTERVAL 10 DAY) WHERE loan_id = ? AND installment_number = 2`,
      { replacements: [loanId] }
    );

    const penId = crypto.randomUUID();
    const penaltyAmt = 250;
    await sequelize.query(
      `INSERT INTO loan_penalties (id, loan_id, penalty_amount, reason, status, assessed_at) VALUES (?, ?, ?, 'Late penalty test', 'PENDING', NOW())`,
      { replacements: [penId, loanId, penaltyAmt] }
    );
    await sequelize.query(`UPDATE loans SET balance_amount = balance_amount + ? WHERE id = ?`, {
      replacements: [penaltyAmt, loanId],
    });

    // Verify GET /api/v1/loans/arrears finds this loan cleanly
    const arrearsRes = await request(app)
      .get('/api/v1/loans/arrears')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(arrearsRes.status).toBe(200);
    const foundArrears = (arrearsRes.body.data?.items || []).find((x) => x.loanId === loanId);
    expect(foundArrears).toBeTruthy();
    expect(foundArrears.overdueInstallments).toBe(2);
    expect(foundArrears.daysPastDue).toBeGreaterThanOrEqual(35);
    expect(foundArrears.pendingPenalties).toBe(250);

    // 3. Summary endpoint returns expected LoanRepayment UI shape
    const summaryRes = await request(app)
      .get(`/api/v1/loans/${loanId}/summary`)
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.loan.penaltiesBalance).toBe(250);
    expect(summaryRes.body.data.nextPayment.isOverdue).toBe(true);
    expect(summaryRes.body.data.nextPayment.remaining).toBeGreaterThan(0);

    // 4. Lump-sum repayment covering penalty + installment #1 + part/full of #2 via cheque
    const [instRows] = await sequelize.query(
      `SELECT installment_number, total_due FROM loan_schedules WHERE loan_id = ? ORDER BY installment_number ASC`,
      { replacements: [loanId] }
    );
    const inst1Due = Number(instRows[0].total_due);
    const inst2Due = Number(instRows[1].total_due);
    const lumpAmt = Number((penaltyAmt + inst1Due + Math.round(inst2Due / 2)).toFixed(2));
    const lumpRef = `CHQ-${Date.now()}`;
    createdReceiptRefs.push(lumpRef);

    const repayRes1 = await request(app)
      .post(`/api/v1/loans/${loanId}/repay`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        amount: lumpAmt,
        paymentMethod: 'cheque',
        externalReference: lumpRef,
      });
    expect(repayRes1.status).toBe(200);
    const repayId1 = repayRes1.body.data.lastRepaymentId;
    expect(repayId1).toBeTruthy();

    // Penalty must now be PAID and Installment #1 PAID + #2 PARTIAL
    const [penAfter] = await sequelize.query(`SELECT status FROM loan_penalties WHERE id = ?`, { replacements: [penId] });
    expect(penAfter[0].status).toBe('PAID');
    const [schedAfter1] = await sequelize.query(
      `SELECT installment_number, status, paid_amount FROM loan_schedules WHERE loan_id = ? ORDER BY installment_number ASC`,
      { replacements: [loanId] }
    );
    expect(schedAfter1[0].status).toBe('PAID');
    expect(schedAfter1[1].status).toBe('PARTIAL');

    // 5. Duplicate external reference must be rejected (409)
    const dupRes = await request(app)
      .post(`/api/v1/loans/${loanId}/repay`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        amount: 500,
        paymentMethod: 'cheque',
        externalReference: lumpRef,
      });
    expect(dupRes.status).toBe(409);

    // 6. Receipt lookup in snakeCase succeeds and prevents outsider member access
    const receiptRes = await request(app)
      .get(`/api/v1/loans/repayments/${repayId1}/receipt`)
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(receiptRes.status).toBe(200);
    expect(receiptRes.body.data.receipt.reference).toBe(lumpRef);
    expect(receiptRes.body.data.receipt.penaltyPaid).toBe(250);
    expect(receiptRes.body.data.loan.loanNumber).toBe(loanNumber);

    const outsiderReceipt = await request(app)
      .get(`/api/v1/loans/repayments/${repayId1}/receipt`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderReceipt.status).toBe(403);

    // 7. Reversal by SAME accountant is blocked by Maker-Checker (403); distinct manager succeeds (200)
    const selfRevRes = await request(app)
      .post(`/api/v1/loans/repayments/${repayId1}/reverse`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ reason: 'Testing self reversal block' });
    expect(selfRevRes.status).toBe(403);

    const revRef = `REV-${lumpRef}`;
    createdReceiptRefs.push(revRef);
    const mgrRevRes = await request(app)
      .post(`/api/v1/loans/repayments/${repayId1}/reverse`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ reason: 'Cheque dishonored by clearing bank' });
    expect(mgrRevRes.status).toBe(200);
    expect(mgrRevRes.body.data.restoredBalance).toBeCloseTo(totalRepayable + penaltyAmt, 2);

    // Double reversal must be blocked
    const dupRevRes = await request(app)
      .post(`/api/v1/loans/repayments/${repayId1}/reverse`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ reason: 'Attempt duplicate reversal' });
    expect(dupRevRes.status).toBe(400);

    // 8. Full settlement -> PAID_OFF -> Loan Statement shows clearance certificate + IDOR protection
    const fullPayRef = `MPESA-FULL-${Date.now()}`;
    createdReceiptRefs.push(fullPayRef);
    const fullAmt = Number((totalRepayable + penaltyAmt).toFixed(2));
    const fullRes = await request(app)
      .post(`/api/v1/loans/${loanId}/repay`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        amount: fullAmt,
        paymentMethod: 'mpesa',
        externalReference: fullPayRef,
      });
    expect(fullRes.status).toBe(200);
    expect(fullRes.body.data.status).toBe('completed');
    expect(fullRes.body.data.principalBalance).toBe(0);

    const stmtRes = await request(app)
      .get(`/api/v1/loans/${loanId}/statement`)
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(stmtRes.status).toBe(200);
    expect(stmtRes.body.data.clearance.isCleared).toBe(true);
    expect(stmtRes.body.data.clearance.clearanceCertificateNo).toBe(`CLR-${loanNumber}`);
    expect(stmtRes.body.data.totals.closingBalance).toBe(0);

    const outsiderStmt = await request(app)
      .get(`/api/v1/loans/${loanId}/statement`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderStmt.status).toBe(403);

    // Verify GL entries posted for this test balance debits === credits
    const [balCheck] = await sequelize.query(
      `SELECT COALESCE(SUM(jel.debit), 0) AS total_debit, COALESCE(SUM(jel.credit), 0) AS total_credit
       FROM journal_entry_lines jel
       JOIN journal_entries je ON je.id = jel.journal_entry_id
       WHERE je.posted_by IN (:uids)`,
      { replacements: { uids: createdUserIds } }
    );
    expect(Number(balCheck[0].total_debit)).toBeGreaterThan(0);
    expect(Number(balCheck[0].total_debit)).toBeCloseTo(Number(balCheck[0].total_credit), 2);
  }, 120000);
});

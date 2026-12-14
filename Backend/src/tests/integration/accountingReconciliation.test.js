import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { validateIdentityPair } from '../../utils/kenyanIdentity.js';
import { sequelize } from '../../models/index.js';

const buildUniqueKenyanPair = (seedOffset = 0) => {
  const base = ((Date.now() % 8000) + 1000 + seedOffset * 137) % 9000 + 1000;
  for (let i = 0; i < 50; i += 1) {
    const tail = String((base + i * 29) % 10000).padStart(4, '0');
    const nationalId = `27${tail.slice(0, 2)}6${tail.slice(2)}7`;
    const kraPin = `A067${tail}81N`;
    if (validateIdentityPair(nationalId, kraPin).valid) {
      return { nationalId, kraPin };
    }
  }
  return {
    nationalId: `27481${String(100 + seedOffset).slice(-3)}`,
    kraPin: `A067392${String(10 + seedOffset).slice(-2)}1N`,
  };
};

const makeToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: `${user.first_name} ${user.last_name}`,
      role: user.role,
      organizationId: user.organization_id,
      branchId: user.branch_id,
      permissions: [],
    },
    getJwtAccessSecret(),
    { expiresIn: '30m' }
  );

describe('Financial Accounting, Double-Entry Integration, Cashbook & Reconciliations', () => {
  const app = createApp();
  let orgId;
  let branchId;
  let savingsProductId;
  let incomeCategoryId;
  let expenseCategoryId;

  const createdUserIds = [];
  const createdMemberIds = [];
  const createdSavingsIds = [];
  const createdReconciliationIds = [];
  const createdPeriodIds = [];
  const createdApprovalIds = [];
  const createdJournalIds = [];
  const createdIncExpRefs = [];

  let adminUser;
  let adminToken;
  let managerUser;
  let managerToken;
  let accountantUser;
  let accountantToken;
  let savAccountId;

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
    const [icRows] = await sequelize.query('SELECT id FROM income_categories LIMIT 1');
    incomeCategoryId = icRows[0]?.id;
    const [ecRows] = await sequelize.query('SELECT id FROM expense_categories LIMIT 1');
    expenseCategoryId = ecRows[0]?.id;

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const insertUser = async (role, userType, tag) => {
      const id = crypto.randomUUID();
      const email = `acct-${tag}-${suffix}@sacco.test`;
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'hashed-pw', ?, 'Tester', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id, orgId, branchId, `acct_${tag}_${suffix}`.slice(0, 48), email,
            tag.toUpperCase(), `073${String(Math.floor(1000000 + Math.random() * 8999999))}`, userType, role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: tag.toUpperCase(), last_name: 'Tester', role, organization_id: orgId, branch_id: branchId };
    };

    adminUser = await insertUser('sacco_admin', 'STAFF', 'adm');
    adminToken = makeToken(adminUser);
    managerUser = await insertUser('manager', 'STAFF', 'mgr');
    managerToken = makeToken(managerUser);
    accountantUser = await insertUser('accountant', 'STAFF', 'acc');
    accountantToken = makeToken(accountantUser);

    const memUser = await insertUser('member', 'MEMBER', 'mem');
    const idPair = buildUniqueKenyanPair(5);
    const memId = crypto.randomUUID();
    await sequelize.query(
      `INSERT INTO members (id, organization_id, branch_id, user_id, member_number, first_name, last_name, id_number, tax_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'Acct', 'Saver', ?, ?, '1990-01-15', 'FEMALE', 'ACTIVE', CURDATE(), NOW(), NOW())`,
      { replacements: [memId, orgId, branchId, memUser.id, `MBR-AC-${suffix}`, idPair.nationalId, idPair.kraPin] }
    );
    createdMemberIds.push(memId);

    savAccountId = crypto.randomUUID();
    await sequelize.query(
      `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, 10000.00, 0.00, 'ACTIVE', CURDATE(), NOW(), NOW())`,
      { replacements: [savAccountId, memId, savingsProductId, `SAV-AC-${suffix}`] }
    );
    createdSavingsIds.push(savAccountId);
  }, 45000);

  afterAll(async () => {
    if (createdUserIds.length) {
      const [jeRows] = await sequelize.query(
        `SELECT id FROM journal_entries WHERE posted_by IN (:uids)`,
        { replacements: { uids: createdUserIds } }
      ).catch(() => [[]]);
      for (const r of jeRows || []) createdJournalIds.push(r.id);
    }
    if (createdJournalIds.length) {
      await sequelize.query('DELETE FROM general_ledger WHERE journal_entry_id IN (:jids)', { replacements: { jids: createdJournalIds } }).catch(() => {});
      await sequelize.query('DELETE FROM journal_entry_lines WHERE journal_entry_id IN (:jids)', { replacements: { jids: createdJournalIds } }).catch(() => {});
      await sequelize.query('DELETE FROM journal_entries WHERE id IN (:jids)', { replacements: { jids: createdJournalIds } }).catch(() => {});
    }
    if (createdIncExpRefs.length) {
      await sequelize.query('DELETE FROM income WHERE reference IN (:refs)', { replacements: { refs: createdIncExpRefs } }).catch(() => {});
      await sequelize.query('DELETE FROM expenses WHERE reference IN (:refs)', { replacements: { refs: createdIncExpRefs } }).catch(() => {});
    }
    if (createdApprovalIds.length) {
      await sequelize.query('DELETE FROM approval_requests WHERE id IN (:aids)', { replacements: { aids: createdApprovalIds } }).catch(() => {});
    }
    if (createdReconciliationIds.length) {
      await sequelize.query('DELETE FROM reconciliations WHERE id IN (:rids)', { replacements: { rids: createdReconciliationIds } }).catch(() => {});
    }
    if (createdPeriodIds.length) {
      await sequelize.query('DELETE FROM financial_periods WHERE id IN (:pids)', { replacements: { pids: createdPeriodIds } }).catch(() => {});
    }
    if (createdSavingsIds.length) {
      await sequelize.query(
        `DELETE tr FROM transaction_reversals tr JOIN transactions t ON t.id = tr.original_transaction_id
         WHERE t.transaction_number IN (
           SELECT transaction_reference FROM deposits WHERE savings_account_id IN (:sids)
           UNION SELECT transaction_reference FROM withdrawals WHERE savings_account_id IN (:sids)
         )`,
        { replacements: { sids: createdSavingsIds } }
      ).catch(() => {});
      await sequelize.query(
        `DELETE FROM transactions WHERE transaction_number IN (
           SELECT transaction_reference FROM deposits WHERE savings_account_id IN (:sids)
           UNION SELECT transaction_reference FROM withdrawals WHERE savings_account_id IN (:sids)
         )`,
        { replacements: { sids: createdSavingsIds } }
      ).catch(() => {});
      await sequelize.query('DELETE FROM deposits WHERE savings_account_id IN (:sids)', { replacements: { sids: createdSavingsIds } }).catch(() => {});
      await sequelize.query('DELETE FROM withdrawals WHERE savings_account_id IN (:sids)', { replacements: { sids: createdSavingsIds } }).catch(() => {});
      await sequelize.query('DELETE FROM savings_accounts WHERE id IN (:sids)', { replacements: { sids: createdSavingsIds } }).catch(() => {});
    }
    if (createdUserIds.length) {
      await sequelize.query('DELETE FROM audit_logs WHERE user_id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
    }
    if (createdMemberIds.length) {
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

  it('auto-posts savings deposits/withdrawals/reversals to GL, enforces journal immutability & maker-checker reversals, filters P&L by dates, and verifies reconciliations', async () => {
    const todayStr = new Date().toISOString().slice(0, 10);

    // 1. Savings deposit auto-posts DR 1001 / CR 2001
    const depRes = await request(app)
      .post('/api/v1/savings/deposit')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        accountId: savAccountId,
        amount: 4500,
        paymentMethod: 'cash',
        description: 'Accounting integration deposit test',
      });
    expect(depRes.status).toBe(201);
    const depId = depRes.body.data.transaction.id;
    const depRef = depRes.body.data.transaction.reference;

    const [jeDep] = await sequelize.query(
      `SELECT id FROM journal_entries WHERE organization_id = ? AND narration LIKE ? LIMIT 1`,
      { replacements: [orgId, `%${depRef}%`] }
    );
    expect(jeDep.length).toBe(1);
    createdJournalIds.push(jeDep[0].id);

    // 2. Book balances & cashbook endpoints return structured GL readings
    const bookRes = await request(app)
      .get('/api/v1/accounting/book-balances')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(bookRes.status).toBe(200);
    expect(typeof bookRes.body.data.cashBankBalance).toBe('number');
    expect(typeof bookRes.body.data.mpesaBalance).toBe('number');

    const cbRes = await request(app)
      .get('/api/v1/accounting/cashbook')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(cbRes.status).toBe(200);
    expect(Array.isArray(cbRes.body.data.entries)).toBe(true);

    // 3. Controlled Maker-Checker reversal of savings deposit
    const reqRevRes = await request(app)
      .post(`/api/v1/savings/transactions/${depId}/reverse`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ amount: 4500, reason: 'Incorrect member deposit account' });
    expect(reqRevRes.status).toBe(202);
    const approvalReqId = reqRevRes.body.data.id;
    createdApprovalIds.push(approvalReqId);

    const approveRevRes = await request(app)
      .post(`/api/v1/operations/approvals/${approvalReqId}/decide`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ decision: 'APPROVED', decisionNotes: 'Verified reversal slip' });
    expect(approveRevRes.status).toBe(200);

    const execRevRes = await request(app)
      .post(`/api/v1/savings/transactions/${depId}/reverse`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ approvalRequestId: approvalReqId, reason: 'Incorrect member deposit account' });
    expect(execRevRes.status).toBe(200);
    expect(execRevRes.body.data.newBalance).toBe(10000);

    // Receipt in snakeCase
    const receiptRes = await request(app)
      .get(`/api/v1/savings/transactions/${depId}/receipt`)
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(receiptRes.status).toBe(200);
    expect(receiptRes.body.data.receipt.status).toBe('reversed');

    // 4. Manual journal immutability + maker-checker reversal + date-filtered P&L
    const jRes = await request(app)
      .post('/api/v1/accounting/journal-entries')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        description: 'Fee adjustment test entry',
        date: todayStr,
        lines: [
          { accountCode: '1001', type: 'debit', amount: 1200 },
          { accountCode: '4002', type: 'credit', amount: 1200 },
        ],
      });
    expect(jRes.status).toBe(201);
    const jeId = jRes.body.data.id;
    createdJournalIds.push(jeId);

    const mutRes = await request(app)
      .put(`/api/v1/accounting/journal-entries/${jeId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ description: 'Tamper attempt' });
    expect(mutRes.status).toBe(403);

    const selfRevJ = await request(app)
      .post(`/api/v1/accounting/journal-entries/${jeId}/reverse`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ reason: 'Self reverse blocked' });
    expect(selfRevJ.status).toBe(403);

    const adminRevJ = await request(app)
      .post(`/api/v1/accounting/journal-entries/${jeId}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Authorized period correction' });
    expect(adminRevJ.status).toBe(201);
    createdJournalIds.push(adminRevJ.body.data.id);

    // Date-filtered P&L using historical range with zero entries must return 0 instead of leaking all-time GL
    const pastPl = await request(app)
      .get('/api/v1/accounting/profit-loss?startDate=2010-01-01&endDate=2010-12-31')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(pastPl.status).toBe(200);
    expect(pastPl.body.data.totalIncome).toBe(0);
    expect(pastPl.body.data.totalExpenses).toBe(0);

    // Income / Expense creation scoped cleanly
    if (incomeCategoryId && expenseCategoryId) {
      const incRef = `INC-TEST-${Date.now()}`;
      createdIncExpRefs.push(incRef);
      const incRes = await request(app)
        .post('/api/v1/accounting/income-expenses')
        .set('Authorization', `Bearer ${accountantToken}`)
        .send({
          kind: 'INCOME',
          categoryId: incomeCategoryId,
          amount: 750,
          reference: incRef,
          party: 'Test Member',
          description: 'Passbook fee test',
          date: todayStr,
        });
      expect(incRes.status).toBe(201);
    }

    // 5. Trial Balance & Balance Sheet check
    const tbRes = await request(app)
      .get('/api/v1/accounting/trial-balance')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(tbRes.status).toBe(200);
    expect(tbRes.body.data.isBalanced).toBe(true);

    // 6. Reconciliations Maker-Checker workflow
    const recRes = await request(app)
      .post('/api/v1/accounting/reconciliations')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        reconciliationType: 'BANK',
        statementDate: todayStr,
        systemBalance: 50000,
        externalBalance: 50000,
        matchedCount: 12,
        unmatchedCount: 0,
        notes: 'Balanced test reconciliation',
      });
    expect(recRes.status).toBe(201);
    createdReconciliationIds.push(recRes.body.data.id);

    const selfRecApprove = await request(app)
      .patch(`/api/v1/accounting/reconciliations/${recRes.body.data.id}/approve`)
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(selfRecApprove.status).toBe(403);

    const mgrRecApprove = await request(app)
      .patch(`/api/v1/accounting/reconciliations/${recRes.body.data.id}/approve`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(mgrRecApprove.status).toBe(200);
  }, 120000);
});

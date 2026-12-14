import { Router } from 'express';
import { authenticate, authorize, tenantIsolation } from '../middlewares/auth.js';
import { auditLog } from '../middlewares/auditLog.js';
import validate from '../middlewares/validate.js';
import { sanitizeTextFields } from '../utils/security.js';
import {
  createAccountSchema,
  createJournalEntrySchema,
  reverseJournalEntrySchema,
  incomeExpenseSchema,
  createReconciliationSchema,
  createPeriodSchema,
  updatePeriodSchema,
  closePeriodSchema,
} from '../validators/operationsValidator.js';
import { ROLES } from '../constants/index.js';
import { Account, JournalEntry, JournalLine } from '../models/index.js';
import { getDbSchema } from '../utils/schemaHelper.js';
import accountingService from '../services/accountingService.js';
import accountingSnakeService from '../services/accountingSnakeService.js';
import { successResponse, createdResponse, paginatedResponse, notFoundResponse, conflictResponse, forbiddenResponse } from '../utils/response.js';

const router = Router();
router.use(authenticate, tenantIsolation);

const accountants = [ROLES.ACCOUNTANT, ROLES.SACCO_ADMIN];
const accountantsOnly = [ROLES.ACCOUNTANT, ROLES.SACCO_ADMIN];

// ─── Chart of Accounts ────────────────────────────────────────────────────────
router.get('/accounts', authorize(...accountants), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const accounts = await accountingSnakeService.listAccounts(req.user.organizationId, req.query);
      return successResponse(res, { data: accounts, message: `${accounts.length} accounts retrieved.` });
    }
    const where = { organizationId: req.user.organizationId };
    if (req.query.type) where.type = req.query.type;
    if (req.query.isActive) where.isActive = req.query.isActive === 'true';
    const accounts = await Account.findAll({ where, order: [['code', 'ASC']] });
    return successResponse(res, { data: accounts, message: `${accounts.length} accounts retrieved.` });
  } catch (err) { next(err); }
});

router.post('/accounts', authorize(...accountantsOnly), validate(createAccountSchema), sanitizeTextFields(['name', 'accountName', 'description']), auditLog('create', 'account'), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const created = await accountingSnakeService.createAccount(req.user.organizationId, req.body);
      return createdResponse(res, { message: 'Account created.', data: created });
    }
    const { code, name, type, category, normalBalance, parentId, description } = req.body;
    const existing = await Account.findOne({ where: { organizationId: req.user.organizationId, code } });
    if (existing) return conflictResponse(res, 'Account code already exists.');
    const account = await Account.create({
      organizationId: req.user.organizationId,
      code, name, type, category, normalBalance,
      parentId: parentId || null,
      description: description || null,
      balance: 0, isControl: false, isSystem: false, isActive: true,
    });
    return createdResponse(res, { message: 'Account created.', data: account });
  } catch (err) { next(err); }
});

router.get('/accounts/:id', authorize(...accountants), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const list = await accountingSnakeService.listAccounts(req.user.organizationId, {});
      const acc = list.find((a) => a.id === req.params.id);
      if (!acc) return notFoundResponse(res, 'Account not found.');
      return successResponse(res, { data: acc });
    }
    const account = await Account.findOne({ where: { id: req.params.id, organizationId: req.user.organizationId } });
    if (!account) return notFoundResponse(res, 'Account not found.');
    return successResponse(res, { data: account });
  } catch (err) { next(err); }
});

// ─── Journal Entries ──────────────────────────────────────────────────────────
router.get('/journal-entries', authorize(...accountants), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const result = await accountingSnakeService.listJournalEntries(req.user.organizationId, req.query);
      return paginatedResponse(res, { data: result.entries, total: result.total, page: result.page, limit: result.limit });
    }
    const { Op } = await import('sequelize');
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const where = { organizationId: req.user.organizationId };
    if (req.query.module) where.module = req.query.module;
    if (req.query.startDate || req.query.endDate) {
      where.date = {};
      if (req.query.startDate) where.date[Op.gte] = req.query.startDate;
      if (req.query.endDate) where.date[Op.lte] = req.query.endDate;
    }
    const { count, rows } = await JournalEntry.findAndCountAll({
      where, limit, offset: (page - 1) * limit,
      order: [['date', 'DESC'], ['createdAt', 'DESC']],
      include: [{ model: JournalLine, as: 'lines', include: [{ model: Account, as: 'account', attributes: ['code', 'name'] }] }],
    });
    return paginatedResponse(res, { data: rows, total: count, page, limit });
  } catch (err) { next(err); }
});

router.post('/journal-entries', authorize(...accountants), validate(createJournalEntrySchema), sanitizeTextFields(['description', 'narration']), auditLog('create', 'journal_entry'), async (req, res, next) => {
  try {
    const entry = await accountingService.post({
      organizationId: req.user.organizationId,
      description: req.body.description || req.body.narration,
      date: req.body.date || req.body.entryDate,
      module: req.body.module || 'manual',
      sourceId: req.body.sourceId || null,
      lines: req.body.lines,
      postedBy: req.user.id,
    });
    return createdResponse(res, { message: 'Journal entry posted.', data: entry });
  } catch (err) { next(err); }
});

// Immutability protection: Posted financial records cannot be edited or deleted directly
const blockMutation = (req, res) =>
  forbiddenResponse(res, 'Posted financial records cannot be edited or deleted. Use controlled reversal instead.');

router.put('/journal-entries/:id', authorize(...accountants), blockMutation);
router.patch('/journal-entries/:id', authorize(...accountants), blockMutation);
router.delete('/journal-entries/:id', authorize(...accountants), blockMutation);

router.post('/journal-entries/:id/reverse', authorize(...accountants), validate(reverseJournalEntrySchema), sanitizeTextFields(['reason']), auditLog('reverse', 'journal_entry'), async (req, res, next) => {
  try {
    const reversal = await accountingSnakeService.reverseJournal(
      req.params.id,
      req.user.organizationId,
      req.user,
      req.body.reason
    );
    return createdResponse(res, { message: 'Controlled reversal journal entry posted.', data: reversal });
  } catch (err) { next(err); }
});

router.get('/journal-entries/:id', authorize(...accountants), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const { entries } = await accountingSnakeService.listJournalEntries(req.user.organizationId, { limit: 100 });
      const found = entries.find((e) => e.id === req.params.id);
      if (!found) return notFoundResponse(res, 'Journal entry not found.');
      return successResponse(res, { data: found });
    }
    const entry = await JournalEntry.findOne({
      where: { id: req.params.id, organizationId: req.user.organizationId },
      include: [{ model: JournalLine, as: 'lines', include: [{ model: Account, as: 'account' }] }],
    });
    if (!entry) return notFoundResponse(res, 'Journal entry not found.');
    return successResponse(res, { data: entry });
  } catch (err) { next(err); }
});

// ─── General Ledger, Income & Expenses, Reconciliations, Periods, Interest ───
router.get('/general-ledger', authorize(...accountants), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.getGeneralLedger(req.user.organizationId, req.query);
    return successResponse(res, { data });
  } catch (err) { next(err); }
});

router.get('/income-expenses', authorize(...accountants), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.listIncomeAndExpenses(req.user.organizationId);
    return successResponse(res, { data });
  } catch (err) { next(err); }
});

router.post('/income-expenses', authorize(...accountants), validate(incomeExpenseSchema), sanitizeTextFields(['party', 'receivedFrom', 'paidTo', 'description']), auditLog('create', 'income_expense'), async (req, res, next) => {
  try {
    const record = await accountingSnakeService.recordIncomeOrExpense(req.user.organizationId, req.user, req.body);
    return createdResponse(res, { message: `${req.body.kind || 'Record'} posted successfully.`, data: record });
  } catch (err) { next(err); }
});

router.get('/reconciliations', authorize(...accountants), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.listReconciliations(req.user.organizationId);
    return successResponse(res, { data });
  } catch (err) { next(err); }
});

router.get('/book-balances', authorize(...accountants), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.getBookBalances(req.user.organizationId);
    return successResponse(res, { data });
  } catch (err) { next(err); }
});

router.get('/cashbook', authorize(...accountants), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.getCashbook(req.user.organizationId, req.query);
    return successResponse(res, { data });
  } catch (err) { next(err); }
});

router.post('/reconciliations', authorize(...accountants), validate(createReconciliationSchema), sanitizeTextFields(['varianceNotes', 'notes']), auditLog('create', 'reconciliation'), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.createReconciliation(req.user.organizationId, req.user, req.body);
    return createdResponse(res, { message: 'Reconciliation recorded.', data });
  } catch (err) { next(err); }
});

router.patch('/reconciliations/:id/approve', authorize(ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.ACCOUNTANT), auditLog('approve', 'reconciliation'), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.approveReconciliation(req.params.id, req.user.organizationId, req.user);
    return successResponse(res, { message: 'Reconciliation approved.', data });
  } catch (err) { next(err); }
});

router.get('/periods', authorize(...accountants), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.listPeriods(req.user.organizationId);
    return successResponse(res, { data });
  } catch (err) { next(err); }
});

router.post('/periods', authorize(...accountants), validate(createPeriodSchema), sanitizeTextFields(['periodName']), auditLog('create', 'financial_period'), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.createPeriod(req.user.organizationId, req.body);
    return createdResponse(res, { message: 'Financial period opened.', data });
  } catch (err) { next(err); }
});

const handleUpdatePeriod = async (req, res, next) => {
  try {
    const data = await accountingSnakeService.updatePeriod(req.params.id, req.user.organizationId, req.body);
    return successResponse(res, { message: 'Financial period updated.', data });
  } catch (err) { next(err); }
};

router.put('/periods/:id', authorize(...accountants), validate(updatePeriodSchema), sanitizeTextFields(['periodName']), auditLog('update', 'financial_period'), handleUpdatePeriod);
router.patch('/periods/:id', authorize(...accountants), validate(updatePeriodSchema), sanitizeTextFields(['periodName']), auditLog('update', 'financial_period'), handleUpdatePeriod);

router.delete('/periods/:id', authorize(...accountants), auditLog('delete', 'financial_period'), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.deletePeriod(req.params.id, req.user.organizationId);
    return successResponse(res, { message: 'Financial period deleted.', data });
  } catch (err) { next(err); }
});

router.post('/periods/:id/close', authorize(...accountants), validate(closePeriodSchema), sanitizeTextFields(['closingNotes']), auditLog('close', 'financial_period'), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.closePeriod(req.params.id, req.user.organizationId, req.user, req.body.closingNotes);
    return successResponse(res, { message: 'Financial period closed.', data });
  } catch (err) { next(err); }
});

router.get('/interest-verification', authorize(...accountants), async (req, res, next) => {
  try {
    const data = await accountingSnakeService.getInterestVerification(req.user.organizationId);
    return successResponse(res, { data });
  } catch (err) { next(err); }
});

// ─── Financial Statements ─────────────────────────────────────────────────────
router.get('/trial-balance', authorize(...accountants), async (req, res, next) => {
  try {
    const data = await accountingService.getTrialBalance(req.user.organizationId);
    return successResponse(res, { data, message: `Trial balance — ${data.isBalanced ? 'Balanced' : 'Out of Balance'}` });
  } catch (err) { next(err); }
});

router.get('/profit-loss', authorize(...accountants), async (req, res, next) => {
  try {
    const data = await accountingService.getIncomeStatement(req.user.organizationId, req.query);
    return successResponse(res, { data, message: 'Income statement generated.' });
  } catch (err) { next(err); }
});

router.get('/balance-sheet', authorize(...accountants), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const data = await accountingSnakeService.getBalanceSheet(req.user.organizationId);
      return successResponse(res, { data, message: 'Balance sheet generated.' });
    }
    const assets = await Account.findAll({ where: { organizationId: req.user.organizationId, type: 'asset', isActive: true }, order: [['code', 'ASC']] });
    const liabilities = await Account.findAll({ where: { organizationId: req.user.organizationId, type: 'liability', isActive: true }, order: [['code', 'ASC']] });
    const equity = await Account.findAll({ where: { organizationId: req.user.organizationId, type: 'equity', isActive: true }, order: [['code', 'ASC']] });

    const totalAssets = assets.reduce((s, a) => s + parseFloat(a.balance || 0), 0);
    const totalLiabilities = liabilities.reduce((s, a) => s + parseFloat(a.balance || 0), 0);
    const totalEquity = equity.reduce((s, a) => s + parseFloat(a.balance || 0), 0);

    return successResponse(res, {
      data: {
        assets, totalAssets,
        liabilities, totalLiabilities,
        equity, totalEquity,
        isBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01,
      },
      message: 'Balance sheet generated.',
    });
  } catch (err) { next(err); }
});

router.get('/cash-flow', authorize(...accountants), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const data = await accountingSnakeService.getCashFlow(req.user.organizationId, req.query);
      return successResponse(res, { data, message: 'Cash flow statement generated.' });
    }
    const { Op } = await import('sequelize');
    const { SavingsTransaction } = await import('../models/index.js');
    const where = { organizationId: req.user.organizationId, status: 'completed' };
    if (req.query.startDate) where.createdAt = { [Op.gte]: new Date(req.query.startDate) };
    if (req.query.endDate) where.createdAt = { ...(where.createdAt || {}), [Op.lte]: new Date(req.query.endDate) };

    const txns = await SavingsTransaction.findAll({ where });
    const inflow = txns.filter((t) => t.type === 'deposit').reduce((s, t) => s + parseFloat(t.amount), 0);
    const outflow = txns.filter((t) => t.type === 'withdrawal').reduce((s, t) => s + parseFloat(t.amount), 0);

    return successResponse(res, {
      data: { inflow, outflow, netCashFlow: inflow - outflow, period: { startDate: req.query.startDate, endDate: req.query.endDate } },
      message: 'Cash flow statement generated.',
    });
  } catch (err) { next(err); }
});

export default router;

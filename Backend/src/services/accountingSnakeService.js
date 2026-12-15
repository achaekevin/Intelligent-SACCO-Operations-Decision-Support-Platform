import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { generateTransactionRef, formatAmount } from '../utils/helpers.js';
import { AppError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { assertMakerChecker, ensureGovernanceTables, safeQuery, safeScalar } from '../utils/schemaHelper.js';

const normalBalanceOf = (type) => (['ASSET', 'EXPENSE'].includes(String(type).toUpperCase()) ? 'debit' : 'credit');

const toIsoDateOnly = (value) => {
  if (!value) return new Date().toISOString().slice(0, 10);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? new Date().toISOString().slice(0, 10) : value.toISOString().slice(0, 10);
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
};

class AccountingSnakeService {
  async ensureOpenPeriod(organizationId, entryDate) {
    await ensureGovernanceTables();
    const dt = toIsoDateOnly(entryDate);
    const closed = await safeQuery(
      `SELECT period_name FROM financial_periods
       WHERE organization_id = ? AND status = 'CLOSED' AND start_date <= ? AND end_date >= ? LIMIT 1`,
      [organizationId, dt, dt]
    );
    if (closed.length > 0) {
      throw new ForbiddenError(`Posting rejected: Financial period "${closed[0].period_name}" covering ${dt} is CLOSED.`);
    }
  }

  async listAccounts(organizationId, { type, isActive } = {}) {
    await ensureGovernanceTables();
    const params = [organizationId];
    let extra = '';
    if (type) { extra += ' AND UPPER(coa.account_type) = ?'; params.push(String(type).toUpperCase()); }
    if (isActive !== undefined) { extra += ' AND coa.is_active = ?'; params.push(isActive === 'true' || isActive === true ? 1 : 0); }

    const rows = await safeQuery(
      `SELECT coa.*,
              COALESCE(SUM(jel.debit), 0) AS total_debit,
              COALESCE(SUM(jel.credit), 0) AS total_credit
       FROM chart_of_accounts coa
       LEFT JOIN journal_entry_lines jel ON jel.account_id = coa.id
       WHERE coa.organization_id = ? ${extra}
       GROUP BY coa.id
       ORDER BY coa.account_code ASC`,
      params
    );

    return rows.map((r) => {
      const nb = normalBalanceOf(r.account_type);
      const deb = parseFloat(r.total_debit || 0);
      const cred = parseFloat(r.total_credit || 0);
      const bal = nb === 'debit' ? formatAmount(deb - cred) : formatAmount(cred - deb);
      return {
        id: r.id,
        organizationId: r.organization_id,
        code: r.account_code,
        name: r.account_name,
        type: String(r.account_type).toLowerCase(),
        accountType: r.account_type,
        normalBalance: nb,
        totalDebit: deb,
        totalCredit: cred,
        balance: bal,
        parentId: r.parent_id,
        isActive: Boolean(r.is_active),
        createdAt: r.created_at,
      };
    });
  }

  async createAccount(organizationId, { code, name, type, parentId }) {
    await ensureGovernanceTables();
    const existing = await safeScalar(
      `SELECT COUNT(*) AS total FROM chart_of_accounts WHERE organization_id = ? AND account_code = ?`,
      [organizationId, String(code).trim()]
    );
    if (existing > 0) throw new AppError('Account code already exists.', 409);

    const id = crypto.randomUUID();
    const dbType = String(type || 'ASSET').toUpperCase();
    await sequelize.query(
      `INSERT INTO chart_of_accounts (id, organization_id, account_code, account_name, account_type, parent_id, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, NOW())`,
      { replacements: [id, organizationId, String(code).trim(), name, dbType, parentId || null] }
    );
    return { id, code: String(code).trim(), name, type: dbType.toLowerCase(), normalBalance: normalBalanceOf(dbType), balance: 0, isActive: true };
  }

  async listJournalEntries(organizationId, { page = 1, limit = 20, startDate, endDate } = {}) {
    await ensureGovernanceTables();
    const p = Math.max(1, parseInt(page, 10) || 1);
    const l = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (p - 1) * l;
    const params = [organizationId];
    let extra = '';
    if (startDate) { extra += ' AND je.entry_date >= ?'; params.push(startDate); }
    if (endDate) { extra += ' AND je.entry_date <= ?'; params.push(endDate); }

    const total = await safeScalar(`SELECT COUNT(*) AS total FROM journal_entries je WHERE je.organization_id = ? ${extra}`, params);
    const entries = await safeQuery(
      `SELECT je.*, u.email AS posted_by_email, u.first_name, u.last_name
       FROM journal_entries je
       LEFT JOIN users u ON u.id = je.posted_by
       WHERE je.organization_id = ? ${extra}
       ORDER BY je.entry_date DESC, je.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, l, offset]
    );

    const ids = entries.map((e) => e.id);
    let linesByEntry = {};
    if (ids.length > 0) {
      const ph = ids.map(() => '?').join(',');
      const lines = await safeQuery(
        `SELECT jel.*, coa.account_code, coa.account_name, coa.account_type
         FROM journal_entry_lines jel
         JOIN chart_of_accounts coa ON coa.id = jel.account_id
         WHERE jel.journal_entry_id IN (${ph})`,
        ids
      );
      for (const ln of lines) {
        if (!linesByEntry[ln.journal_entry_id]) linesByEntry[ln.journal_entry_id] = [];
        linesByEntry[ln.journal_entry_id].push({
          id: ln.id,
          accountId: ln.account_id,
          debit: parseFloat(ln.debit || 0),
          credit: parseFloat(ln.credit || 0),
          type: parseFloat(ln.debit || 0) > 0 ? 'debit' : 'credit',
          amount: parseFloat(ln.debit || 0) > 0 ? parseFloat(ln.debit) : parseFloat(ln.credit || 0),
          account: { code: ln.account_code, name: ln.account_name, type: String(ln.account_type).toLowerCase() },
        });
      }
    }

    const mapped = entries.map((e) => {
      const entryLines = linesByEntry[e.id] || [];
      const totalDebit = entryLines.reduce((s, x) => s + x.debit, 0);
      const totalCredit = entryLines.reduce((s, x) => s + x.credit, 0);
      return {
        id: e.id,
        reference: e.entry_number,
        date: e.entry_date,
        description: e.narration,
        postedBy: e.posted_by_email ? `${e.first_name || ''} ${e.last_name || ''}`.trim() || e.posted_by_email : 'System',
        postedById: e.posted_by,
        totalDebit: formatAmount(totalDebit),
        totalCredit: formatAmount(totalCredit),
        status: 'posted',
        lines: entryLines,
        createdAt: e.created_at,
      };
    });

    return { entries: mapped, total, page: p, limit: l };
  }

  async getJournalEntryById(entryId, organizationId) {
    await ensureGovernanceTables();
    const [e] = await safeQuery(
      `SELECT je.*, u.email AS posted_by_email, u.first_name, u.last_name
       FROM journal_entries je
       LEFT JOIN users u ON u.id = je.posted_by
       WHERE je.id = ? AND je.organization_id = ? LIMIT 1`,
      [entryId, organizationId]
    );
    if (!e) return null;

    const lines = await safeQuery(
      `SELECT jel.*, coa.account_code, coa.account_name, coa.account_type
       FROM journal_entry_lines jel
       JOIN chart_of_accounts coa ON coa.id = jel.account_id
       WHERE jel.journal_entry_id = ?`,
      [e.id]
    );
    const entryLines = lines.map((ln) => ({
      id: ln.id,
      accountId: ln.account_id,
      debit: parseFloat(ln.debit || 0),
      credit: parseFloat(ln.credit || 0),
      type: parseFloat(ln.debit || 0) > 0 ? 'debit' : 'credit',
      amount: parseFloat(ln.debit || 0) > 0 ? parseFloat(ln.debit) : parseFloat(ln.credit || 0),
      account: { code: ln.account_code, name: ln.account_name, type: String(ln.account_type).toLowerCase() },
    }));
    const totalDebit = entryLines.reduce((s, x) => s + x.debit, 0);
    const totalCredit = entryLines.reduce((s, x) => s + x.credit, 0);
    return {
      id: e.id,
      reference: e.entry_number,
      date: e.entry_date,
      description: e.narration,
      postedBy: e.posted_by_email ? `${e.first_name || ''} ${e.last_name || ''}`.trim() || e.posted_by_email : 'System',
      postedById: e.posted_by,
      totalDebit: formatAmount(totalDebit),
      totalCredit: formatAmount(totalCredit),
      status: 'posted',
      lines: entryLines,
      createdAt: e.created_at,
    };
  }

  async post({ organizationId, description, date, lines = [], postedBy, transaction: extTx }) {
    await ensureGovernanceTables();
    if (!lines || lines.length < 2) {
      throw new AppError('A journal entry requires at least two balanced lines (debit and credit).', 400);
    }

    const normalized = lines.map((l) => {
      const amt = parseFloat(l.amount ?? Math.max(parseFloat(l.debit || 0), parseFloat(l.credit || 0)));
      const side = l.type ? String(l.type).toLowerCase() : (parseFloat(l.debit || 0) > 0 ? 'debit' : 'credit');
      return { accountId: l.accountId, accountCode: l.accountCode, type: side, amount: amt };
    });

    const totalDebit = normalized.filter((l) => l.type === 'debit').reduce((s, l) => s + l.amount, 0);
    const totalCredit = normalized.filter((l) => l.type === 'credit').reduce((s, l) => s + l.amount, 0);

    if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new AppError(`Journal entry is out of balance: debits=${totalDebit.toFixed(2)} credits=${totalCredit.toFixed(2)}`, 400);
    }

    const entryDate = toIsoDateOnly(date);
    await this.ensureOpenPeriod(organizationId, entryDate);

    const coaRows = await safeQuery(
      `SELECT id, account_code, account_type FROM chart_of_accounts WHERE organization_id = ? AND is_active = 1`,
      [organizationId]
    );
    const codeToRow = new Map(coaRows.map((a) => [a.account_code, a]));
    const idToRow = new Map(coaRows.map((a) => [a.id, a]));

    const t = extTx || (await sequelize.transaction());
    try {
      const entryId = crypto.randomUUID();
      const entryNumber = generateTransactionRef();

      await sequelize.query(
        `INSERT INTO journal_entries (id, organization_id, entry_number, entry_date, narration, posted_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW())`,
        { replacements: [entryId, organizationId, entryNumber, entryDate, description || 'Manual journal entry', postedBy || null], transaction: t }
      );

      for (const ln of normalized) {
        const coa = ln.accountId ? idToRow.get(ln.accountId) : codeToRow.get(String(ln.accountCode || ''));
        if (!coa) throw new AppError(`Account ${ln.accountCode || ln.accountId} not found in Chart of Accounts.`, 400);

        const deb = ln.type === 'debit' ? ln.amount : 0;
        const cred = ln.type === 'credit' ? ln.amount : 0;

        await sequelize.query(
          `INSERT INTO journal_entry_lines (id, journal_entry_id, account_id, debit, credit)
           VALUES (UUID(), ?, ?, ?, ?)`,
          { replacements: [entryId, coa.id, deb, cred], transaction: t }
        );

        const [prevRows] = await sequelize.query(
          `SELECT balance FROM general_ledger WHERE account_id = ? ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE`,
          { replacements: [coa.id], transaction: t }
        );
        const prevBal = parseFloat(prevRows?.[0]?.balance || 0);
        const nb = normalBalanceOf(coa.account_type);
        const delta = nb === 'debit' ? (deb - cred) : (cred - deb);
        const nextBal = formatAmount(prevBal + delta);

        await sequelize.query(
          `INSERT INTO general_ledger (id, account_id, journal_entry_id, posting_date, debit, credit, balance, created_at)
           VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())`,
          { replacements: [coa.id, entryId, entryDate, deb, cred, nextBal], transaction: t }
        );
      }

      if (!extTx) await t.commit();
      return { id: entryId, reference: entryNumber, date: entryDate, description, totalDebit, totalCredit, status: 'posted' };
    } catch (err) {
      if (!extTx) await t.rollback();
      throw err;
    }
  }

  async reverseJournal(entryId, organizationId, reverserUser, reason) {
    const [entry] = await safeQuery(
      `SELECT * FROM journal_entries WHERE id = ? AND organization_id = ? LIMIT 1`,
      [entryId, organizationId]
    );
    if (!entry) throw new NotFoundError('Journal entry not found.');
    if (String(entry.narration || '').startsWith('[REVERSAL OF ')) {
      throw new AppError('Reversal entries cannot themselves be reversed.', 400);
    }

    const alreadyReversed = await safeScalar(
      `SELECT COUNT(*) AS total FROM journal_entries WHERE organization_id = ? AND narration LIKE ?`,
      [organizationId, `[REVERSAL OF ${entry.entry_number}]%`]
    );
    if (alreadyReversed > 0) throw new AppError(`Journal entry ${entry.entry_number} has already been reversed.`, 400);

    // Prevent unverified self-reversal if user originally posted entry
    if (entry.posted_by && reverserUser?.id === entry.posted_by) {
      assertMakerChecker(entry.posted_by, reverserUser.id, 'reverse a journal entry you posted yourself');
    }

    const origLines = await safeQuery(`SELECT * FROM journal_entry_lines WHERE journal_entry_id = ?`, [entry.id]);
    const reversalLines = origLines.map((l) => ({
      accountId: l.account_id,
      type: parseFloat(l.debit || 0) > 0 ? 'credit' : 'debit',
      amount: Math.max(parseFloat(l.debit || 0), parseFloat(l.credit || 0)),
    }));

    return this.post({
      organizationId,
      description: `[REVERSAL OF ${entry.entry_number}] ${reason || 'Controlled reversal'}`,
      date: new Date().toISOString().split('T')[0],
      lines: reversalLines,
      postedBy: reverserUser.id,
    });
  }

  async getGeneralLedger(organizationId, { accountId, startDate, endDate, limit = 100 } = {}) {
    await ensureGovernanceTables();
    const params = [organizationId];
    let extra = '';
    if (accountId) { extra += ' AND gl.account_id = ?'; params.push(accountId); }
    if (startDate) { extra += ' AND gl.posting_date >= ?'; params.push(startDate); }
    if (endDate) { extra += ' AND gl.posting_date <= ?'; params.push(endDate); }

    const rows = await safeQuery(
      `SELECT gl.*, coa.account_code, coa.account_name, coa.account_type, je.entry_number, je.narration
       FROM general_ledger gl
       JOIN chart_of_accounts coa ON coa.id = gl.account_id
       JOIN journal_entries je ON je.id = gl.journal_entry_id
       WHERE coa.organization_id = ? ${extra}
       ORDER BY gl.posting_date DESC, gl.created_at DESC
       LIMIT ?`,
      [...params, Math.min(250, parseInt(limit, 10) || 100)]
    );
    return rows.map((r) => ({
      id: r.id,
      postingDate: r.posting_date,
      entryNumber: r.entry_number,
      narration: r.narration,
      accountCode: r.account_code,
      accountName: r.account_name,
      accountType: String(r.account_type).toLowerCase(),
      debit: parseFloat(r.debit || 0),
      credit: parseFloat(r.credit || 0),
      balance: parseFloat(r.balance || 0),
    }));
  }

  async listIncomeAndExpenses(organizationId) {
    await ensureGovernanceTables();
    const [incomeCategories, expenseCategories, incomeRows, expenseRows] = await Promise.all([
      safeQuery(`SELECT * FROM income_categories ORDER BY name ASC`),
      safeQuery(`SELECT * FROM expense_categories ORDER BY name ASC`),
      safeQuery(
        `SELECT i.*, ic.name AS category_name, b.name AS branch_name
         FROM income i
         LEFT JOIN income_categories ic ON ic.id = i.category_id
         LEFT JOIN branches b ON b.id = i.branch_id
         WHERE b.organization_id = ?
            OR (i.branch_id IS NULL AND EXISTS (
              SELECT 1 FROM journal_entries je WHERE je.organization_id = ? AND je.narration LIKE CONCAT('%(', i.reference, ')%')
            ))
         ORDER BY i.income_date DESC, i.created_at DESC LIMIT 100`,
        [organizationId, organizationId]
      ),
      safeQuery(
        `SELECT e.*, ec.name AS category_name, b.name AS branch_name
         FROM expenses e
         LEFT JOIN expense_categories ec ON ec.id = e.category_id
         LEFT JOIN branches b ON b.id = e.branch_id
         WHERE b.organization_id = ?
            OR (e.branch_id IS NULL AND EXISTS (
              SELECT 1 FROM journal_entries je WHERE je.organization_id = ? AND je.narration LIKE CONCAT('%(', e.reference, ')%')
            ))
         ORDER BY e.expense_date DESC, e.created_at DESC LIMIT 100`,
        [organizationId, organizationId]
      ),
    ]);

    const totalIncome = incomeRows.reduce((s, x) => s + parseFloat(x.amount || 0), 0);
    const totalExpenses = expenseRows.reduce((s, x) => s + parseFloat(x.amount || 0), 0);

    return {
      incomeCategories,
      expenseCategories,
      income: incomeRows,
      expenses: expenseRows,
      summary: { totalIncome, totalExpenses, netSurplus: totalIncome - totalExpenses },
    };
  }

  async recordIncomeOrExpense(organizationId, user, payload) {
    await ensureGovernanceTables();
    const kind = String(payload.kind || 'EXPENSE').toUpperCase();
    const amount = formatAmount(payload.amount);
    if (amount <= 0) throw new AppError('Amount must be positive.', 400);

    const recordDate = toIsoDateOnly(payload.date);
    await this.ensureOpenPeriod(organizationId, recordDate);

    const branchId = payload.branchId || user.branchId || (await safeScalar(`SELECT id AS total FROM branches WHERE organization_id = ? LIMIT 1`, [organizationId]));
    const ref = payload.reference || generateTransactionRef();
    const id = crypto.randomUUID();

    const t = await sequelize.transaction();
    try {
      if (kind === 'INCOME') {
        await sequelize.query(
          `INSERT INTO income (id, category_id, branch_id, amount, reference, received_from, description, income_date, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          { replacements: [id, payload.categoryId, branchId || null, amount, ref, payload.party || 'Member / Partner', payload.description || 'Operating income', recordDate], transaction: t }
        );
        await this.post({
          organizationId,
          description: `Income (${ref}): ${payload.description || payload.party || 'SACCO Income'}`,
          date: recordDate,
          postedBy: user.id,
          transaction: t,
          lines: [
            { accountCode: '1001', type: 'debit', amount },
            { accountCode: '4002', type: 'credit', amount },
          ],
        });
      } else {
        await sequelize.query(
          `INSERT INTO expenses (id, category_id, branch_id, amount, reference, paid_to, description, expense_date, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          { replacements: [id, payload.categoryId, branchId || null, amount, ref, payload.party || 'Vendor / Supplier', payload.description || 'Operating expense', recordDate], transaction: t }
        );
        await this.post({
          organizationId,
          description: `Expense (${ref}): ${payload.description || payload.party || 'SACCO Expense'}`,
          date: recordDate,
          postedBy: user.id,
          transaction: t,
          lines: [
            { accountCode: '5001', type: 'debit', amount },
            { accountCode: '1001', type: 'credit', amount },
          ],
        });
      }
      await t.commit();
    } catch (err) {
      await t.rollback();
      throw err;
    }

    return { id, kind, amount, reference: ref, date: recordDate };
  }

  async getTrialBalance(organizationId) {
    const accounts = await this.listAccounts(organizationId, { isActive: true });
    let totalDebits = 0;
    let totalCredits = 0;
    const rows = accounts.map((a) => {
      const debitCol = a.normalBalance === 'debit' && a.balance >= 0 ? a.balance : (a.normalBalance === 'credit' && a.balance < 0 ? Math.abs(a.balance) : 0);
      const creditCol = a.normalBalance === 'credit' && a.balance >= 0 ? a.balance : (a.normalBalance === 'debit' && a.balance < 0 ? Math.abs(a.balance) : 0);
      totalDebits += debitCol;
      totalCredits += creditCol;
      return { ...a, debitBalance: debitCol, creditBalance: creditCol };
    });
    return {
      accounts: rows,
      totalDebits: formatAmount(totalDebits),
      totalCredits: formatAmount(totalCredits),
      isBalanced: Math.abs(totalDebits - totalCredits) < 0.01,
    };
  }

  async getIncomeStatement(organizationId, { startDate, endDate } = {}) {
    await ensureGovernanceTables();
    const dateConds = [];
    const dateParams = [];
    if (startDate) { dateConds.push('je.entry_date >= ?'); dateParams.push(String(startDate).slice(0, 10)); }
    if (endDate) { dateConds.push('je.entry_date <= ?'); dateParams.push(String(endDate).slice(0, 10)); }
    const whenClause = dateConds.length ? `je.id IS NOT NULL AND ${dateConds.join(' AND ')}` : '1=1';

    const glRows = await safeQuery(
      `SELECT coa.id, coa.account_code, coa.account_name, coa.account_type,
              COALESCE(SUM(CASE WHEN ${whenClause} THEN jel.debit ELSE 0 END), 0) AS total_debit,
              COALESCE(SUM(CASE WHEN ${whenClause} THEN jel.credit ELSE 0 END), 0) AS total_credit
       FROM chart_of_accounts coa
       LEFT JOIN journal_entry_lines jel ON jel.account_id = coa.id
       LEFT JOIN journal_entries je ON je.id = jel.journal_entry_id
       WHERE coa.organization_id = ? AND coa.is_active = 1 AND UPPER(coa.account_type) IN ('INCOME','EXPENSE')
       GROUP BY coa.id
       ORDER BY coa.account_code ASC`,
      [...dateParams, ...dateParams, organizationId]
    );

    const mapped = glRows.map((r) => {
      const nb = normalBalanceOf(r.account_type);
      const deb = parseFloat(r.total_debit || 0);
      const cred = parseFloat(r.total_credit || 0);
      return {
        id: r.id,
        code: r.account_code,
        name: r.account_name,
        type: String(r.account_type).toLowerCase(),
        balance: nb === 'debit' ? formatAmount(deb - cred) : formatAmount(cred - deb),
      };
    });

    const incomeAccounts = mapped.filter((a) => a.type === 'income');
    const expenseAccounts = mapped.filter((a) => a.type === 'expense');
    const totalIncome = formatAmount(incomeAccounts.reduce((s, a) => s + a.balance, 0));
    const totalExpenses = formatAmount(expenseAccounts.reduce((s, a) => s + a.balance, 0));
    return {
      income: incomeAccounts,
      expenses: expenseAccounts,
      totalIncome,
      totalExpenses,
      netIncome: formatAmount(totalIncome - totalExpenses),
      period: { startDate: startDate || null, endDate: endDate || null },
    };
  }

  async getBookBalances(organizationId) {
    const accounts = await this.listAccounts(organizationId, { isActive: true });
    const byCode = Object.fromEntries(accounts.map((a) => [a.code, a]));
    const cashBank = byCode['1001']?.balance || 0;
    const mpesaFloat = byCode['1002']?.balance || 0;
    const loansReceivable = byCode['1100']?.balance || 0;
    const memberSavings = byCode['2001']?.balance || 0;
    const shareCapital = byCode['3001']?.balance || 0;
    return {
      BANK: cashBank,
      CASHBOOK: cashBank,
      MPESA: mpesaFloat,
      cashBankBalance: cashBank,
      mpesaBalance: mpesaFloat,
      loansReceivableBalance: loansReceivable,
      memberSavingsLiability: memberSavings,
      shareCapitalEquity: shareCapital,
    };
  }

  async getCashbook(organizationId, { startDate, endDate, accountCode = null, limit = 100 } = {}) {
    await ensureGovernanceTables();
    const params = [organizationId];
    let extra = '';
    if (accountCode) {
      extra += ' AND coa.account_code = ?';
      params.push(String(accountCode).trim());
    } else {
      extra += " AND coa.account_code IN ('1001','1002')";
    }
    if (startDate) { extra += ' AND gl.posting_date >= ?'; params.push(String(startDate).slice(0, 10)); }
    if (endDate) { extra += ' AND gl.posting_date <= ?'; params.push(String(endDate).slice(0, 10)); }

    const entries = await safeQuery(
      `SELECT gl.id, gl.posting_date AS date, gl.debit, gl.credit, gl.balance,
              coa.account_code AS accountCode, coa.account_name AS accountName,
              je.entry_number AS entryNumber, je.narration
       FROM general_ledger gl
       JOIN chart_of_accounts coa ON coa.id = gl.account_id
       JOIN journal_entries je ON je.id = gl.journal_entry_id
       WHERE coa.organization_id = ? ${extra}
       ORDER BY gl.posting_date DESC, gl.created_at DESC
       LIMIT ?`,
      [...params, Math.min(250, parseInt(limit, 10) || 100)]
    );

    const totalReceipts = formatAmount(entries.reduce((s, r) => s + parseFloat(r.debit || 0), 0));
    const totalPayments = formatAmount(entries.reduce((s, r) => s + parseFloat(r.credit || 0), 0));
    const balances = await this.getBookBalances(organizationId);

    return {
      balances,
      summary: {
        totalReceipts,
        totalPayments,
        netMovement: formatAmount(totalReceipts - totalPayments),
      },
      entries: entries.map((e) => ({
        ...e,
        debit: formatAmount(e.debit || 0),
        credit: formatAmount(e.credit || 0),
        balance: formatAmount(e.balance || 0),
      })),
    };
  }

  async getBalanceSheet(organizationId) {
    const accounts = await this.listAccounts(organizationId, { isActive: true });
    const assets = accounts.filter((a) => a.type === 'asset');
    const liabilities = accounts.filter((a) => a.type === 'liability');
    const equity = accounts.filter((a) => a.type === 'equity');
    const pl = await this.getIncomeStatement(organizationId);
    const totalAssets = formatAmount(assets.reduce((s, a) => s + a.balance, 0));
    const totalLiabilities = formatAmount(liabilities.reduce((s, a) => s + a.balance, 0));
    const totalEquity = formatAmount(equity.reduce((s, a) => s + a.balance, 0) + pl.netIncome);
    return {
      assets,
      liabilities,
      equity,
      currentSurplus: pl.netIncome,
      totalAssets,
      totalLiabilities,
      totalEquity,
      isBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01,
    };
  }

  async getCashFlow(organizationId, { startDate, endDate } = {}) {
    const params = [organizationId];
    let extra = '';
    if (startDate) { extra += ' AND DATE(created_at) >= ?'; params.push(startDate); }
    if (endDate) { extra += ' AND DATE(created_at) <= ?'; params.push(endDate); }

    const inflow = await safeScalar(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE organization_id = ? AND type = 'CREDIT' AND status = 'POSTED' ${extra}`,
      params
    );
    const outflow = await safeScalar(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE organization_id = ? AND type = 'DEBIT' AND status = 'POSTED' ${extra}`,
      params
    );
    return {
      inflow,
      outflow,
      netCashFlow: formatAmount(inflow - outflow),
      period: { startDate: startDate || null, endDate: endDate || null },
    };
  }

  async listReconciliations(organizationId) {
    await ensureGovernanceTables();
    return safeQuery(
      `SELECT r.*, u1.email AS prepared_by_email, u2.email AS approved_by_email
       FROM reconciliations r
       LEFT JOIN users u1 ON u1.id = r.prepared_by
       LEFT JOIN users u2 ON u2.id = r.approved_by
       WHERE r.organization_id = ?
       ORDER BY r.statement_date DESC, r.created_at DESC LIMIT 50`,
      [organizationId]
    );
  }

  async createReconciliation(organizationId, user, payload) {
    await ensureGovernanceTables();
    const type = String(payload.reconciliationType || 'BANK').toUpperCase();
    const sysBal = parseFloat(payload.systemBalance || 0);
    const extBal = parseFloat(payload.externalBalance || 0);
    const variance = formatAmount(extBal - sysBal);
    const id = crypto.randomUUID();
    await sequelize.query(
      `INSERT INTO reconciliations (id, organization_id, reconciliation_type, statement_date, system_balance, external_balance, variance, matched_count, unmatched_count, status, notes, prepared_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      {
        replacements: [
          id, organizationId, type, toIsoDateOnly(payload.statementDate),
          sysBal, extBal, variance, parseInt(payload.matchedCount || 0, 10), parseInt(payload.unmatchedCount || 0, 10),
          Math.abs(variance) < 0.01 ? 'RECONCILED' : 'DRAFT', payload.notes || null, user.id,
        ],
      }
    );
    return { id, reconciliationType: type, systemBalance: sysBal, externalBalance: extBal, variance };
  }

  async approveReconciliation(id, organizationId, checkerUser) {
    const [rec] = await safeQuery(`SELECT * FROM reconciliations WHERE id = ? AND organization_id = ? LIMIT 1`, [id, organizationId]);
    if (!rec) throw new NotFoundError('Reconciliation record not found.');
    assertMakerChecker(rec.prepared_by, checkerUser.id, 'approve a reconciliation you prepared yourself');
    await sequelize.query(`UPDATE reconciliations SET status = 'APPROVED', approved_by = ?, approved_at = NOW() WHERE id = ?`, {
      replacements: [checkerUser.id, rec.id],
    });
    return { id: rec.id, status: 'APPROVED' };
  }

  _normalizePeriodDates(startDate, endDate) {
    const toDateStr = (value) => {
      if (value instanceof Date) return value.toISOString().slice(0, 10);
      const raw = String(value || '').trim();
      const parsed = new Date(raw);
      if (!raw || Number.isNaN(parsed.getTime())) {
        throw new AppError('Valid start and end dates are required.', 400);
      }
      return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : parsed.toISOString().slice(0, 10);
    };
    const startStr = toDateStr(startDate);
    const endStr = toDateStr(endDate);
    if (endStr < startStr) {
      throw new AppError('End date must be on or after start date.', 400);
    }
    return { startStr, endStr };
  }

  async listPeriods(organizationId) {
    await ensureGovernanceTables();
    return safeQuery(`SELECT * FROM financial_periods WHERE organization_id = ? ORDER BY start_date DESC`, [organizationId]);
  }

  async createPeriod(organizationId, { periodName, startDate, endDate }) {
    await ensureGovernanceTables();
    const { startStr, endStr } = this._normalizePeriodDates(startDate, endDate);
    const id = crypto.randomUUID();
    await sequelize.query(
      `INSERT INTO financial_periods (id, organization_id, period_name, start_date, end_date, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'OPEN', NOW())`,
      { replacements: [id, organizationId, String(periodName).trim(), startStr, endStr] }
    );
    return { id, periodName: String(periodName).trim(), startDate: startStr, endDate: endStr, status: 'OPEN' };
  }

  async updatePeriod(id, organizationId, { periodName, startDate, endDate }) {
    await ensureGovernanceTables();
    const [period] = await safeQuery(
      `SELECT * FROM financial_periods WHERE id = ? AND organization_id = ? LIMIT 1`,
      [id, organizationId]
    );
    if (!period) throw new NotFoundError('Financial period not found.');
    if (String(period.status).toUpperCase() !== 'OPEN') {
      throw new AppError('Closed financial periods cannot be edited.', 400);
    }

    const nextName = periodName !== undefined ? String(periodName).trim() : period.period_name;
    if (!nextName || nextName.length < 2) {
      throw new AppError('Period name must be at least 2 characters.', 400);
    }

    const { startStr, endStr } = this._normalizePeriodDates(
      startDate ?? period.start_date,
      endDate ?? period.end_date
    );

    await sequelize.query(
      `UPDATE financial_periods SET period_name = ?, start_date = ?, end_date = ? WHERE id = ? AND organization_id = ?`,
      { replacements: [nextName, startStr, endStr, period.id, organizationId] }
    );
    return {
      id: period.id,
      periodName: nextName,
      startDate: startStr,
      endDate: endStr,
      status: period.status,
    };
  }

  async deletePeriod(id, organizationId) {
    await ensureGovernanceTables();
    const [period] = await safeQuery(
      `SELECT * FROM financial_periods WHERE id = ? AND organization_id = ? LIMIT 1`,
      [id, organizationId]
    );
    if (!period) throw new NotFoundError('Financial period not found.');
    if (String(period.status).toUpperCase() !== 'OPEN') {
      throw new AppError('Closed financial periods cannot be deleted.', 400);
    }

    await sequelize.query(
      `DELETE FROM financial_periods WHERE id = ? AND organization_id = ?`,
      { replacements: [period.id, organizationId] }
    );
    return { id: period.id, periodName: period.period_name };
  }

  async closePeriod(id, organizationId, user, notes) {
    const [period] = await safeQuery(`SELECT * FROM financial_periods WHERE id = ? AND organization_id = ? LIMIT 1`, [id, organizationId]);
    if (!period) throw new NotFoundError('Financial period not found.');
    if (period.status === 'CLOSED') throw new AppError('Period is already closed.', 400);
    await sequelize.query(
      `UPDATE financial_periods SET status = 'CLOSED', closed_by = ?, closed_at = NOW(), closing_notes = ? WHERE id = ?`,
      { replacements: [user.id, notes || 'Closed after reconciliation', period.id] }
    );
    return { id: period.id, periodName: period.period_name, status: 'CLOSED' };
  }

  async getInterestVerification(organizationId) {
    const [loanIntPosted, loanIntExpected, savingsEstAnnual] = await Promise.all([
      safeScalar(
        `SELECT COALESCE(SUM(lr.interest_paid), 0) AS total FROM loan_repayments lr JOIN loans l ON l.id = lr.loan_id JOIN members m ON m.id = l.member_id WHERE m.organization_id = ?`,
        [organizationId]
      ),
      safeScalar(
        `SELECT COALESCE(SUM(l.total_interest), 0) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ?`,
        [organizationId]
      ),
      safeScalar(
        `SELECT COALESCE(SUM(sa.balance * COALESCE(sp.interest_rate, 0) / 100), 0) AS total
         FROM savings_accounts sa
         JOIN members m ON m.id = sa.member_id
         LEFT JOIN savings_products sp ON sp.id = sa.product_id
         WHERE m.organization_id = ? AND sa.status = 'ACTIVE'`,
        [organizationId]
      ),
    ]);
    const loansBreakdown = await safeQuery(
      `SELECT l.loan_number, l.principal_amount, l.interest_rate, l.duration_months, l.total_interest,
              COALESCE(SUM(lr.interest_paid), 0) AS interest_collected,
              m.first_name, m.last_name, m.member_number
       FROM loans l
       JOIN members m ON m.id = l.member_id
       LEFT JOIN loan_repayments lr ON lr.loan_id = l.id
       WHERE m.organization_id = ?
       GROUP BY l.id
       ORDER BY l.created_at DESC LIMIT 25`,
      [organizationId]
    );
    return {
      summary: {
        expectedLoanInterestPortfolio: formatAmount(loanIntExpected),
        collectedLoanInterestToDate: formatAmount(loanIntPosted),
        unearnedOrReceivableInterest: formatAmount(Math.max(0, loanIntExpected - loanIntPosted)),
        projectedAnnualSavingsInterestExpense: formatAmount(savingsEstAnnual),
      },
      loans: loansBreakdown,
    };
  }
}

export default new AccountingSnakeService();

import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { NotFoundError, AppError } from '../utils/errors.js';
import { generateTransactionRef, generateAccountNumber, formatAmount, getPagination } from '../utils/helpers.js';
import { safeQuery, safeScalar, ensureGovernanceTables } from '../utils/schemaHelper.js';

const mapPaymentMethod = (m) => {
  const s = String(m || 'CASH').toUpperCase();
  if (s === 'MPESA') return 'MPESA';
  if (s === 'BANK_TRANSFER' || s === 'BANK') return 'BANK_TRANSFER';
  if (s === 'CHEQUE' || s === 'CHECK') return 'CHEQUE';
  return 'CASH';
};

class SavingsSnakeService {
  async createAccount(organizationId, branchId, memberId, data) {
    await ensureGovernanceTables();
    const [member] = await safeQuery(
      `SELECT id, status FROM members WHERE id = ? AND organization_id = ? LIMIT 1`,
      [memberId, organizationId]
    );
    if (!member) throw new NotFoundError('Member not found.');
    if (String(member.status).toUpperCase() !== 'ACTIVE') {
      throw new AppError('Only active members can open savings accounts.', 400);
    }

    let productId = data.productId || null;
    if (!productId) {
      const codePrefix = data.accountType === 'fixed_deposit' ? 'SAV-EDU' : 'SAV-BOSA';
      const [prod] = await safeQuery(
        `SELECT id FROM savings_products WHERE organization_id = ? AND status = 'ACTIVE' ORDER BY code = ? DESC, created_at ASC LIMIT 1`,
        [organizationId, codePrefix]
      );
      productId = prod?.id || null;
    }

    const id = crypto.randomUUID();
    const acctNo = generateAccountNumber(data.accountType === 'fixed_deposit' ? 'FD' : 'SAV');
    await sequelize.query(
      `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0.00, 0.00, 'ACTIVE', CURDATE(), NOW(), NOW())`,
      { replacements: [id, memberId, productId, acctNo] }
    );

    return {
      id,
      memberId,
      productId,
      accountNumber: acctNo,
      accountType: data.accountType || 'ordinary',
      balance: 0,
      availableBalance: 0,
      status: 'active',
    };
  }

  async getAccounts(organizationId, query = {}) {
    const { page, limit, offset } = getPagination(query);
    const params = [organizationId];
    let extra = '';
    if (query.status) { extra += ' AND LOWER(sa.status) = ?'; params.push(String(query.status).toLowerCase()); }
    if (query.branchId) { extra += ' AND m.branch_id = ?'; params.push(query.branchId); }
    if (query.search) {
      extra += ' AND (sa.account_number LIKE ? OR m.first_name LIKE ? OR m.last_name LIKE ? OR m.member_number LIKE ?)';
      const pat = `%${query.search}%`;
      params.push(pat, pat, pat, pat);
    }

    const total = await safeScalar(
      `SELECT COUNT(*) AS total FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ? ${extra}`,
      params
    );
    const rows = await safeQuery(
      `SELECT sa.*, m.first_name, m.last_name, m.member_number, m.branch_id, sp.name AS product_name, sp.code AS product_code, sp.min_balance
       FROM savings_accounts sa
       JOIN members m ON m.id = sa.member_id
       LEFT JOIN savings_products sp ON sp.id = sa.product_id
       WHERE m.organization_id = ? ${extra}
       ORDER BY sa.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const accounts = rows.map((r) => ({
      id: r.id,
      memberId: r.member_id,
      productId: r.product_id,
      accountNumber: r.account_number,
      accountType: String(r.product_code || 'ordinary').toLowerCase().includes('edu') ? 'fixed_deposit' : 'ordinary',
      balance: parseFloat(r.balance || 0),
      availableBalance: Math.max(0, parseFloat(r.balance || 0) - parseFloat(r.locked_balance || 0)),
      minimumBalance: parseFloat(r.min_balance || 0),
      status: String(r.status || 'ACTIVE').toLowerCase(),
      openedDate: r.opened_date,
      member: {
        id: r.member_id,
        firstName: r.first_name,
        lastName: r.last_name,
        memberNumber: r.member_number,
        branchId: r.branch_id,
      },
      product: r.product_name ? { name: r.product_name, code: r.product_code } : null,
    }));

    return { accounts, total, page, limit };
  }

  async getAccountById(id, organizationId) {
    const [r] = await safeQuery(
      `SELECT sa.*, m.first_name, m.last_name, m.member_number, m.branch_id, sp.name AS product_name, sp.min_balance
       FROM savings_accounts sa
       JOIN members m ON m.id = sa.member_id
       LEFT JOIN savings_products sp ON sp.id = sa.product_id
       WHERE sa.id = ? AND m.organization_id = ? LIMIT 1`,
      [id, organizationId]
    );
    if (!r) throw new NotFoundError('Savings account not found.');
    return {
      id: r.id,
      memberId: r.member_id,
      accountNumber: r.account_number,
      balance: parseFloat(r.balance || 0),
      availableBalance: Math.max(0, parseFloat(r.balance || 0) - parseFloat(r.locked_balance || 0)),
      minimumBalance: parseFloat(r.min_balance || 0),
      status: String(r.status || 'ACTIVE').toLowerCase(),
      member: { id: r.member_id, firstName: r.first_name, lastName: r.last_name, memberNumber: r.member_number, branchId: r.branch_id },
    };
  }

  async getAccountsByMember(memberId, organizationId) {
    const { accounts } = await this.getAccounts(organizationId, { limit: 100 });
    return accounts.filter((a) => a.memberId === memberId);
  }

  async deposit(organizationId, branchId, { accountId, amount, paymentMethod, externalReference, description, processedBy }) {
    const parsedAmount = formatAmount(amount);
    if (parsedAmount <= 0) throw new AppError('Deposit amount must be greater than zero.', 400);

    const t = await sequelize.transaction();
    try {
      const [accRows] = await sequelize.query(
        `SELECT sa.*, m.branch_id FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE sa.id = ? AND m.organization_id = ? LIMIT 1 FOR UPDATE`,
        { replacements: [accountId, organizationId], transaction: t }
      );
      const account = accRows?.[0];
      if (!account) throw new NotFoundError('Savings account not found.');
      if (String(account.status).toUpperCase() !== 'ACTIVE') throw new AppError('Cannot deposit to inactive account.', 400);

      const ref = generateTransactionRef();
      const depId = crypto.randomUUID();
      const balanceBefore = formatAmount(account.balance);
      const balanceAfter = formatAmount(balanceBefore + parsedAmount);

      await sequelize.query(
        `INSERT INTO deposits (id, savings_account_id, transaction_reference, amount, payment_method, channel_reference, status, narrative, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED', ?, NOW())`,
        { replacements: [depId, account.id, ref, parsedAmount, mapPaymentMethod(paymentMethod), externalReference || null, description || 'Savings deposit'], transaction: t }
      );

      await sequelize.query(`UPDATE savings_accounts SET balance = ?, updated_at = NOW() WHERE id = ?`, {
        replacements: [balanceAfter, account.id],
        transaction: t,
      });

      await sequelize.query(
        `INSERT INTO transactions (id, organization_id, branch_id, transaction_number, module, amount, type, status, narrative, created_at)
         VALUES (UUID(), ?, ?, ?, 'SAVINGS', ?, 'CREDIT', 'POSTED', ?, NOW())`,
        { replacements: [organizationId, branchId || account.branch_id || null, ref, parsedAmount, `${description || 'Savings deposit'} (${account.account_number})`], transaction: t }
      );

      await sequelize.query(
        `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, new_values, created_at)
         VALUES (UUID(), ?, 'SAVINGS_DEPOSIT', 'deposits', ?, ?, NOW())`,
        { replacements: [processedBy || null, depId, JSON.stringify({ accountId: account.id, amount: parsedAmount, ref })], transaction: t }
      );

      await t.commit();
      return {
        transaction: { id: depId, reference: ref, type: 'deposit', amount: parsedAmount, balanceBefore, balanceAfter, status: 'completed' },
        account: { id: account.id, accountNumber: account.account_number, memberId: account.member_id, balance: balanceAfter },
      };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async withdraw(organizationId, branchId, { accountId, amount, paymentMethod, description, processedBy }) {
    const parsedAmount = formatAmount(amount);
    if (parsedAmount <= 0) throw new AppError('Withdrawal amount must be greater than zero.', 400);

    const t = await sequelize.transaction();
    try {
      const [accRows] = await sequelize.query(
        `SELECT sa.*, m.branch_id, COALESCE(sp.min_balance, 0) AS min_balance
         FROM savings_accounts sa
         JOIN members m ON m.id = sa.member_id
         LEFT JOIN savings_products sp ON sp.id = sa.product_id
         WHERE sa.id = ? AND m.organization_id = ? LIMIT 1 FOR UPDATE`,
        { replacements: [accountId, organizationId], transaction: t }
      );
      const account = accRows?.[0];
      if (!account) throw new NotFoundError('Savings account not found.');
      if (String(account.status).toUpperCase() !== 'ACTIVE') throw new AppError('Cannot withdraw from inactive account.', 400);

      const balanceBefore = formatAmount(account.balance);
      const balanceAfter = formatAmount(balanceBefore - parsedAmount);
      if (balanceAfter < parseFloat(account.min_balance || 0)) {
        throw new AppError(`Insufficient funds. Minimum balance KES ${account.min_balance} required.`, 400);
      }

      const ref = generateTransactionRef();
      const wId = crypto.randomUUID();
      await sequelize.query(
        `INSERT INTO withdrawals (id, savings_account_id, transaction_reference, amount, fee_amount, payment_method, status, approved_by, narrative, created_at)
         VALUES (?, ?, ?, ?, 0.00, ?, 'COMPLETED', ?, ?, NOW())`,
        { replacements: [wId, account.id, ref, parsedAmount, mapPaymentMethod(paymentMethod), processedBy || null, description || 'Savings withdrawal'], transaction: t }
      );

      await sequelize.query(`UPDATE savings_accounts SET balance = ?, updated_at = NOW() WHERE id = ?`, {
        replacements: [balanceAfter, account.id],
        transaction: t,
      });

      await sequelize.query(
        `INSERT INTO transactions (id, organization_id, branch_id, transaction_number, module, amount, type, status, narrative, created_at)
         VALUES (UUID(), ?, ?, ?, 'SAVINGS', ?, 'DEBIT', 'POSTED', ?, NOW())`,
        { replacements: [organizationId, branchId || account.branch_id || null, ref, parsedAmount, `${description || 'Savings withdrawal'} (${account.account_number})`], transaction: t }
      );

      await t.commit();
      return {
        transaction: { id: wId, reference: ref, type: 'withdrawal', amount: parsedAmount, balanceBefore, balanceAfter, status: 'completed' },
        account: { id: account.id, accountNumber: account.account_number, memberId: account.member_id, balance: balanceAfter },
      };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async transfer(organizationId, { fromAccountId, toAccountId, amount, description, processedBy }) {
    if (fromAccountId === toAccountId) throw new AppError('Cannot transfer to the same account.', 400);
    const parsedAmount = formatAmount(amount);
    if (parsedAmount <= 0) throw new AppError('Transfer amount must be greater than zero.', 400);

    const t = await sequelize.transaction();
    try {
      // Lock both accounts in deterministic ID order to avoid concurrent deadlocks
      const [lockedRows] = await sequelize.query(
        `SELECT sa.* FROM savings_accounts sa JOIN members m ON m.id = sa.member_id
         WHERE sa.id IN (?, ?) AND m.organization_id = ?
         ORDER BY sa.id ASC FOR UPDATE`,
        { replacements: [fromAccountId, toAccountId, organizationId], transaction: t }
      );
      const fromAcc = lockedRows.find((r) => r.id === fromAccountId);
      const toAcc = lockedRows.find((r) => r.id === toAccountId);
      if (!fromAcc) throw new NotFoundError('Source account not found.');
      if (!toAcc) throw new NotFoundError('Destination account not found.');
      if (parseFloat(fromAcc.balance) < parsedAmount) throw new AppError('Insufficient balance for transfer.', 400);

      const ref = generateTransactionRef();
      await sequelize.query(
        `INSERT INTO transfers (id, source_account_id, destination_account_id, transaction_reference, amount, status, narrative, created_at)
         VALUES (UUID(), ?, ?, ?, ?, 'COMPLETED', ?, NOW())`,
        { replacements: [fromAccountId, toAccountId, ref, parsedAmount, description || 'Internal transfer'], transaction: t }
      );
      await sequelize.query(`UPDATE savings_accounts SET balance = balance - ?, updated_at = NOW() WHERE id = ?`, { replacements: [parsedAmount, fromAccountId], transaction: t });
      await sequelize.query(`UPDATE savings_accounts SET balance = balance + ?, updated_at = NOW() WHERE id = ?`, { replacements: [parsedAmount, toAccountId], transaction: t });
      await t.commit();
      return { reference: ref, amount: parsedAmount, processedBy };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async getTransactions(organizationId, query = {}) {
    const { page, limit } = getPagination(query);
    const deps = await safeQuery(
      `SELECT d.id, d.transaction_reference AS reference, 'deposit' AS type, d.amount, d.payment_method, d.narrative AS description, d.status, d.created_at,
              sa.id AS accountId, sa.account_number AS accountNumber, m.id AS memberId, m.first_name, m.last_name, m.member_number
       FROM deposits d
       JOIN savings_accounts sa ON sa.id = d.savings_account_id
       JOIN members m ON m.id = sa.member_id
       WHERE m.organization_id = ?`,
      [organizationId]
    );
    const wds = await safeQuery(
      `SELECT w.id, w.transaction_reference AS reference, 'withdrawal' AS type, w.amount, w.payment_method, w.narrative AS description, w.status, w.created_at,
              sa.id AS accountId, sa.account_number AS accountNumber, m.id AS memberId, m.first_name, m.last_name, m.member_number
       FROM withdrawals w
       JOIN savings_accounts sa ON sa.id = w.savings_account_id
       JOIN members m ON m.id = sa.member_id
       WHERE m.organization_id = ?`,
      [organizationId]
    );
    let combined = [...deps, ...wds]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((x) => ({
        id: x.id,
        reference: x.reference,
        type: x.type,
        amount: parseFloat(x.amount || 0),
        paymentMethod: String(x.payment_method || 'CASH').toLowerCase(),
        description: x.description,
        status: String(x.status || 'COMPLETED').toLowerCase(),
        createdAt: x.created_at,
        savingsAccountId: x.accountId,
        memberId: x.memberId,
        account: { accountNumber: x.accountNumber },
        member: { id: x.memberId, firstName: x.first_name, lastName: x.last_name, memberNumber: x.member_number },
      }));

    if (query.type) combined = combined.filter((x) => x.type === query.type);
    const total = combined.length;
    return { transactions: combined.slice((page - 1) * limit, page * limit), total, page, limit };
  }

  async getAccountTransactions(accountId, organizationId, query = {}) {
    await this.getAccountById(accountId, organizationId);
    const all = await this.getTransactions(organizationId, { limit: 500 });
    const filtered = all.transactions.filter((t) => t.savingsAccountId === accountId);
    const { page, limit } = getPagination(query);
    return { transactions: filtered.slice((page - 1) * limit, page * limit), total: filtered.length, page, limit };
  }
}

export default new SavingsSnakeService();

import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { NotFoundError, AppError, ForbiddenError } from '../utils/errors.js';
import { generateTransactionRef, generateAccountNumber, formatAmount, getPagination } from '../utils/helpers.js';
import { safeQuery, safeScalar, ensureGovernanceTables } from '../utils/schemaHelper.js';
import accountingSnakeService from './accountingSnakeService.js';
import notificationService from './notificationService.js';
import logger from '../utils/logger.js';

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
    const rows = await safeQuery(
      `SELECT sa.*, m.first_name, m.last_name, m.member_number, m.branch_id,
              sp.name AS product_name, sp.code AS product_code, sp.min_balance
       FROM savings_accounts sa
       JOIN members m ON m.id = sa.member_id
       LEFT JOIN savings_products sp ON sp.id = sa.product_id
       WHERE sa.member_id = ? AND m.organization_id = ?
       ORDER BY sa.created_at DESC`,
      [memberId, organizationId]
    );
    return rows.map((r) => ({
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
  }

  async deposit(organizationId, branchId, { accountId, amount, paymentMethod, externalReference, description, processedBy, skipAccounting = false }) {
    const parsedAmount = formatAmount(amount);
    if (parsedAmount <= 0) throw new AppError('Deposit amount must be greater than zero.', 400);

    const t = await sequelize.transaction();
    try {
      const [accRows] = await sequelize.query(
        `SELECT sa.*, m.branch_id, sp.code AS product_code FROM savings_accounts sa JOIN members m ON m.id = sa.member_id LEFT JOIN savings_products sp ON sp.id = sa.product_id WHERE sa.id = ? AND m.organization_id = ? LIMIT 1 FOR UPDATE`,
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

      if (!skipAccounting) {
        const debitCode = mapPaymentMethod(paymentMethod) === 'MPESA' ? '1002' : '1001';
        const isFixed = String(account.product_code || '').toUpperCase().includes('FD');
        const creditCode = isFixed ? '2002' : '2001';
        try {
          await accountingSnakeService.post({
            organizationId,
            description: `Savings deposit ${account.account_number} (${ref})`,
            postedBy: processedBy,
            transaction: t,
            lines: [
              { accountCode: debitCode, type: 'debit', amount: parsedAmount },
              { accountCode: creditCode, type: 'credit', amount: parsedAmount },
            ],
          });
        } catch (glErr) {
          if (glErr instanceof ForbiddenError) throw glErr;
          logger.warn(`Savings deposit GL post skipped (${ref}): ${glErr.message}`);
        }
      }

      await t.commit();
      void notificationService.create({
        organizationId,
        memberId: account.member_id,
        type: 'SUCCESS',
        title: 'Savings Deposit Received',
        message: `Deposit of KES ${parsedAmount.toLocaleString()} credited to ${account.account_number}. Reference: ${ref}. New balance: KES ${balanceAfter.toLocaleString()}.`,
        channels: ['in_app'],
      }).catch(() => {});
      return {
        transaction: { id: depId, reference: ref, type: 'deposit', amount: parsedAmount, balanceBefore, balanceAfter, status: 'completed' },
        account: { id: account.id, accountNumber: account.account_number, memberId: account.member_id, balance: balanceAfter },
      };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async withdraw(organizationId, branchId, { accountId, amount, paymentMethod, description, processedBy, skipAccounting = false, transaction: extTx = null }) {
    const parsedAmount = formatAmount(amount);
    if (parsedAmount <= 0) throw new AppError('Withdrawal amount must be greater than zero.', 400);

    const t = extTx || (await sequelize.transaction());
    try {
      const [accRows] = await sequelize.query(
        `SELECT sa.*, m.branch_id, COALESCE(sp.min_balance, 0) AS min_balance, sp.code AS product_code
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

      if (!skipAccounting) {
        const creditCode = mapPaymentMethod(paymentMethod) === 'MPESA' ? '1002' : '1001';
        const isFixed = String(account.product_code || '').toUpperCase().includes('FD');
        const debitCode = isFixed ? '2002' : '2001';
        try {
          await accountingSnakeService.post({
            organizationId,
            description: `Savings withdrawal ${account.account_number} (${ref})`,
            postedBy: processedBy,
            transaction: t,
            lines: [
              { accountCode: debitCode, type: 'debit', amount: parsedAmount },
              { accountCode: creditCode, type: 'credit', amount: parsedAmount },
            ],
          });
        } catch (glErr) {
          if (glErr instanceof ForbiddenError) throw glErr;
          logger.warn(`Savings withdrawal GL post skipped (${ref}): ${glErr.message}`);
        }
      }

      if (!extTx) {
        await t.commit();
        void notificationService.create({
          organizationId,
          memberId: account.member_id,
          type: 'INFO',
          title: 'Savings Withdrawal Processed',
          message: `Withdrawal of KES ${parsedAmount.toLocaleString()} debited from ${account.account_number}. Reference: ${ref}. New balance: KES ${balanceAfter.toLocaleString()}.`,
          channels: ['in_app'],
        }).catch(() => {});
      }
      return {
        transaction: { id: wId, reference: ref, type: 'withdrawal', amount: parsedAmount, balanceBefore, balanceAfter, status: 'completed' },
        account: { id: account.id, accountNumber: account.account_number, memberId: account.member_id, balance: balanceAfter },
      };
    } catch (err) {
      if (!extTx) await t.rollback();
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
      `SELECT d.id, d.transaction_reference AS reference, 'deposit' AS type, d.amount, d.payment_method, d.narrative AS description,
              COALESCE(NULLIF(d.status, ''), t.status, 'COMPLETED') AS status, d.created_at,
              sa.id AS accountId, sa.account_number AS accountNumber, m.id AS memberId, m.first_name, m.last_name, m.member_number
       FROM deposits d
       JOIN savings_accounts sa ON sa.id = d.savings_account_id
       JOIN members m ON m.id = sa.member_id
       LEFT JOIN transactions t ON t.organization_id = m.organization_id AND t.transaction_number = d.transaction_reference
       WHERE m.organization_id = ?`,
      [organizationId]
    );
    const wds = await safeQuery(
      `SELECT w.id, w.transaction_reference AS reference, 'withdrawal' AS type, w.amount, w.payment_method, w.narrative AS description,
              COALESCE(NULLIF(w.status, ''), t.status, 'COMPLETED') AS status, w.created_at,
              sa.id AS accountId, sa.account_number AS accountNumber, m.id AS memberId, m.first_name, m.last_name, m.member_number
       FROM withdrawals w
       JOIN savings_accounts sa ON sa.id = w.savings_account_id
       JOIN members m ON m.id = sa.member_id
       LEFT JOIN transactions t ON t.organization_id = m.organization_id AND t.transaction_number = w.transaction_reference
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

    if (query.type) combined = combined.filter((x) => x.type === String(query.type).toLowerCase());
    if (query.startDate) {
      const start = new Date(query.startDate);
      if (!Number.isNaN(start.getTime())) combined = combined.filter((x) => new Date(x.createdAt) >= start);
    }
    if (query.endDate) {
      const end = new Date(query.endDate);
      if (!Number.isNaN(end.getTime())) {
        end.setHours(23, 59, 59, 999);
        combined = combined.filter((x) => new Date(x.createdAt) <= end);
      }
    }
    const total = combined.length;
    return { transactions: combined.slice((page - 1) * limit, page * limit), total, page, limit };
  }

  async getAccountTransactions(accountId, organizationId, query = {}) {
    await this.getAccountById(accountId, organizationId);
    const deps = await safeQuery(
      `SELECT d.id, d.transaction_reference AS reference, 'deposit' AS type, d.amount, d.payment_method, d.narrative AS description,
              COALESCE(NULLIF(d.status, ''), t.status, 'COMPLETED') AS status, d.created_at,
              sa.id AS accountId, sa.account_number AS accountNumber, m.id AS memberId, m.first_name, m.last_name, m.member_number
       FROM deposits d
       JOIN savings_accounts sa ON sa.id = d.savings_account_id
       JOIN members m ON m.id = sa.member_id
       LEFT JOIN transactions t ON t.organization_id = m.organization_id AND t.transaction_number = d.transaction_reference
       WHERE sa.id = ? AND m.organization_id = ?`,
      [accountId, organizationId]
    );
    const wds = await safeQuery(
      `SELECT w.id, w.transaction_reference AS reference, 'withdrawal' AS type, w.amount, w.payment_method, w.narrative AS description,
              COALESCE(NULLIF(w.status, ''), t.status, 'COMPLETED') AS status, w.created_at,
              sa.id AS accountId, sa.account_number AS accountNumber, m.id AS memberId, m.first_name, m.last_name, m.member_number
       FROM withdrawals w
       JOIN savings_accounts sa ON sa.id = w.savings_account_id
       JOIN members m ON m.id = sa.member_id
       LEFT JOIN transactions t ON t.organization_id = m.organization_id AND t.transaction_number = w.transaction_reference
       WHERE sa.id = ? AND m.organization_id = ?`,
      [accountId, organizationId]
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
    if (query.type) combined = combined.filter((x) => x.type === String(query.type).toLowerCase());
    if (query.startDate) {
      const start = new Date(query.startDate);
      if (!Number.isNaN(start.getTime())) combined = combined.filter((x) => new Date(x.createdAt) >= start);
    }
    if (query.endDate) {
      const end = new Date(query.endDate);
      if (!Number.isNaN(end.getTime())) {
        end.setHours(23, 59, 59, 999);
        combined = combined.filter((x) => new Date(x.createdAt) <= end);
      }
    }
    const { page, limit } = getPagination(query);
    return { transactions: combined.slice((page - 1) * limit, page * limit), total: combined.length, page, limit };
  }

  async reverseTransaction(transactionId, organizationId, { reason, reversedBy }) {
    const [dep] = await safeQuery(
      `SELECT d.*, 'deposit' AS tx_kind, sa.member_id, m.branch_id, sa.account_number, sp.code AS product_code
       FROM deposits d
       JOIN savings_accounts sa ON sa.id = d.savings_account_id
       JOIN members m ON m.id = sa.member_id
       LEFT JOIN savings_products sp ON sp.id = sa.product_id
       WHERE d.id = ? AND m.organization_id = ? LIMIT 1`,
      [transactionId, organizationId]
    );
    const [wdr] = !dep
      ? await safeQuery(
          `SELECT w.*, 'withdrawal' AS tx_kind, sa.member_id, m.branch_id, sa.account_number, sp.code AS product_code
           FROM withdrawals w
           JOIN savings_accounts sa ON sa.id = w.savings_account_id
           JOIN members m ON m.id = sa.member_id
           LEFT JOIN savings_products sp ON sp.id = sa.product_id
           WHERE w.id = ? AND m.organization_id = ? LIMIT 1`,
          [transactionId, organizationId]
        )
      : [null];

    const orig = dep || wdr;
    if (!orig) throw new NotFoundError('Savings transaction not found.');
    if (String(orig.status || '').toUpperCase() === 'REVERSED' || String(orig.transaction_reference || '').startsWith('REV-')) {
      throw new AppError('Transaction has already been reversed.', 400);
    }

    const parsedAmount = formatAmount(orig.amount);
    const revRef = `REV-${orig.transaction_reference}`.slice(0, 95);
    const revSubId = crypto.randomUUID();
    const revTxId = crypto.randomUUID();
    const t = await sequelize.transaction();
    try {
      const [accRows] = await sequelize.query(
        `SELECT * FROM savings_accounts WHERE id = ? LIMIT 1 FOR UPDATE`,
        { replacements: [orig.savings_account_id], transaction: t }
      );
      const account = accRows?.[0];
      if (!account) throw new NotFoundError('Savings account not found.');

      const curBal = formatAmount(account.balance);
      const newBal = orig.tx_kind === 'deposit' ? formatAmount(curBal - parsedAmount) : formatAmount(curBal + parsedAmount);
      if (newBal < 0) {
        throw new AppError('Cannot reverse deposit: insufficient remaining savings balance.', 400);
      }

      if (orig.tx_kind === 'deposit') {
        await sequelize.query(
          `UPDATE deposits SET status = 'REVERSED' WHERE id = ?`,
          { replacements: [orig.id], transaction: t }
        );
        await sequelize.query(
          `INSERT INTO withdrawals (id, savings_account_id, transaction_reference, amount, fee_amount, payment_method, status, approved_by, narrative, created_at)
           VALUES (?, ?, ?, ?, 0.00, ?, 'COMPLETED', ?, ?, NOW())`,
          { replacements: [revSubId, account.id, revRef, parsedAmount, orig.payment_method, reversedBy || null, `[REVERSAL OF ${orig.transaction_reference}] ${reason}`], transaction: t }
        );
      } else {
        await sequelize.query(
          `UPDATE withdrawals SET status = 'REVERSED' WHERE id = ?`,
          { replacements: [orig.id], transaction: t }
        );
        await sequelize.query(
          `INSERT INTO deposits (id, savings_account_id, transaction_reference, amount, payment_method, status, narrative, created_at)
           VALUES (?, ?, ?, ?, ?, 'COMPLETED', ?, NOW())`,
          { replacements: [revSubId, account.id, revRef, parsedAmount, orig.payment_method, `[REVERSAL OF ${orig.transaction_reference}] ${reason}`], transaction: t }
        );
      }

      await sequelize.query(
        `UPDATE savings_accounts SET balance = ?, updated_at = NOW() WHERE id = ?`,
        { replacements: [newBal, account.id], transaction: t }
      );

      const [origTxRows] = await sequelize.query(
        `SELECT id FROM transactions WHERE organization_id = ? AND transaction_number = ? LIMIT 1`,
        { replacements: [organizationId, orig.transaction_reference], transaction: t }
      );
      const origTxId = origTxRows?.[0]?.id || null;

      await sequelize.query(
        `INSERT INTO transactions (id, organization_id, branch_id, transaction_number, module, amount, type, status, narrative, created_at)
         VALUES (?, ?, ?, ?, 'SAVINGS', ?, ?, 'POSTED', ?, NOW())`,
        {
          replacements: [
            revTxId, organizationId, orig.branch_id || null, revRef, parsedAmount,
            orig.tx_kind === 'deposit' ? 'DEBIT' : 'CREDIT',
            `[REVERSAL OF ${orig.transaction_reference}] ${reason}`,
          ],
          transaction: t,
        }
      );

      if (origTxId) {
        await sequelize.query(`UPDATE transactions SET status = 'REVERSED' WHERE id = ?`, {
          replacements: [origTxId],
          transaction: t,
        });
        await sequelize.query(
          `INSERT INTO transaction_reversals (id, original_transaction_id, reversal_transaction_id, reason, reversed_by, created_at)
           VALUES (UUID(), ?, ?, ?, ?, NOW())`,
          { replacements: [origTxId, revTxId, reason, reversedBy], transaction: t }
        );
      }

      const cashCode = String(orig.payment_method).toUpperCase() === 'MPESA' ? '1002' : '1001';
      const savCode = String(orig.product_code || '').toUpperCase().includes('FD') ? '2002' : '2001';
      const glLines = orig.tx_kind === 'deposit'
        ? [{ accountCode: savCode, type: 'debit', amount: parsedAmount }, { accountCode: cashCode, type: 'credit', amount: parsedAmount }]
        : [{ accountCode: cashCode, type: 'debit', amount: parsedAmount }, { accountCode: savCode, type: 'credit', amount: parsedAmount }];

      try {
        await accountingSnakeService.post({
          organizationId,
          description: `[REVERSAL OF ${orig.transaction_reference}] ${orig.account_number}: ${reason}`,
          postedBy: reversedBy,
          transaction: t,
          lines: glLines,
        });
      } catch (glErr) {
        if (glErr instanceof ForbiddenError) throw glErr;
        logger.warn(`Savings reversal GL post skipped (${revRef}): ${glErr.message}`);
      }

      await t.commit();
      return {
        original: { id: orig.id, reference: orig.transaction_reference, type: orig.tx_kind, amount: parsedAmount },
        reversalReference: revRef,
        newBalance: newBal,
      };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async getTransactionReceipt(transactionId, organizationId) {
    const [dep] = await safeQuery(
      `SELECT d.*, 'deposit' AS tx_kind, sa.account_number, sp.name AS product_name,
              t.status AS ledger_tx_status,
              m.id AS member_id, m.first_name, m.last_name, m.member_number,
              o.name AS org_name, o.phone AS org_phone, o.email AS org_email, o.address AS org_address,
              b.name AS branch_name, b.code AS branch_code
       FROM deposits d
       JOIN savings_accounts sa ON sa.id = d.savings_account_id
       JOIN members m ON m.id = sa.member_id
       LEFT JOIN transactions t ON t.organization_id = m.organization_id AND t.transaction_number = d.transaction_reference
       LEFT JOIN savings_products sp ON sp.id = sa.product_id
       LEFT JOIN organizations o ON o.id = m.organization_id
       LEFT JOIN branches b ON b.id = m.branch_id
       WHERE d.id = ? AND m.organization_id = ? LIMIT 1`,
      [transactionId, organizationId]
    );
    const [wdr] = !dep
      ? await safeQuery(
          `SELECT w.*, 'withdrawal' AS tx_kind, sa.account_number, sp.name AS product_name,
                  t.status AS ledger_tx_status,
                  m.id AS member_id, m.first_name, m.last_name, m.member_number,
                  o.name AS org_name, o.phone AS org_phone, o.email AS org_email, o.address AS org_address,
                  b.name AS branch_name, b.code AS branch_code
           FROM withdrawals w
           JOIN savings_accounts sa ON sa.id = w.savings_account_id
           JOIN members m ON m.id = sa.member_id
           LEFT JOIN transactions t ON t.organization_id = m.organization_id AND t.transaction_number = w.transaction_reference
           LEFT JOIN savings_products sp ON sp.id = sa.product_id
           LEFT JOIN organizations o ON o.id = m.organization_id
           LEFT JOIN branches b ON b.id = m.branch_id
           WHERE w.id = ? AND m.organization_id = ? LIMIT 1`,
          [transactionId, organizationId]
        )
      : [null];

    const tx = dep || wdr;
    if (!tx) throw new NotFoundError('Transaction not found.');

    const resolvedStatus = String(
      (String(tx.ledger_tx_status || '').toUpperCase() === 'REVERSED' ? 'REVERSED' : tx.status) ||
      tx.ledger_tx_status ||
      'COMPLETED'
    ).toLowerCase();

    return {
      receipt: {
        reference: tx.transaction_reference,
        date: tx.created_at,
        type: tx.tx_kind,
        amount: parseFloat(tx.amount || 0),
        paymentMethod: String(tx.payment_method || 'CASH').toLowerCase(),
        externalReference: tx.channel_reference || null,
        description: tx.narrative || '',
        status: resolvedStatus,
      },
      member: {
        id: tx.member_id,
        name: `${tx.first_name || ''} ${tx.last_name || ''}`.trim(),
        memberNumber: tx.member_number,
      },
      account: {
        accountNumber: tx.account_number,
        accountType: tx.product_name || 'Savings',
      },
      teller: { name: 'SACCO Cashier / System' },
      organization: {
        name: tx.org_name || 'Imara SACCO',
        phone: tx.org_phone || '',
        email: tx.org_email || '',
        address: tx.org_address || '',
      },
      branch: {
        name: tx.branch_name || 'Head Office',
        code: tx.branch_code || 'HQ',
      },
    };
  }

  async accrueInterest(organizationId) {
    const activeAccounts = await safeQuery(
      `SELECT sa.id, sa.balance, m.branch_id, COALESCE(sp.interest_rate, 0) AS interest_rate
       FROM savings_accounts sa
       JOIN members m ON m.id = sa.member_id
       LEFT JOIN savings_products sp ON sp.id = sa.product_id
       WHERE m.organization_id = ? AND UPPER(sa.status) = 'ACTIVE' AND COALESCE(sp.interest_rate, 0) > 0`,
      [organizationId]
    );

    let credited = 0;
    for (const account of activeAccounts) {
      const monthlyRate = parseFloat(account.interest_rate || 0) / 100 / 12;
      const interest = formatAmount(parseFloat(account.balance || 0) * monthlyRate);
      if (interest <= 0) continue;

      await this.deposit(organizationId, account.branch_id, {
        accountId: account.id,
        amount: interest,
        paymentMethod: 'internal',
        description: 'Monthly interest credit',
        processedBy: null,
      });
      credited += 1;
    }

    logger.info(`Interest accrual: credited ${credited} accounts in org ${organizationId}`);
    return credited;
  }
}

export default new SavingsSnakeService();

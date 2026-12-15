import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { NotFoundError, AppError, ForbiddenError } from '../utils/errors.js';
import { formatAmount, generateTransactionRef } from '../utils/helpers.js';
import {
  getDbSchema, safeQuery, ensureGovernanceTables, resolveOrganizationId,
} from '../utils/schemaHelper.js';
import savingsSnakeService from './savingsSnakeService.js';
import loanSnakeService from './loanSnakeService.js';

function addFrequencyInterval(dateStr, frequency) {
  const dt = new Date(dateStr || Date.now());
  if (String(frequency).toUpperCase() === 'WEEKLY') {
    dt.setDate(dt.getDate() + 7);
  } else {
    dt.setMonth(dt.getMonth() + 1);
  }
  return dt.toISOString().slice(0, 10);
}

class StandingOrderService {
  async listOrders(organizationId, memberId = null) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) return [];
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const params = [orgId];
    const memFilter = memberId ? 'AND so.member_id = ?' : '';
    if (memberId) params.push(memberId);

    return safeQuery(
      `SELECT so.*, m.member_number, m.first_name, m.last_name, sa.account_number AS source_account_number
       FROM standing_orders so
       JOIN members m ON m.id = so.member_id
       JOIN savings_accounts sa ON sa.id = so.source_account_id
       WHERE so.organization_id = ? ${memFilter}
       ORDER BY so.created_at DESC LIMIT 200`,
      params
    );
  }

  async createOrder(organizationId, { memberId, sourceAccountId, targetType, targetId, amount, frequency = 'MONTHLY', nextRunDate, createdBy }) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) throw new AppError('Standing orders require v2 schema.', 400);
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const parsedAmount = formatAmount(amount);
    if (parsedAmount <= 0) throw new AppError('Standing order amount must be positive.', 400);

    const [srcAcc] = await safeQuery(
      `SELECT sa.id, sa.member_id FROM savings_accounts sa JOIN members m ON m.id = sa.member_id
       WHERE sa.id = ? AND m.organization_id = ? AND sa.member_id = ? AND UPPER(sa.status) = 'ACTIVE' LIMIT 1`,
      [sourceAccountId, orgId, memberId]
    );
    if (!srcAcc) throw new NotFoundError('Active source savings account not found for this member.');

    const normType = String(targetType).toUpperCase();
    if (normType === 'LOAN_REPAYMENT') {
      const [loan] = await safeQuery(
        `SELECT l.id FROM loans l JOIN members m ON m.id = l.member_id
         WHERE l.id = ? AND m.organization_id = ? AND l.status IN ('ACTIVE','RESTRUCTURED') LIMIT 1`,
        [targetId, orgId]
      );
      if (!loan) throw new NotFoundError('Target active loan not found.');
    } else if (normType === 'SAVINGS_TRANSFER') {
      if (targetId === sourceAccountId) throw new AppError('Destination account must differ from source account.', 400);
      const [dst] = await safeQuery(
        `SELECT sa.id FROM savings_accounts sa JOIN members m ON m.id = sa.member_id
         WHERE sa.id = ? AND m.organization_id = ? AND UPPER(sa.status) = 'ACTIVE' LIMIT 1`,
        [targetId, orgId]
      );
      if (!dst) throw new NotFoundError('Target savings account not found.');
    } else if (normType === 'SHARE_PURCHASE') {
      const [sh] = await safeQuery(
        `SELECT sh.id FROM share_accounts sh WHERE sh.id = ? AND sh.member_id = ? AND UPPER(sh.status) = 'ACTIVE' LIMIT 1`,
        [targetId, memberId]
      );
      if (!sh) throw new NotFoundError('Target share capital account not found.');
    } else {
      throw new AppError('Invalid standing order target type.', 400);
    }

    const id = crypto.randomUUID();
    const runDate = (nextRunDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const freq = String(frequency).toUpperCase() === 'WEEKLY' ? 'WEEKLY' : 'MONTHLY';

    await sequelize.query(
      `INSERT INTO standing_orders
       (id, organization_id, member_id, source_account_id, target_type, target_id, amount, frequency, next_run_date, status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, NOW())`,
      { replacements: [id, orgId, memberId, sourceAccountId, normType, targetId, parsedAmount, freq, runDate, createdBy || null] }
    );

    return { id, memberId, sourceAccountId, targetType: normType, targetId, amount: parsedAmount, frequency: freq, nextRunDate: runDate, status: 'ACTIVE' };
  }

  async updateStatus(orderId, organizationId, nextStatus, memberOwnershipId = null) {
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const [order] = await safeQuery(
      `SELECT * FROM standing_orders WHERE id = ? AND organization_id = ? LIMIT 1`,
      [orderId, orgId]
    );
    if (!order) throw new NotFoundError('Standing order not found.');
    if (memberOwnershipId && String(order.member_id) !== String(memberOwnershipId)) {
      throw new ForbiddenError('You may only modify your own standing orders.');
    }

    const cleanStatus = String(nextStatus || '').toUpperCase();
    if (!['ACTIVE', 'PAUSED', 'CANCELLED'].includes(cleanStatus)) {
      throw new AppError('Status must be ACTIVE, PAUSED, or CANCELLED.', 400);
    }

    await sequelize.query(`UPDATE standing_orders SET status = ?, updated_at = NOW() WHERE id = ?`, {
      replacements: [cleanStatus, order.id],
    });
    return { id: order.id, status: cleanStatus };
  }

  async executeDueOrders(organizationId, triggeredBy = null) {
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const dueOrders = await safeQuery(
      `SELECT * FROM standing_orders
       WHERE organization_id = ? AND status = 'ACTIVE' AND next_run_date <= CURDATE()
       ORDER BY next_run_date ASC`,
      [orgId]
    );

    let executedCount = 0;
    let failedCount = 0;

    for (const so of dueOrders) {
      try {
        if (so.target_type === 'SAVINGS_TRANSFER') {
          await savingsSnakeService.transfer(orgId, {
            fromAccountId: so.source_account_id,
            toAccountId: so.target_id,
            amount: so.amount,
            description: `Automated Standing Order (${so.frequency})`,
            processedBy: triggeredBy,
          });
        } else if (so.target_type === 'LOAN_REPAYMENT') {
          const t = await sequelize.transaction();
          try {
            await savingsSnakeService.withdraw(orgId, null, {
              accountId: so.source_account_id,
              amount: so.amount,
              paymentMethod: 'bank_transfer',
              description: `Standing Order deduction for loan repayment`,
              processedBy: triggeredBy,
              transaction: t,
            });
            await loanSnakeService.repay(so.target_id, orgId, {
              amount: so.amount,
              paymentMethod: 'account_debit',
              externalReference: generateTransactionRef(),
              processedBy: triggeredBy,
              transaction: t,
            });
            await t.commit();
          } catch (innerErr) {
            await t.rollback();
            throw innerErr;
          }
        } else if (so.target_type === 'SHARE_PURCHASE') {
          const t = await sequelize.transaction();
          try {
            const [shareRows] = await sequelize.query(
              `SELECT id, share_value FROM share_accounts WHERE id = ? LIMIT 1 FOR UPDATE`,
              { replacements: [so.target_id], transaction: t }
            );
            const shareAcc = shareRows?.[0];
            if (!shareAcc) {
              throw new NotFoundError('Target share account not found.');
            }
            const shareValue = parseFloat(shareAcc.share_value) > 0 ? parseFloat(shareAcc.share_value) : 100;
            const purchaseAmount = formatAmount(so.amount);
            const sharesCount = formatAmount(purchaseAmount / shareValue);

            await savingsSnakeService.withdraw(orgId, null, {
              accountId: so.source_account_id,
              amount: purchaseAmount,
              paymentMethod: 'bank_transfer',
              description: `Standing Order share capital contribution`,
              processedBy: triggeredBy,
              transaction: t,
            });
            await sequelize.query(
              `UPDATE share_accounts
               SET total_shares = (total_amount + ?) / COALESCE(NULLIF(share_value, 0), 100),
                   total_amount = total_amount + ?,
                   updated_at = NOW()
               WHERE id = ?`,
              { replacements: [purchaseAmount, purchaseAmount, so.target_id], transaction: t }
            );
            await sequelize.query(
              `INSERT INTO share_transactions (id, share_account_id, transaction_type, shares_count, price_per_share, total_amount, reference, created_at)
               VALUES (UUID(), ?, 'PURCHASE', ?, ?, ?, ?, NOW())`,
              { replacements: [so.target_id, sharesCount, shareValue, purchaseAmount, generateTransactionRef()], transaction: t }
            );
            await t.commit();
          } catch (innerErr) {
            await t.rollback();
            throw innerErr;
          }
        }

        const nextDate = addFrequencyInterval(so.next_run_date, so.frequency);
        await sequelize.query(
          `UPDATE standing_orders SET next_run_date = ?, last_run_at = NOW(), updated_at = NOW() WHERE id = ?`,
          { replacements: [nextDate, so.id] }
        );
        executedCount += 1;
      } catch {
        failedCount += 1;
      }
    }

    return { evaluated: dueOrders.length, executedCount, failedCount };
  }
}

export default new StandingOrderService();

import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { formatAmount, generateTransactionRef } from '../utils/helpers.js';
import { assertMakerChecker, ensureGovernanceTables, getDbSchema, safeQuery } from '../utils/schemaHelper.js';
import accountingSnakeService from './accountingSnakeService.js';
import approvalService from './approvalService.js';
import notificationService from './notificationService.js';
import logger from '../utils/logger.js';

const SHARE_TRANSFER_TYPE = 'SHARE_TRANSFER';

class ShareService {
  async getSharePolicy(organizationId) {
    await ensureGovernanceTables();
    const rows = await safeQuery(
      `SELECT setting_key, setting_value FROM organization_settings
       WHERE organization_id = ? AND setting_key IN ('share_par_value', 'minimum_share_capital')`,
      [organizationId]
    );
    const map = Object.fromEntries(rows.map((r) => [r.setting_key, parseFloat(r.setting_value)]));
    return {
      parValue: Number.isFinite(map.share_par_value) && map.share_par_value > 0 ? map.share_par_value : 100,
      minimumShareCapital: Number.isFinite(map.minimum_share_capital) && map.minimum_share_capital >= 0 ? map.minimum_share_capital : 500,
      withdrawable: false,
    };
  }

  async listAccounts(organizationId, query = {}) {
    await ensureGovernanceTables();
    const policy = await this.getSharePolicy(organizationId);
    const params = [organizationId];
    let extra = '';
    if (query.status) {
      extra += ' AND LOWER(sh.status) = ?';
      params.push(String(query.status).toLowerCase());
    }
    const rows = await safeQuery(
      `SELECT sh.*, m.first_name, m.last_name, m.member_number,
              (SELECT MAX(st.created_at) FROM share_transactions st WHERE st.share_account_id = sh.id) AS last_tx_at
       FROM share_accounts sh
       JOIN members m ON m.id = sh.member_id
       WHERE m.organization_id = ? ${extra}
       ORDER BY sh.total_amount DESC, sh.created_at DESC`,
      params
    );

    return rows.map((r) => ({
      id: r.id,
      memberId: r.member_id,
      accountNumber: r.account_number,
      accountType: 'share_capital',
      totalShares: parseFloat(r.total_shares || 0),
      shareValue: parseFloat(r.share_value || policy.parValue),
      balance: parseFloat(r.total_amount || 0),
      minimumBalance: policy.minimumShareCapital,
      withdrawable: false,
      status: String(r.status || 'ACTIVE').toLowerCase(),
      lastTransactionAt: r.last_tx_at || r.updated_at || r.created_at,
      member: {
        id: r.member_id,
        firstName: r.first_name,
        lastName: r.last_name,
        memberNumber: r.member_number,
      },
    }));
  }

  async listTransactions(organizationId, query = {}) {
    await ensureGovernanceTables();
    const params = [organizationId];
    let extra = '';
    if (query.memberId) {
      extra += ' AND sh.member_id = ?';
      params.push(query.memberId);
    }
    if (query.type) {
      extra += ' AND UPPER(st.transaction_type) = ?';
      params.push(String(query.type).toUpperCase());
    }
    const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 100));
    params.push(limit);

    const rows = await safeQuery(
      `SELECT st.*, sh.account_number, m.id AS member_id, m.first_name, m.last_name, m.member_number
       FROM share_transactions st
       JOIN share_accounts sh ON sh.id = st.share_account_id
       JOIN members m ON m.id = sh.member_id
       WHERE m.organization_id = ? ${extra}
       ORDER BY st.created_at DESC
       LIMIT ?`,
      params
    );

    return rows.map((r) => ({
      id: r.id,
      shareAccountId: r.share_account_id,
      accountNumber: r.account_number,
      memberId: r.member_id,
      memberName: `${r.first_name || ''} ${r.last_name || ''}`.trim(),
      memberNumber: r.member_number,
      transactionType: String(r.transaction_type || '').toLowerCase(),
      sharesCount: parseFloat(r.shares_count || 0),
      pricePerShare: parseFloat(r.price_per_share || 0),
      totalAmount: parseFloat(r.total_amount || 0),
      reference: r.reference,
      createdAt: r.created_at,
    }));
  }

  async getMyShares(memberId, organizationId) {
    const policy = await this.getSharePolicy(organizationId);
    const [account] = await safeQuery(
      `SELECT sh.* FROM share_accounts sh
       JOIN members m ON m.id = sh.member_id
       WHERE sh.member_id = ? AND m.organization_id = ? LIMIT 1`,
      [memberId, organizationId]
    );
    const transactions = account
      ? await this.listTransactions(organizationId, { memberId, limit: 50 })
      : [];
    return {
      account: account
        ? {
            id: account.id,
            accountNumber: account.account_number,
            totalShares: parseFloat(account.total_shares || 0),
            shareValue: parseFloat(account.share_value || policy.parValue),
            totalAmount: parseFloat(account.total_amount || 0),
            status: String(account.status || 'ACTIVE').toLowerCase(),
          }
        : null,
      transactions,
      policy,
    };
  }

  async getShareStatement(memberId, organizationId) {
    const [member] = await safeQuery(
      `SELECT id, member_number, first_name, last_name, status FROM members WHERE id = ? AND organization_id = ? LIMIT 1`,
      [memberId, organizationId]
    );
    if (!member) throw new NotFoundError('Member not found.');
    const myShares = await this.getMyShares(memberId, organizationId);
    return {
      member: {
        id: member.id,
        memberNumber: member.member_number,
        firstName: member.first_name,
        lastName: member.last_name,
        status: String(member.status || '').toLowerCase(),
      },
      ...myShares,
      generatedAt: new Date().toISOString(),
    };
  }

  async contribute(organizationId, branchId, { memberId, amount, paymentMethod = 'CASH', externalReference, description, processedBy }) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) {
      throw new AppError('Share capital accounting requires relational share schema.', 400);
    }
    await ensureGovernanceTables();

    const parsedAmount = formatAmount(amount);
    if (parsedAmount <= 0) throw new AppError('Share contribution amount must be greater than zero.', 400);

    const policy = await this.getSharePolicy(organizationId);
    const ref = (externalReference || generateTransactionRef('SHR')).trim();

    const t = await sequelize.transaction();
    try {
      const [mRows] = await sequelize.query(
        `SELECT id, branch_id, member_number, first_name, last_name, status
         FROM members WHERE id = ? AND organization_id = ? LIMIT 1`,
        { replacements: [memberId, organizationId], transaction: t }
      );
      const member = mRows?.[0];
      if (!member) throw new NotFoundError('Member not found.');
      if (String(member.status).toUpperCase() !== 'ACTIVE') {
        throw new AppError('Only active members can contribute share capital.', 400);
      }

      const [dupRows] = await sequelize.query(
        `SELECT id FROM share_transactions WHERE reference = ? LIMIT 1`,
        { replacements: [ref], transaction: t }
      );
      if (dupRows?.length > 0) {
        throw new ConflictError(`Duplicate share transaction reference: ${ref}.`);
      }

      let [shRows] = await sequelize.query(
        `SELECT * FROM share_accounts WHERE member_id = ? LIMIT 1 FOR UPDATE`,
        { replacements: [memberId], transaction: t }
      );
      let shAcc = shRows?.[0];
      const parValue = parseFloat(shAcc?.share_value || policy.parValue) || 100;

      if (!shAcc) {
        const shId = crypto.randomUUID();
        const shNum = `SH-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
        await sequelize.query(
          `INSERT INTO share_accounts (id, member_id, account_number, total_shares, share_value, total_amount, status, created_at, updated_at)
           VALUES (?, ?, ?, 0.0000, ?, 0.00, 'ACTIVE', NOW(), NOW())`,
          { replacements: [shId, memberId, shNum, parValue], transaction: t }
        );
        [shRows] = await sequelize.query(`SELECT * FROM share_accounts WHERE id = ? LIMIT 1 FOR UPDATE`, {
          replacements: [shId],
          transaction: t,
        });
        shAcc = shRows[0];
      }

      const methodUpper = String(paymentMethod || 'CASH').toUpperCase();
      let debitCode = methodUpper === 'MPESA' ? '1002' : '1001';

      if (methodUpper === 'SAVINGS_TRANSFER' || methodUpper === 'SAVINGS') {
        const [savRows] = await sequelize.query(
          `SELECT sa.id, sa.account_number, sa.balance, COALESCE(sp.min_balance, 0) AS min_balance
           FROM savings_accounts sa
           LEFT JOIN savings_products sp ON sp.id = sa.product_id
           WHERE sa.member_id = ? AND sa.status = 'ACTIVE'
           ORDER BY sa.created_at ASC LIMIT 1 FOR UPDATE`,
          { replacements: [memberId], transaction: t }
        );
        const savAcc = savRows?.[0];
        if (!savAcc) throw new AppError('No active savings account found to transfer from.', 400);
        const available = formatAmount(parseFloat(savAcc.balance) - parseFloat(savAcc.min_balance || 0));
        if (available < parsedAmount) {
          throw new AppError(`Insufficient withdrawable savings (available: KES ${available.toLocaleString()}).`, 400);
        }
        await sequelize.query(
          `UPDATE savings_accounts SET balance = balance - ?, updated_at = NOW() WHERE id = ?`,
          { replacements: [parsedAmount, savAcc.id], transaction: t }
        );
        await sequelize.query(
          `INSERT INTO withdrawals (id, savings_account_id, transaction_reference, amount, fee_amount, payment_method, status, approved_by, narrative, created_at)
           VALUES (UUID(), ?, ?, ?, 0.00, 'CASH', 'COMPLETED', ?, ?, NOW())`,
          { replacements: [savAcc.id, `${ref}-SAV`, parsedAmount, processedBy || null, `Transfer to Share Capital (${shAcc.account_number})`], transaction: t }
        );
        debitCode = '2001';
      }

      const sharesAdded = Number((parsedAmount / parValue).toFixed(4));
      const newShares = Number((parseFloat(shAcc.total_shares || 0) + sharesAdded).toFixed(4));
      const newAmount = formatAmount(parseFloat(shAcc.total_amount || 0) + parsedAmount);

      await sequelize.query(
        `UPDATE share_accounts SET total_shares = ?, total_amount = ?, updated_at = NOW() WHERE id = ?`,
        { replacements: [newShares, newAmount, shAcc.id], transaction: t }
      );

      const stId = crypto.randomUUID();
      await sequelize.query(
        `INSERT INTO share_transactions (id, share_account_id, transaction_type, shares_count, price_per_share, total_amount, reference, created_at)
         VALUES (?, ?, 'PURCHASE', ?, ?, ?, ?, NOW())`,
        { replacements: [stId, shAcc.id, sharesAdded, parValue, parsedAmount, ref], transaction: t }
      );

      await sequelize.query(
        `INSERT INTO transactions (id, organization_id, branch_id, transaction_number, module, amount, type, status, narrative, created_at)
         VALUES (UUID(), ?, ?, ?, 'SHARES', ?, 'CREDIT', 'POSTED', ?, NOW())`,
        {
          replacements: [
            organizationId,
            branchId || member.branch_id || null,
            ref,
            parsedAmount,
            description || `Share capital purchase (${sharesAdded} shares @ KES ${parValue}) for ${member.member_number}`,
          ],
          transaction: t,
        }
      );

      try {
        await accountingSnakeService.post({
          organizationId,
          description: `Share Capital Contribution ${shAcc.account_number} (${ref})`,
          postedBy: processedBy,
          transaction: t,
          lines: [
            { accountCode: debitCode, type: 'debit', amount: parsedAmount },
            { accountCode: '3001', type: 'credit', amount: parsedAmount },
          ],
        });
      } catch (glErr) {
        if (glErr instanceof ForbiddenError) throw glErr;
        logger.warn(`Share capital GL post skipped (${ref}): ${glErr.message}`);
      }

      await t.commit();

      void notificationService.create({
        organizationId,
        memberId,
        type: 'SUCCESS',
        title: 'Share Capital Contribution Recorded',
        message: `Your share capital contribution of KES ${parsedAmount.toLocaleString()} (${sharesAdded} shares) was credited to ${shAcc.account_number}. Ref: ${ref}.`,
        channels: ['in_app'],
      }).catch(() => {});

      return {
        transaction: { id: stId, reference: ref, amount: parsedAmount, sharesAdded, pricePerShare: parValue },
        account: {
          id: shAcc.id,
          accountNumber: shAcc.account_number,
          totalShares: newShares,
          totalAmount: newAmount,
        },
      };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async transferShares(organizationId, { fromMemberId, toMemberId, amount, reason, initiatedBy, approvalRequestId }) {
    if (String(fromMemberId) === String(toMemberId)) {
      throw new AppError('Source and destination members must be different.', 400);
    }
    const parsedAmount = formatAmount(amount);
    if (parsedAmount <= 0) throw new AppError('Transfer amount must be positive.', 400);

    if (!approvalRequestId) {
      const reqRow = await approvalService.createRequest({
        organizationId,
        requestType: SHARE_TRANSFER_TYPE,
        entityId: fromMemberId,
        referenceNo: generateTransactionRef('SHTRF'),
        amount: parsedAmount,
        title: `Share Capital Transfer Request (KES ${parsedAmount.toLocaleString()})`,
        reason: reason || 'Member-to-member non-withdrawable share transfer',
        maker: initiatedBy,
        metadata: { fromMemberId, toMemberId, amount: parsedAmount, reason },
      });
      return { requiresApproval: true, approvalRequest: reqRow };
    }

    const reqRow = await approvalService.getById(approvalRequestId, organizationId);
    if (reqRow.decision !== 'APPROVED' || reqRow.request_type !== SHARE_TRANSFER_TYPE) {
      throw new ForbiddenError('Share transfer requires approved maker-checker authorization.');
    }
    assertMakerChecker(reqRow.maker_id, reqRow.checker_id, 'authorize your own share transfer');

    const policy = await this.getSharePolicy(organizationId);
    const refBase = generateTransactionRef('SHTRF');

    const t = await sequelize.transaction();
    try {
      const [toMemRows] = await sequelize.query(
        `SELECT id, status FROM members WHERE id = ? AND organization_id = ? LIMIT 1`,
        { replacements: [toMemberId, organizationId], transaction: t }
      );
      if (!toMemRows?.[0] || String(toMemRows[0].status).toUpperCase() !== 'ACTIVE') {
        throw new AppError('Recipient member must exist and be active.', 400);
      }

      const [fromRows] = await sequelize.query(
        `SELECT sh.* FROM share_accounts sh JOIN members m ON m.id = sh.member_id
         WHERE sh.member_id = ? AND m.organization_id = ? LIMIT 1 FOR UPDATE`,
        { replacements: [fromMemberId, organizationId], transaction: t }
      );
      const fromAcc = fromRows?.[0];
      if (!fromAcc) throw new NotFoundError('Source member share account not found.');
      if (formatAmount(fromAcc.total_amount) < parsedAmount) {
        throw new AppError('Insufficient share capital balance for transfer.', 400);
      }

      let [toRows] = await sequelize.query(
        `SELECT * FROM share_accounts WHERE member_id = ? LIMIT 1 FOR UPDATE`,
        { replacements: [toMemberId], transaction: t }
      );
      let toAcc = toRows?.[0];
      if (!toAcc) {
        const newId = crypto.randomUUID();
        const shNum = `SH-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
        await sequelize.query(
          `INSERT INTO share_accounts (id, member_id, account_number, total_shares, share_value, total_amount, status, created_at, updated_at)
           VALUES (?, ?, ?, 0.0000, ?, 0.00, 'ACTIVE', NOW(), NOW())`,
          { replacements: [newId, toMemberId, shNum, policy.parValue], transaction: t }
        );
        [toRows] = await sequelize.query(`SELECT * FROM share_accounts WHERE id = ? LIMIT 1 FOR UPDATE`, {
          replacements: [newId],
          transaction: t,
        });
        toAcc = toRows[0];
      }

      const par = parseFloat(fromAcc.share_value || policy.parValue) || 100;
      const sharesMoved = Number((parsedAmount / par).toFixed(4));

      await sequelize.query(
        `UPDATE share_accounts SET total_shares = GREATEST(0, total_shares - ?), total_amount = total_amount - ?, updated_at = NOW() WHERE id = ?`,
        { replacements: [sharesMoved, parsedAmount, fromAcc.id], transaction: t }
      );
      await sequelize.query(
        `UPDATE share_accounts SET total_shares = total_shares + ?, total_amount = total_amount + ?, updated_at = NOW() WHERE id = ?`,
        { replacements: [sharesMoved, parsedAmount, toAcc.id], transaction: t }
      );

      await sequelize.query(
        `INSERT INTO share_transactions (id, share_account_id, transaction_type, shares_count, price_per_share, total_amount, reference, created_at)
         VALUES (UUID(), ?, 'TRANSFER', ?, ?, ?, ?, NOW()), (UUID(), ?, 'TRANSFER', ?, ?, ?, ?, NOW())`,
        {
          replacements: [
            fromAcc.id, -sharesMoved, par, parsedAmount, `${refBase}-OUT`,
            toAcc.id, sharesMoved, par, parsedAmount, `${refBase}-IN`,
          ],
          transaction: t,
        }
      );

      await sequelize.query(
        `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, new_values, created_at)
         VALUES (UUID(), ?, 'SHARE_TRANSFERRED', 'share_accounts', ?, ?, NOW())`,
        {
          replacements: [
            initiatedBy.id,
            fromAcc.id,
            JSON.stringify({ fromMemberId, toMemberId, amount: parsedAmount, sharesMoved, reason, reference: refBase, organizationId }),
          ],
          transaction: t,
        }
      );

      await t.commit();
      return { reference: refBase, amount: parsedAmount, sharesMoved, fromMemberId, toMemberId };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async adjustShares(organizationId, { memberId, amountDelta, reason, authorizedBy }) {
    const delta = formatAmount(amountDelta);
    if (delta === 0) throw new AppError('Adjustment amount cannot be zero.', 400);
    if (!reason || String(reason).trim().length < 5) {
      throw new AppError('Adjustment reason of at least 5 characters is required.', 400);
    }

    const policy = await this.getSharePolicy(organizationId);
    const ref = generateTransactionRef('SHADJ');
    const t = await sequelize.transaction();
    try {
      const [rows] = await sequelize.query(
        `SELECT sh.* FROM share_accounts sh JOIN members m ON m.id = sh.member_id
         WHERE sh.member_id = ? AND m.organization_id = ? LIMIT 1 FOR UPDATE`,
        { replacements: [memberId, organizationId], transaction: t }
      );
      const acc = rows?.[0];
      if (!acc) throw new NotFoundError('Share account not found for member.');

      const nextAmount = formatAmount(parseFloat(acc.total_amount || 0) + delta);
      if (nextAmount < 0) throw new AppError('Adjustment would cause negative share capital balance.', 400);

      const par = parseFloat(acc.share_value || policy.parValue) || 100;
      const sharesDelta = Number((delta / par).toFixed(4));
      const nextShares = Math.max(0, Number((parseFloat(acc.total_shares || 0) + sharesDelta).toFixed(4)));

      await sequelize.query(
        `UPDATE share_accounts SET total_shares = ?, total_amount = ?, updated_at = NOW() WHERE id = ?`,
        { replacements: [nextShares, nextAmount, acc.id], transaction: t }
      );

      await sequelize.query(
        `INSERT INTO share_transactions (id, share_account_id, transaction_type, shares_count, price_per_share, total_amount, reference, created_at)
         VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())`,
        {
          replacements: [
            acc.id,
            delta > 0 ? 'PURCHASE' : 'REDEMPTION',
            Math.abs(sharesDelta),
            par,
            Math.abs(delta),
            ref,
          ],
          transaction: t,
        }
      );

      try {
        const absAmt = Math.abs(delta);
        const lines = delta > 0
          ? [{ accountCode: '1001', type: 'debit', amount: absAmt }, { accountCode: '3001', type: 'credit', amount: absAmt }]
          : [{ accountCode: '3001', type: 'debit', amount: absAmt }, { accountCode: '2001', type: 'credit', amount: absAmt }];
        await accountingSnakeService.post({
          organizationId,
          description: `Authorized Share Capital Adjustment (${ref}): ${reason}`,
          postedBy: authorizedBy,
          transaction: t,
          lines,
        });
      } catch (glErr) {
        if (glErr instanceof ForbiddenError) throw glErr;
      }

      await sequelize.query(
        `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, new_values, created_at)
         VALUES (UUID(), ?, 'SHARE_ADJUSTMENT', 'share_accounts', ?, ?, NOW())`,
        {
          replacements: [
            authorizedBy,
            acc.id,
            JSON.stringify({ memberId, amountDelta: delta, sharesDelta, reason, reference: ref, organizationId }),
          ],
          transaction: t,
        }
      );

      await t.commit();
      return { id: acc.id, accountNumber: acc.account_number, totalShares: nextShares, totalAmount: nextAmount, reference: ref };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }
}

export default new ShareService();

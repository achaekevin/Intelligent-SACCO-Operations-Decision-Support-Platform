import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { NotFoundError, AppError, ConflictError } from '../utils/errors.js';
import { formatAmount, generateTransactionRef } from '../utils/helpers.js';
import {
  getDbSchema, safeQuery, assertMakerChecker, ensureGovernanceTables, resolveOrganizationId,
} from '../utils/schemaHelper.js';
import accountingSnakeService from './accountingSnakeService.js';
import logger from '../utils/logger.js';

class DividendService {
  async listDeclarations(organizationId) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) return [];
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);

    const declarations = await safeQuery(
      `SELECT dd.*, u1.email AS declared_by_email, u2.email AS approved_by_email
       FROM dividend_declarations dd
       LEFT JOIN users u1 ON u1.id = dd.declared_by
       LEFT JOIN users u2 ON u2.id = dd.approved_by
       WHERE dd.organization_id = ?
       ORDER BY dd.financial_year DESC, dd.created_at DESC`,
      [orgId]
    );

    const memberPayouts = await safeQuery(
      `SELECT d.*, sa.account_number, m.member_number, m.first_name, m.last_name
       FROM dividends d
       JOIN share_accounts sa ON sa.id = d.share_account_id
       JOIN members m ON m.id = sa.member_id
       WHERE m.organization_id = ?
       ORDER BY d.financial_year DESC, d.net_dividend DESC LIMIT 200`,
      [orgId]
    );

    return { declarations, payouts: memberPayouts };
  }

  async declareDividends(organizationId, { financialYear, dividendRate, withholdingTaxRate = 5, declaredBy }) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) {
      throw new AppError('Dividend engine requires v2 schema.', 400);
    }
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const yr = parseInt(financialYear, 10);
    const rate = parseFloat(dividendRate);
    const whtRate = parseFloat(withholdingTaxRate ?? 5);

    if (!yr || yr < 2000 || yr > 2100) throw new AppError('Valid financial year is required.', 400);
    if (!Number.isFinite(rate) || rate <= 0 || rate > 100) throw new AppError('Dividend rate must be between 0 and 100%.', 400);
    if (!Number.isFinite(whtRate) || whtRate < 0 || whtRate > 50) throw new AppError('Withholding tax rate must be between 0 and 50%.', 400);

    const [existing] = await safeQuery(
      `SELECT id, status FROM dividend_declarations WHERE organization_id = ? AND financial_year = ? LIMIT 1`,
      [orgId, yr]
    );
    if (existing) {
      throw new ConflictError(`Dividends for financial year ${yr} have already been declared (${existing.status}).`);
    }

    const shareAccounts = await safeQuery(
      `SELECT sh.*, m.id AS member_id, m.member_number, m.first_name, m.last_name
       FROM share_accounts sh
       JOIN members m ON m.id = sh.member_id
       WHERE m.organization_id = ? AND UPPER(sh.status) = 'ACTIVE' AND sh.total_amount > 0`,
      [orgId]
    );
    if (shareAccounts.length === 0) {
      throw new AppError('No active share capital accounts with positive balances found.', 400);
    }

    const t = await sequelize.transaction();
    try {
      const declId = crypto.randomUUID();
      let totalGross = 0;
      let totalTax = 0;
      let totalNet = 0;

      for (const sh of shareAccounts) {
        const shareCapital = formatAmount(sh.total_amount);
        const gross = formatAmount(shareCapital * (rate / 100));
        if (gross <= 0) continue;
        const tax = formatAmount(gross * (whtRate / 100));
        const net = formatAmount(gross - tax);

        totalGross = formatAmount(totalGross + gross);
        totalTax = formatAmount(totalTax + tax);
        totalNet = formatAmount(totalNet + net);

        await sequelize.query(
          `INSERT INTO dividends (id, share_account_id, financial_year, dividend_rate, gross_dividend, withholding_tax, net_dividend, status, created_at)
           VALUES (UUID(), ?, ?, ?, ?, ?, ?, 'DECLARED', NOW())`,
          { replacements: [sh.id, yr, rate, gross, tax, net], transaction: t }
        );
      }

      await sequelize.query(
        `INSERT INTO dividend_declarations
         (id, organization_id, financial_year, dividend_rate, withholding_tax_rate, total_gross, total_tax, total_net, member_count, status, declared_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DECLARED', ?, NOW())`,
        {
          replacements: [declId, orgId, yr, rate, whtRate, totalGross, totalTax, totalNet, shareAccounts.length, declaredBy],
          transaction: t,
        }
      );

      await sequelize.query(
        `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, new_values, created_at)
         VALUES (UUID(), ?, 'DIVIDEND_DECLARED', 'dividend_declarations', ?, ?, NOW())`,
        {
          replacements: [declaredBy, declId, JSON.stringify({ financialYear: yr, rate, whtRate, totalGross, totalNet, memberCount: shareAccounts.length })],
          transaction: t,
        }
      );

      await t.commit();
      return {
        id: declId,
        financialYear: yr,
        dividendRate: rate,
        withholdingTaxRate: whtRate,
        totalGross,
        totalTax,
        totalNet,
        memberCount: shareAccounts.length,
        status: 'DECLARED',
      };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async approveAndPayDividends(declarationId, organizationId, checkerUser) {
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const t = await sequelize.transaction();
    let decl;
    let totalCredited = 0;
    let paidCount = 0;

    try {
      const [rows] = await sequelize.query(
        `SELECT * FROM dividend_declarations WHERE id = ? AND organization_id = ? LIMIT 1 FOR UPDATE`,
        { replacements: [declarationId, orgId], transaction: t }
      );
      decl = rows?.[0];
      if (!decl) throw new NotFoundError('Dividend declaration not found.');
      if (String(decl.status).toUpperCase() === 'PAID') {
        throw new AppError(`Dividends for FY ${decl.financial_year} have already been paid out.`, 400);
      }

      assertMakerChecker(decl.declared_by, checkerUser.id, 'approve and distribute dividends you declared');

      const [divRows] = await sequelize.query(
        `SELECT d.*, sh.member_id, m.branch_id, m.member_number
         FROM dividends d
         JOIN share_accounts sh ON sh.id = d.share_account_id
         JOIN members m ON m.id = sh.member_id
         WHERE m.organization_id = ? AND d.financial_year = ? AND d.status = 'DECLARED'
         FOR UPDATE`,
        { replacements: [orgId, decl.financial_year], transaction: t }
      );

      for (const div of divRows) {
        const net = formatAmount(div.net_dividend);
        if (net <= 0) continue;

        const [savRows] = await sequelize.query(
          `SELECT id, balance FROM savings_accounts WHERE member_id = ? AND UPPER(status) = 'ACTIVE' ORDER BY created_at ASC LIMIT 1 FOR UPDATE`,
          { replacements: [div.member_id], transaction: t }
        );
        const targetAcc = savRows?.[0];
        if (!targetAcc) continue;

        const ref = generateTransactionRef();
        await sequelize.query(
          `UPDATE savings_accounts SET balance = balance + ?, updated_at = NOW() WHERE id = ?`,
          { replacements: [net, targetAcc.id], transaction: t }
        );
        await sequelize.query(
          `INSERT INTO deposits (id, savings_account_id, transaction_reference, amount, payment_method, status, narrative, created_at)
           VALUES (UUID(), ?, ?, ?, 'BANK_TRANSFER', 'COMPLETED', ?, NOW())`,
          { replacements: [targetAcc.id, ref, net, `FY ${decl.financial_year} Net Dividend Payout (${decl.dividend_rate}%)`], transaction: t }
        );
        await sequelize.query(
          `INSERT INTO transactions (id, organization_id, branch_id, transaction_number, module, amount, type, status, narrative, created_at)
           VALUES (UUID(), ?, ?, ?, 'SHARES', ?, 'CREDIT', 'POSTED', ?, NOW())`,
          { replacements: [orgId, div.branch_id || null, ref, net, `FY ${decl.financial_year} Dividend Credit (${div.member_number})`], transaction: t }
        );
        await sequelize.query(
          `UPDATE dividends SET status = 'PAID', paid_at = NOW() WHERE id = ?`,
          { replacements: [div.id], transaction: t }
        );

        totalCredited = formatAmount(totalCredited + net);
        paidCount += 1;
      }

      await sequelize.query(
        `UPDATE dividend_declarations SET status = 'PAID', approved_by = ?, paid_at = NOW() WHERE id = ?`,
        { replacements: [checkerUser.id, decl.id], transaction: t }
      );

      await sequelize.query(
        `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, new_values, created_at)
         VALUES (UUID(), ?, 'DIVIDEND_PAID', 'dividend_declarations', ?, ?, NOW())`,
        {
          replacements: [checkerUser.id, decl.id, JSON.stringify({ financialYear: decl.financial_year, paidCount, totalCredited })],
          transaction: t,
        }
      );

      await t.commit();
    } catch (err) {
      await t.rollback();
      throw err;
    }

    if (totalCredited > 0) {
      try {
        await accountingSnakeService.post({
          organizationId: orgId,
          description: `FY ${decl.financial_year} Annual Dividend Distribution (${paidCount} members)`,
          postedBy: checkerUser.id,
          lines: [
            { accountCode: '3002', type: 'debit', amount: totalCredited },
            { accountCode: '2001', type: 'credit', amount: totalCredited },
          ],
        });
      } catch (err) {
        logger.warn(`Dividend GL posting skipped: ${err.message}`);
      }
    }

    return { declarationId: decl.id, financialYear: decl.financial_year, paidCount, totalCredited, status: 'PAID' };
  }
}

export default new DividendService();

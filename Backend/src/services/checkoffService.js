import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { NotFoundError, AppError } from '../utils/errors.js';
import { formatAmount, generateTransactionRef } from '../utils/helpers.js';
import {
  getDbSchema, safeQuery, assertMakerChecker, ensureGovernanceTables, resolveOrganizationId,
} from '../utils/schemaHelper.js';
import savingsSnakeService from './savingsSnakeService.js';
import loanSnakeService from './loanSnakeService.js';
import accountingSnakeService from './accountingSnakeService.js';
import logger from '../utils/logger.js';

class CheckoffService {
  async listBatches(organizationId) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) return [];
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    return safeQuery(
      `SELECT b.*, u1.email AS uploaded_by_email, u2.email AS approved_by_email
       FROM employer_checkoff_batches b
       LEFT JOIN users u1 ON u1.id = b.uploaded_by
       LEFT JOIN users u2 ON u2.id = b.approved_by
       WHERE b.organization_id = ?
       ORDER BY b.created_at DESC LIMIT 50`,
      [orgId]
    );
  }

  async uploadBatch(organizationId, { employerName, payrollMonth, rows = [], notes = '', uploadedBy }) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) throw new AppError('Check-off batch processing requires v2 schema.', 400);
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);

    if (!employerName || !payrollMonth) throw new AppError('Employer name and payroll month are required.', 400);
    if (!Array.isArray(rows) || rows.length === 0) throw new AppError('At least one deduction row is required.', 400);

    const normalizedRows = [];
    let totalAmount = 0;

    for (const raw of rows) {
      const memberNumber = String(raw.memberNumber || '').trim();
      const savingsAmount = Math.max(0, formatAmount(raw.savingsAmount || 0));
      const loanRepaymentAmount = Math.max(0, formatAmount(raw.loanRepaymentAmount || 0));
      const loanNumber = raw.loanNumber ? String(raw.loanNumber).trim() : null;
      const rowTotal = formatAmount(savingsAmount + loanRepaymentAmount);
      if (!memberNumber || rowTotal <= 0) continue;

      const [member] = await safeQuery(
        `SELECT id, member_number, first_name, last_name, status FROM members WHERE organization_id = ? AND UPPER(member_number) = UPPER(?) LIMIT 1`,
        [orgId, memberNumber]
      );
      totalAmount = formatAmount(totalAmount + rowTotal);
      normalizedRows.push({
        memberNumber,
        memberId: member?.id || null,
        memberName: member ? `${member.first_name} ${member.last_name}`.trim() : 'Unknown Member',
        valid: Boolean(member && String(member.status).toUpperCase() === 'ACTIVE'),
        savingsAmount,
        loanRepaymentAmount,
        loanNumber,
        status: member ? 'READY' : 'MEMBER_NOT_FOUND',
      });
    }

    if (normalizedRows.length === 0) {
      throw new AppError('No valid positive deduction rows found in submission.', 400);
    }

    const batchId = crypto.randomUUID();
    const batchNumber = `CHK-${String(payrollMonth).replace(/[^0-9A-Za-z]/g, '')}-${crypto.randomInt(1000, 9999)}`;

    await sequelize.query(
      `INSERT INTO employer_checkoff_batches
       (id, organization_id, batch_number, employer_name, payroll_month, total_amount, total_rows, processed_rows, failed_rows, status, uploaded_by, notes, rows_payload, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 'UPLOADED', ?, ?, ?, NOW())`,
      {
        replacements: [
          batchId, orgId, batchNumber, employerName, payrollMonth, totalAmount,
          normalizedRows.length, uploadedBy, notes || '', JSON.stringify(normalizedRows),
        ],
      }
    );

    return {
      id: batchId,
      batchNumber,
      employerName,
      payrollMonth,
      totalAmount,
      totalRows: normalizedRows.length,
      status: 'UPLOADED',
      rows: normalizedRows,
    };
  }

  async processBatch(batchId, organizationId, checkerUser) {
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const [batch] = await safeQuery(
      `SELECT * FROM employer_checkoff_batches WHERE id = ? AND organization_id = ? LIMIT 1`,
      [batchId, orgId]
    );
    if (!batch) throw new NotFoundError('Employer check-off batch not found.');
    if (['PROCESSED', 'PARTIAL'].includes(String(batch.status).toUpperCase())) {
      throw new AppError(`Batch ${batch.batch_number} has already been processed.`, 400);
    }

    assertMakerChecker(batch.uploaded_by, checkerUser.id, 'approve and post a check-off batch you uploaded');

    const rows = typeof batch.rows_payload === 'string'
      ? JSON.parse(batch.rows_payload || '[]')
      : (batch.rows_payload || []);

    let processedRows = 0;
    let failedRows = 0;
    let totalSavingsCredited = 0;
    let totalLoansRepaid = 0;
    const updatedRows = [];

    for (const row of rows) {
      if (!row.memberId) {
        failedRows += 1;
        updatedRows.push({ ...row, status: 'FAILED', error: 'Member not found' });
        continue;
      }

      try {
        if (row.savingsAmount > 0) {
          const [savAcc] = await safeQuery(
            `SELECT id FROM savings_accounts WHERE member_id = ? AND UPPER(status) = 'ACTIVE' ORDER BY created_at ASC LIMIT 1`,
            [row.memberId]
          );
          if (!savAcc) throw new Error('No active savings account');
          await savingsSnakeService.deposit(orgId, null, {
            accountId: savAcc.id,
            amount: row.savingsAmount,
            paymentMethod: 'bank_transfer',
            externalReference: `${batch.batch_number}-${row.memberNumber}`,
            description: `Employer Check-Off (${batch.employer_name} - ${batch.payroll_month})`,
            processedBy: checkerUser.id,
            skipAccounting: true,
          });
          totalSavingsCredited = formatAmount(totalSavingsCredited + row.savingsAmount);
        }

        if (row.loanRepaymentAmount > 0) {
          const [loan] = row.loanNumber
            ? await safeQuery(
                `SELECT id FROM loans WHERE member_id = ? AND UPPER(loan_number) = UPPER(?) AND status IN ('ACTIVE','RESTRUCTURED') LIMIT 1`,
                [row.memberId, row.loanNumber]
              )
            : await safeQuery(
                `SELECT id FROM loans WHERE member_id = ? AND status IN ('ACTIVE','RESTRUCTURED') ORDER BY created_at ASC LIMIT 1`,
                [row.memberId]
              );
          if (!loan) throw new Error('No active loan found for repayment');
          await loanSnakeService.repay(loan.id, orgId, {
            amount: row.loanRepaymentAmount,
            paymentMethod: 'bank_transfer',
            externalReference: `${batch.batch_number}-LN-${row.memberNumber}`,
            processedBy: checkerUser.id,
            skipAccounting: true,
          });
          totalLoansRepaid = formatAmount(totalLoansRepaid + row.loanRepaymentAmount);
        }

        processedRows += 1;
        updatedRows.push({ ...row, status: 'POSTED' });
      } catch (err) {
        failedRows += 1;
        updatedRows.push({ ...row, status: 'FAILED', error: err.message });
      }
    }

    const finalStatus = failedRows === 0 ? 'PROCESSED' : processedRows > 0 ? 'PARTIAL' : 'FAILED';
    await sequelize.query(
      `UPDATE employer_checkoff_batches
       SET processed_rows = ?, failed_rows = ?, status = ?, approved_by = ?, rows_payload = ?, processed_at = NOW()
       WHERE id = ?`,
      {
        replacements: [processedRows, failedRows, finalStatus, checkerUser.id, JSON.stringify(updatedRows), batch.id],
      }
    );

    const glLines = [];
    const grandTotal = formatAmount(totalSavingsCredited + totalLoansRepaid);
    if (grandTotal > 0) {
      glLines.push({ accountCode: '1001', type: 'debit', amount: grandTotal });
      if (totalSavingsCredited > 0) glLines.push({ accountCode: '2001', type: 'credit', amount: totalSavingsCredited });
      if (totalLoansRepaid > 0) glLines.push({ accountCode: '1100', type: 'credit', amount: totalLoansRepaid });
      await accountingSnakeService.post({
        organizationId: orgId,
        description: `Employer Check-Off Batch ${batch.batch_number} (${batch.employer_name})`,
        postedBy: checkerUser.id,
        lines: glLines,
      }).catch((e) => logger.warn(`Check-off GL post skipped: ${e.message}`));
    }

    return {
      id: batch.id,
      batchNumber: batch.batch_number,
      processedRows,
      failedRows,
      totalSavingsCredited,
      totalLoansRepaid,
      status: finalStatus,
    };
  }
}

export default new CheckoffService();

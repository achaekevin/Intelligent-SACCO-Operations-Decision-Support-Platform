import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import {
  getDbSchema, safeQuery, safeScalar, resolveOrganizationId, ensureGovernanceTables,
} from '../utils/schemaHelper.js';
import { formatAmount, generateTransactionRef } from '../utils/helpers.js';
import accountingSnakeService from './accountingSnakeService.js';
import notificationService from './notificationService.js';
import smsService from './smsService.js';
import { ForbiddenError } from '../utils/errors.js';
import logger from '../utils/logger.js';

export class ProcessAutomationEngine {
  static automationJobs = [
    {
      id: 'job_monthly_interest',
      name: 'Monthly Savings Interest Posting',
      frequency: 'MONTHLY_END',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Calculates and posts monthly interest for active positive-balance savings accounts.',
    },
    {
      id: 'job_late_penalties',
      name: 'Automated Loan Default Penalty Application',
      frequency: 'DAILY_01AM',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Assesses overdue installment penalties past statutory grace window.',
    },
    {
      id: 'job_due_reminders',
      name: 'SMS & Email Due Date Reminders Dispatcher',
      frequency: 'DAILY_08AM',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Dispatches notifications for scheduled installments due within 7 days.',
    },
    {
      id: 'job_dormant_archival',
      name: 'Inactive Account Dormancy Auto-Archival',
      frequency: 'MONTHLY_1ST',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Identifies members with zero activity for >365 days and flags dormant accounts.',
    },
    {
      id: 'job_completed_loan_close',
      name: 'Completed Loan Auto-Closure Processor',
      frequency: 'HOURLY',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Closes settled zero-balance loans and releases pledged guarantors.',
    },
    {
      id: 'job_dividend_report',
      name: 'Annual Dividend Calculation & Payout Report Engine',
      frequency: 'YEARLY_DEC',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Evaluates pro-rata dividend eligibility across active share capital accounts.',
    },
  ];

  static executionLogs = [];

  static getJobs() {
    return this.automationJobs;
  }

  static async _recordJobRun(orgId, job, runDateKey, recordsAffected, summary, triggeredBy = null, status = 'SUCCESS') {
    const id = crypto.randomUUID();
    await sequelize.query(
      `INSERT INTO automation_job_runs
       (id, organization_id, job_id, job_name, run_date_key, records_affected, summary, status, triggered_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      { replacements: [id, orgId, job.id, job.name, runDateKey, recordsAffected, summary, status, triggeredBy] }
    ).catch(() => {});

    const log = {
      id,
      jobId: job.id,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
      status,
      details: `${job.name}: ${summary}`,
    };
    this.executionLogs.unshift(log);
    return log;
  }

  static async runJob(jobId, organizationId = null, triggeredBy = null) {
    const job = this.automationJobs.find((j) => j.id === jobId);
    if (!job) throw new Error('Job not found');

    const schema = await getDbSchema();
    const orgId = await resolveOrganizationId(organizationId);
    const nowStamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const monthKey = new Date().toISOString().slice(0, 7);
    const dayKey = new Date().toISOString().slice(0, 10);
    job.lastRun = nowStamp;

    if (!schema.isSnakeCase || !orgId) {
      const log = {
        id: `exec_${Date.now()}`,
        jobId,
        timestamp: nowStamp,
        status: 'SUCCESS',
        details: `${job.name}: Offline / no active snake_case database detected.`,
      };
      this.executionLogs.unshift(log);
      return { job, log };
    }

    await ensureGovernanceTables();
    let countNote = '0 matching records processed.';
    let recordsAffected = 0;

    if (jobId === 'job_monthly_interest') {
      const accounts = await safeQuery(
        `SELECT sa.id, sa.account_number, sa.balance, m.branch_id, COALESCE(sp.interest_rate, 5.0) AS interest_rate
         FROM savings_accounts sa
         JOIN members m ON m.id = sa.member_id
         LEFT JOIN savings_products sp ON sp.id = sa.product_id
         WHERE m.organization_id = ? AND UPPER(sa.status) = 'ACTIVE' AND sa.balance > 0`,
        [orgId]
      );

      let totalInterestPosted = 0;
      const t = await sequelize.transaction();
      try {
        for (const acc of accounts) {
          const already = await safeScalar(
            `SELECT COUNT(*) AS val FROM savings_interest WHERE savings_account_id = ? AND DATE_FORMAT(calculation_date, '%Y-%m') = ? AND is_posted = 1`,
            [acc.id, monthKey]
          );
          if (Number(already) > 0) continue;

          const rate = parseFloat(acc.interest_rate || 0);
          const principal = formatAmount(acc.balance);
          const interest = formatAmount(principal * (rate / 100 / 12));
          if (interest <= 0) continue;

          const ref = generateTransactionRef();
          await sequelize.query(
            `UPDATE savings_accounts SET balance = balance + ?, updated_at = NOW() WHERE id = ?`,
            { replacements: [interest, acc.id], transaction: t }
          );
          await sequelize.query(
            `INSERT INTO savings_interest (id, savings_account_id, calculation_date, principal_amount, interest_rate, interest_earned, is_posted, posted_at, created_at)
             VALUES (UUID(), ?, CURDATE(), ?, ?, ?, 1, NOW(), NOW())`,
            { replacements: [acc.id, principal, rate, interest], transaction: t }
          );
          await sequelize.query(
            `INSERT INTO deposits (id, savings_account_id, transaction_reference, amount, payment_method, status, narrative, created_at)
             VALUES (UUID(), ?, ?, ?, 'BANK_TRANSFER', 'COMPLETED', ?, NOW())`,
            { replacements: [acc.id, ref, interest, `Monthly savings interest (${monthKey} @ ${rate}% p.a.)`], transaction: t }
          );
          await sequelize.query(
            `INSERT INTO transactions (id, organization_id, branch_id, transaction_number, module, amount, type, status, narrative, created_at)
             VALUES (UUID(), ?, ?, ?, 'SAVINGS', ?, 'CREDIT', 'POSTED', ?, NOW())`,
            { replacements: [orgId, acc.branch_id || null, ref, interest, `Monthly Interest Credit (${acc.account_number})`], transaction: t }
          );

          totalInterestPosted = formatAmount(totalInterestPosted + interest);
          recordsAffected += 1;
        }

        if (totalInterestPosted > 0) {
          try {
            await accountingSnakeService.post({
              organizationId: orgId,
              description: `Monthly Savings Interest Posting (${monthKey})`,
              postedBy: triggeredBy,
              transaction: t,
              lines: [
                { accountCode: '5002', type: 'debit', amount: totalInterestPosted },
                { accountCode: '2001', type: 'credit', amount: totalInterestPosted },
              ],
            });
          } catch (glErr) {
            if (glErr instanceof ForbiddenError) throw glErr;
            logger.warn(`Monthly interest GL post skipped: ${glErr.message}`);
          }
        }

        await t.commit();
      } catch (err) {
        await t.rollback();
        throw err;
      }

      countNote = `Posted KES ${totalInterestPosted.toLocaleString()} interest across ${recordsAffected} account(s) for ${monthKey}.`;
    } else if (jobId === 'job_late_penalties') {
      const graceSetting = await safeQuery(
        `SELECT setting_value FROM organization_settings WHERE organization_id = ? AND setting_key = 'late_penalty_grace_days' LIMIT 1`,
        [orgId]
      );
      const graceDays = parseInt(graceSetting[0]?.setting_value || '5', 10);

      const overdueSchedules = await safeQuery(
        `SELECT ls.id AS schedule_id, ls.loan_id, ls.installment_number, ls.total_due, ls.paid_amount,
                l.loan_number, l.balance_amount, COALESCE(lp.penalty_rate, 2.0) AS penalty_rate
         FROM loan_schedules ls
         JOIN loans l ON l.id = ls.loan_id
         JOIN members m ON m.id = l.member_id
         LEFT JOIN loan_products lp ON lp.id = l.product_id
         WHERE m.organization_id = ?
           AND l.status IN ('ACTIVE','RESTRUCTURED')
           AND ls.status IN ('PENDING','PARTIAL','OVERDUE')
           AND ls.due_date < DATE_SUB(CURDATE(), INTERVAL ? DAY)`,
        [orgId, graceDays]
      );

      let totalPenalty = 0;
      const t = await sequelize.transaction();
      try {
        const penalizedLoans = new Set();
        for (const row of overdueSchedules) {
          await sequelize.query(`UPDATE loan_schedules SET status = 'OVERDUE' WHERE id = ? AND status != 'PAID'`, {
            replacements: [row.schedule_id],
            transaction: t,
          });
          if (penalizedLoans.has(row.loan_id)) continue;

          const alreadyPenalized = await safeScalar(
            `SELECT COUNT(*) AS val FROM loan_penalties WHERE loan_id = ? AND DATE_FORMAT(assessed_at, '%Y-%m') = ?`,
            [row.loan_id, monthKey]
          );
          if (Number(alreadyPenalized) > 0) continue;

          const overdueAmt = Math.max(0, formatAmount(parseFloat(row.total_due) - parseFloat(row.paid_amount || 0)));
          const rate = parseFloat(row.penalty_rate || 2);
          const penalty = formatAmount(overdueAmt * (rate / 100));
          if (penalty <= 0) continue;

          await sequelize.query(
            `INSERT INTO loan_penalties (id, loan_id, penalty_amount, reason, status, assessed_at)
             VALUES (UUID(), ?, ?, ?, 'PENDING', NOW())`,
            { replacements: [row.loan_id, penalty, `Late payment penalty (${monthKey}) - Installment #${row.installment_number}`], transaction: t }
          );
          await sequelize.query(
            `UPDATE loans SET balance_amount = balance_amount + ?, updated_at = NOW() WHERE id = ?`,
            { replacements: [penalty, row.loan_id], transaction: t }
          );
          penalizedLoans.add(row.loan_id);
          totalPenalty = formatAmount(totalPenalty + penalty);
          recordsAffected += 1;
        }
        await t.commit();
      } catch (err) {
        await t.rollback();
        throw err;
      }
      countNote = `Assessed KES ${totalPenalty.toLocaleString()} overdue penalties across ${recordsAffected} loan(s).`;
    } else if (jobId === 'job_due_reminders') {
      const dueRows = await safeQuery(
        `SELECT ls.id, ls.due_date, ls.total_due, ls.paid_amount, ls.status AS schedule_status, l.loan_number,
                m.id AS member_id, m.user_id, m.first_name, u.email,
                COALESCE(mc.contact_value, u.phone) AS phone
         FROM loan_schedules ls
         JOIN loans l ON l.id = ls.loan_id
         JOIN members m ON m.id = l.member_id
         LEFT JOIN users u ON u.id = m.user_id
         LEFT JOIN member_contacts mc ON mc.member_id = m.id AND mc.contact_type = 'PRIMARY_PHONE'
         WHERE m.organization_id = ?
           AND l.status IN ('ACTIVE','RESTRUCTURED','DEFAULTED')
           AND ls.status IN ('PENDING','PARTIAL','OVERDUE')
           AND ls.due_date <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)`,
        [orgId]
      );

      for (const row of dueRows) {
        const dueAmt = Math.max(0, formatAmount(parseFloat(row.total_due) - parseFloat(row.paid_amount || 0)));
        const dueDateStr = String(row.due_date).slice(0, 10);
        const isOverdue = String(row.schedule_status).toUpperCase() === 'OVERDUE' || dueDateStr < new Date().toISOString().slice(0, 10);
        const title = isOverdue
          ? `Overdue Repayment Alert: ${row.loan_number}`
          : `Installment Due: ${row.loan_number}`;
        const msg = isOverdue
          ? `Overdue notice: Loan ${row.loan_number} balance KES ${dueAmt.toLocaleString()} was due on ${dueDateStr}. Please settle promptly.`
          : `Reminder: Loan ${row.loan_number} installment of KES ${dueAmt.toLocaleString()} is due on ${dueDateStr}.`;

        const res = await notificationService.create({
          organizationId: orgId,
          userId: row.user_id,
          memberId: row.member_id,
          type: isOverdue ? 'ALERT' : 'WARNING',
          title,
          message: msg,
          channels: ['in_app', 'email', 'sms'],
          deduplicateDaily: true,
          recipientEmail: row.email || null,
          recipientPhone: row.phone || null,
        }).catch(() => ({ skippedDuplicate: false }));
        if (!res?.skippedDuplicate) recordsAffected += 1;
      }
      countNote = `Dispatched ${recordsAffected} repayment reminder(s) for upcoming & overdue installments.`;
    } else if (jobId === 'job_dormant_archival') {
      const inactiveMembers = await safeQuery(
        `SELECT m.id, m.status
         FROM members m
         WHERE m.organization_id = ? AND UPPER(m.status) = 'ACTIVE'
           AND NOT EXISTS (
             SELECT 1 FROM deposits d
             JOIN savings_accounts sa ON sa.id = d.savings_account_id
             WHERE sa.member_id = m.id AND d.created_at >= DATE_SUB(NOW(), INTERVAL 365 DAY)
           )
           AND NOT EXISTS (
             SELECT 1 FROM loan_repayments lr
             JOIN loans l ON l.id = lr.loan_id
             WHERE l.member_id = m.id AND lr.payment_date >= DATE_SUB(NOW(), INTERVAL 365 DAY)
           )
           AND m.created_at < DATE_SUB(NOW(), INTERVAL 365 DAY)`,
        [orgId]
      );

      for (const m of inactiveMembers) {
        await sequelize.query(`UPDATE members SET status = 'DORMANT', updated_at = NOW() WHERE id = ?`, {
          replacements: [m.id],
        });
        await sequelize.query(
          `INSERT INTO member_status_history (id, member_id, previous_status, new_status, reason, changed_by, created_at)
           VALUES (UUID(), ?, ?, 'DORMANT', 'No account activity for over 365 days', ?, NOW())`,
          { replacements: [m.id, m.status, triggeredBy] }
        ).catch(() => {});
        recordsAffected += 1;
      }
      countNote = `Archived ${recordsAffected} inactive member account(s) to DORMANT.`;
    } else if (jobId === 'job_completed_loan_close') {
      const settledLoans = await safeQuery(
        `SELECT l.id, l.loan_number
         FROM loans l
         JOIN members m ON m.id = l.member_id
         WHERE m.organization_id = ? AND UPPER(l.status) IN ('ACTIVE','RESTRUCTURED') AND l.balance_amount <= 0`,
        [orgId]
      );

      for (const ln of settledLoans) {
        await sequelize.query(`UPDATE loans SET status = 'PAID_OFF', updated_at = NOW() WHERE id = ?`, {
          replacements: [ln.id],
        });
        await sequelize.query(
          `UPDATE loan_guarantors SET status = 'RELEASED' WHERE loan_id = ? AND status IN ('PENDING','ACCEPTED')`,
          { replacements: [ln.id] }
        );
        recordsAffected += 1;
      }
      countNote = `Closed ${recordsAffected} zero-balance loan(s) and released guarantor pledges.`;
    } else if (jobId === 'job_dividend_report') {
      const shareRows = await safeQuery(
        `SELECT sh.id, sh.total_amount FROM share_accounts sh JOIN members m ON m.id = sh.member_id
         WHERE m.organization_id = ? AND UPPER(sh.status) = 'ACTIVE' AND sh.total_amount > 0`,
        [orgId]
      );
      recordsAffected = shareRows.length;
      const totalSharePool = shareRows.reduce((s, r) => s + parseFloat(r.total_amount || 0), 0);
      countNote = `Evaluated ${recordsAffected} share capital account(s) totaling KES ${totalSharePool.toLocaleString()} for annual dividends.`;
    }

    const runKey = jobId === 'job_monthly_interest' ? monthKey : dayKey;
    const log = await this._recordJobRun(orgId, job, runKey, recordsAffected, countNote, triggeredBy, 'SUCCESS');
    return { job, log };
  }

  static async getLogs(organizationId = null) {
    const schema = await getDbSchema();
    const orgId = organizationId ? await resolveOrganizationId(organizationId) : null;
    if (schema.isSnakeCase && orgId && schema.tables.has('automation_job_runs')) {
      const dbLogs = await safeQuery(
        `SELECT id, job_id AS jobId, job_name, summary, status, created_at AS timestamp
         FROM automation_job_runs
         WHERE organization_id = ?
         ORDER BY created_at DESC LIMIT 50`,
        [orgId]
      );
      return dbLogs.map((l) => ({
        id: l.id,
        jobId: l.jobId,
        timestamp: l.timestamp,
        status: l.status,
        details: `${l.job_name}: ${l.summary}`,
      }));
    }
    return this.executionLogs;
  }
}

export default ProcessAutomationEngine;

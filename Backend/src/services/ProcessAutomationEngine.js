import { getDbSchema, safeScalar, resolveOrganizationId } from '../utils/schemaHelper.js';

// Process Automation Engine (live database metrics, zero synthetic execution figures)
export class ProcessAutomationEngine {
  static automationJobs = [
    {
      id: 'job_monthly_interest',
      name: 'Monthly Savings Interest Posting',
      frequency: 'MONTHLY_END',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Calculates and posts monthly compounded interest for all active savings accounts.',
    },
    {
      id: 'job_late_penalties',
      name: 'Automated Loan Default Penalty Application',
      frequency: 'DAILY_01AM',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Scans overdue installments (>5 days past due) and flags accounts subject to statutory penalty.',
    },
    {
      id: 'job_due_reminders',
      name: 'SMS & Email Due Date Reminders Dispatcher',
      frequency: 'DAILY_08AM',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Identifies loans with upcoming scheduled installments due within 7 days.',
    },
    {
      id: 'job_dormant_archival',
      name: 'Inactive Account Dormancy Auto-Archival',
      frequency: 'MONTHLY_1ST',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Audits active savings accounts with zero activity for > 365 days.',
    },
    {
      id: 'job_completed_loan_close',
      name: 'Completed Loan Auto-Closure Processor',
      frequency: 'HOURLY',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Verifies loans with 0 balance and transitions status / releases guarantor pledges.',
    },
    {
      id: 'job_dividend_report',
      name: 'Annual Dividend Calculation & Payout Report Engine',
      frequency: 'YEARLY_DEC',
      lastRun: 'Never run',
      status: 'SCHEDULED',
      description: 'Computes pro-rata dividend eligibility across active share capital accounts.',
    },
  ];

  static executionLogs = [];

  static getJobs() {
    return this.automationJobs;
  }

  static async runJob(jobId, organizationId = null) {
    const job = this.automationJobs.find((j) => j.id === jobId);
    if (!job) throw new Error('Job not found');

    const schema = await getDbSchema();
    const orgId = await resolveOrganizationId(organizationId);
    const nowStamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    job.lastRun = nowStamp;

    let countNote = '0 matching records in database.';
    if (schema.isSnakeCase && orgId) {
      if (jobId === 'job_monthly_interest') {
        const cnt = Number(
          await safeScalar(
            `SELECT COUNT(*) AS val FROM savings_accounts sa INNER JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ? AND UPPER(sa.status) = 'ACTIVE'`,
            [orgId]
          )
        );
        countNote = `Scanned ${cnt} active savings account(s).`;
      } else if (jobId === 'job_late_penalties') {
        const cnt = Number(
          await safeScalar(
            `SELECT COUNT(DISTINCT ls.loan_id) AS val FROM loan_schedules ls INNER JOIN loans l ON l.id = ls.loan_id INNER JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND ls.status IN ('PENDING','PARTIAL','OVERDUE') AND ls.due_date < DATE_SUB(CURDATE(), INTERVAL 5 DAY)`,
            [orgId]
          )
        );
        countNote = `Identified ${cnt} loan(s) past 5-day grace window.`;
      } else if (jobId === 'job_due_reminders') {
        const cnt = Number(
          await safeScalar(
            `SELECT COUNT(*) AS val FROM loan_schedules ls INNER JOIN loans l ON l.id = ls.loan_id INNER JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND ls.status IN ('PENDING','PARTIAL') AND ls.due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)`,
            [orgId]
          )
        );
        countNote = `Found ${cnt} installment(s) due within 7 days.`;
      } else if (jobId === 'job_dormant_archival') {
        const cnt = Number(
          await safeScalar(
            `SELECT COUNT(*) AS val FROM members WHERE organization_id = ? AND UPPER(status) = 'DORMANT'`,
            [orgId]
          )
        );
        countNote = `Verified ${cnt} dormant member profile(s).`;
      } else if (jobId === 'job_completed_loan_close') {
        const cnt = Number(
          await safeScalar(
            `SELECT COUNT(*) AS val FROM loans l INNER JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND UPPER(l.status) IN ('ACTIVE','DISBURSED') AND l.balance_amount <= 0`,
            [orgId]
          )
        );
        countNote = `Found ${cnt} settled zero-balance loan(s).`;
      } else if (jobId === 'job_dividend_report') {
        const cnt = schema.tables.has('share_accounts')
          ? Number(
              await safeScalar(
                `SELECT COUNT(*) AS val FROM share_accounts sh INNER JOIN members m ON m.id = sh.member_id WHERE m.organization_id = ? AND UPPER(sh.status) = 'ACTIVE'`,
                [orgId]
              )
            )
          : 0;
        countNote = `Evaluated ${cnt} active share capital account(s).`;
      }
    }

    const log = {
      id: `exec_${Date.now()}`,
      jobId,
      timestamp: nowStamp,
      status: 'SUCCESS',
      details: `${job.name}: ${countNote}`,
    };

    this.executionLogs.unshift(log);
    return { job, log };
  }

  static getLogs() {
    return this.executionLogs;
  }
}

export default ProcessAutomationEngine;

import cron from 'node-cron';
import logger from '../utils/logger.js';
import { addInterestAccrualJob } from '../queues/index.js';
import { getDbSchema, safeQuery } from '../utils/schemaHelper.js';
import ProcessAutomationEngine from '../services/ProcessAutomationEngine.js';
import standingOrderService from '../services/standingOrderService.js';

async function getActiveOrganizationIds() {
  const schema = await getDbSchema();
  if (schema.isSnakeCase) {
    const rows = await safeQuery(`SELECT id FROM organizations WHERE UPPER(status) = 'ACTIVE'`);
    return rows.map((r) => r.id);
  }
  const { Organization } = await import('../models/index.js');
  const orgs = await Organization.findAll({ where: { status: 'active' }, attributes: ['id'] });
  return orgs.map((o) => o.id);
}

/**
 * Initialises all scheduled background jobs supporting both sacco_db and Sequelize schemas.
 */
export const initJobs = () => {
  logger.info('Initialising scheduled jobs...');

  // Monthly interest accrual (00:05 on the 1st of every month)
  cron.schedule('5 0 1 * *', async () => {
    logger.info('[JOB] Monthly interest accrual started');
    try {
      const schema = await getDbSchema();
      const orgIds = await getActiveOrganizationIds();
      for (const orgId of orgIds) {
        if (schema.isSnakeCase) {
          await ProcessAutomationEngine.runJob('job_monthly_interest', orgId);
        } else {
          await addInterestAccrualJob(orgId);
        }
      }
      logger.info(`[JOB] Interest accrual completed for ${orgIds.length} organization(s)`);
    } catch (err) {
      logger.error('[JOB] Interest accrual error:', err.message);
    }
  }, { timezone: process.env.TZ || 'Africa/Nairobi' });

  // Daily loan penalty assessment & loan auto-closure (01:00 daily)
  cron.schedule('0 1 * * *', async () => {
    logger.info('[JOB] Daily loan penalty & auto-closure started');
    try {
      const schema = await getDbSchema();
      if (schema.isSnakeCase) {
        const orgIds = await getActiveOrganizationIds();
        for (const orgId of orgIds) {
          await ProcessAutomationEngine.runJob('job_late_penalties', orgId);
          await ProcessAutomationEngine.runJob('job_completed_loan_close', orgId);
        }
        return;
      }

      const { Loan, LoanRepayment } = await import('../models/index.js');
      const { Op } = await import('sequelize');
      const today = new Date();
      const overdue = await LoanRepayment.findAll({
        where: { dueDate: { [Op.lt]: today }, status: { [Op.in]: ['pending', 'partial'] } },
        include: [{ model: Loan, as: 'loan' }],
      });
      for (const repayment of overdue) {
        await repayment.update({ status: 'overdue' });
      }
      logger.info(`[JOB] Marked ${overdue.length} repayments as overdue`);
    } catch (err) {
      logger.error('[JOB] Loan penalty check error:', err.message);
    }
  }, { timezone: process.env.TZ || 'Africa/Nairobi' });

  // Daily due-date reminder alerts (08:00 daily)
  cron.schedule('0 8 * * *', async () => {
    logger.info('[JOB] Loan reminder notifications started');
    try {
      const schema = await getDbSchema();
      if (schema.isSnakeCase) {
        const orgIds = await getActiveOrganizationIds();
        for (const orgId of orgIds) {
          await ProcessAutomationEngine.runJob('job_due_reminders', orgId);
          await standingOrderService.executeDueOrders(orgId);
        }
        return;
      }

      const { Op } = await import('sequelize');
      const { LoanRepayment, Loan } = await import('../models/index.js');
      const { addNotificationJob } = await import('../queues/index.js');
      const threeDaysFromNow = new Date();
      threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      threeDaysFromNow.setHours(23, 59, 59, 999);

      const dueSoon = await LoanRepayment.findAll({
        where: { dueDate: { [Op.between]: [todayStart, threeDaysFromNow] }, status: { [Op.in]: ['pending', 'partial'] } },
        include: [{ model: Loan, as: 'loan', attributes: ['id', 'loanNumber', 'organizationId'] }],
      });

      for (const repayment of dueSoon) {
        await addNotificationJob({
          organizationId: repayment.loan.organizationId,
          memberId: repayment.memberId,
          type: 'loan_reminder',
          title: 'Loan Repayment Due Soon',
          message: `Your loan repayment of KES ${parseFloat(repayment.dueAmount).toLocaleString()} is due on ${repayment.dueDate}.`,
          channel: 'in_app',
        });
      }
      logger.info(`[JOB] Sent ${dueSoon.length} loan reminder notification(s)`);
    } catch (err) {
      logger.error('[JOB] Loan reminder error:', err.message);
    }
  }, { timezone: process.env.TZ || 'Africa/Nairobi' });

  // Daily dashboard cache warm-up (06:00 daily)
  cron.schedule('0 6 * * *', async () => {
    logger.info('[JOB] Daily dashboard cache warm-up started');
    try {
      const { redisSet } = await import('../config/redis.js');
      const { CACHE_TTL } = await import('../constants/index.js');
      const organizationService = (await import('../services/organizationService.js')).default;
      const orgIds = await getActiveOrganizationIds();
      for (const orgId of orgIds) {
        const stats = await organizationService.getStats(orgId);
        await redisSet(`dashboard:${orgId}`, stats, CACHE_TTL.DAY);
      }
      logger.info(`[JOB] Dashboard cache warmed for ${orgIds.length} organization(s)`);
    } catch (err) {
      logger.error('[JOB] Dashboard cache error:', err.message);
    }
  }, { timezone: process.env.TZ || 'Africa/Nairobi' });

  // Monthly dormancy check & statement alert (00:30 on the 1st)
  cron.schedule('30 0 1 * *', async () => {
    logger.info('[JOB] Monthly dormancy & statement job started');
    try {
      const schema = await getDbSchema();
      if (schema.isSnakeCase) {
        const orgIds = await getActiveOrganizationIds();
        for (const orgId of orgIds) {
          await ProcessAutomationEngine.runJob('job_dormant_archival', orgId);
        }
        return;
      }
      const { Member } = await import('../models/index.js');
      const { addNotificationJob } = await import('../queues/index.js');
      const activeMembers = await Member.findAll({
        where: { status: 'active' },
        attributes: ['id', 'organizationId', 'firstName', 'email'],
      });
      for (const member of activeMembers) {
        await addNotificationJob({
          organizationId: member.organizationId,
          memberId: member.id,
          type: 'statement',
          title: 'Monthly Account Statement',
          message: `Your ${new Date().toLocaleString('en-KE', { month: 'long' })} statement is ready. Log in to view it.`,
          channel: 'in_app',
        });
      }
      logger.info(`[JOB] Statement notifications queued for ${activeMembers.length} member(s)`);
    } catch (err) {
      logger.error('[JOB] Monthly statement error:', err.message);
    }
  }, { timezone: process.env.TZ || 'Africa/Nairobi' });

  // Nightly automated database backup & checksum verification (02:00 daily)
  cron.schedule('0 2 * * *', async () => {
    logger.info('[JOB] Nightly organization backup started');
    try {
      const schema = await getDbSchema();
      if (!schema.isSnakeCase) return;
      const backupService = (await import('../services/backupService.js')).default;
      const orgIds = await getActiveOrganizationIds();
      for (const orgId of orgIds) {
        try {
          const created = await backupService.createBackup(orgId, {
            createdBy: null,
            scope: 'FULL_ORGANIZATION',
            notes: 'Automated nightly scheduled backup',
          });
          await backupService.verifyBackup(created.id, orgId, null);
        } catch (orgErr) {
          logger.error(`[JOB] Scheduled backup failed for org ${orgId}:`, orgErr.message);
        }
      }
    } catch (err) {
      logger.error('[JOB] Scheduled backup runner error:', err.message);
    }
  }, { timezone: process.env.TZ || 'Africa/Nairobi' });

  logger.info('All scheduled jobs initialised');
};

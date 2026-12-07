import { Router } from 'express';
import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { authenticate, authorize, tenantIsolation } from '../middlewares/auth.js';
import { auditLog } from '../middlewares/auditLog.js';
import validate from '../middlewares/validate.js';
import { sanitizeTextFields } from '../utils/security.js';
import {
  approvalDecisionSchema,
  createTicketSchema,
  updateTicketSchema,
  createAnnouncementSchema,
} from '../validators/operationsValidator.js';
import { successResponse, createdResponse } from '../utils/response.js';
import { ROLES } from '../constants/index.js';
import {
  getDbSchema, safeQuery, safeScalar, ensureGovernanceTables, resolveMemberIdForUser,
} from '../utils/schemaHelper.js';
import approvalService from '../services/approvalService.js';
import { AppError, ForbiddenError, NotFoundError } from '../utils/errors.js';

const router = Router();
router.use(authenticate, tenantIsolation);

const managersAndAdmin = [ROLES.MANAGER, ROLES.SACCO_ADMIN];

// ─── Central Approvals Desk (Manager + Admin Maker-Checker) ──────────────────
router.get('/approvals', authorize(...managersAndAdmin), async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const list = await approvalService.listRequests(req.user.organizationId, {
      decision: req.query.decision || null,
      requestType: req.query.requestType || null,
    });
    return successResponse(res, { data: list });
  } catch (err) { next(err); }
});

router.post('/approvals/:id/decide', authorize(...managersAndAdmin), validate(approvalDecisionSchema), sanitizeTextFields(['decisionNotes']), auditLog('approve', 'approval_request'), async (req, res, next) => {
  try {
    const { decision, decisionNotes } = req.body;
    if (!['APPROVED', 'REJECTED', 'RETURNED'].includes(String(decision || '').toUpperCase())) {
      throw new AppError('Decision must be APPROVED, REJECTED, or RETURNED.', 400);
    }
    const updated = await approvalService.decideRequest({
      id: req.params.id,
      organizationId: req.user.organizationId,
      checker: req.user,
      decision: String(decision).toUpperCase(),
      decisionNotes,
    });
    return successResponse(res, {
      message: `Approval request ${String(decision).toLowerCase()}.`,
      data: updated,
    });
  } catch (err) { next(err); }
});

// ─── Manager Operational Oversight & Reports ──────────────────────────────────
router.get('/manager-overview', authorize(...managersAndAdmin), async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const orgId = req.user.organizationId;
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) {
      return successResponse(res, { data: { branchPerformance: [], dailySummary: {}, staffActivity: [], operationalRisks: {} } });
    }

    const branchPerformance = await safeQuery(
      `SELECT b.id, b.name, b.code, b.location, b.manager_name, b.status,
              (SELECT COUNT(*) FROM members m WHERE m.branch_id = b.id) AS totalMembers,
              (SELECT COALESCE(SUM(sa.balance), 0) FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE m.branch_id = b.id AND sa.status = 'ACTIVE') AS totalSavings,
              (SELECT COALESCE(SUM(l.balance_amount), 0) FROM loans l JOIN members m ON m.id = l.member_id WHERE m.branch_id = b.id AND l.status IN ('ACTIVE','DEFAULTED','RESTRUCTURED')) AS outstandingLoans,
              (SELECT COUNT(*) FROM loans l JOIN members m ON m.id = l.member_id WHERE m.branch_id = b.id AND l.status = 'DEFAULTED') AS defaultedLoans
       FROM branches b WHERE b.organization_id = ? ORDER BY b.name ASC`,
      [orgId]
    );

    const [todayDeposits, todayWithdrawals, todayDisbursements, todayRepayments, todayNewMembers] = await Promise.all([
      safeScalar(`SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE organization_id = ? AND module = 'SAVINGS' AND type = 'CREDIT' AND DATE(created_at) = CURDATE() AND status = 'POSTED'`, [orgId]),
      safeScalar(`SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE organization_id = ? AND module = 'SAVINGS' AND type = 'DEBIT' AND DATE(created_at) = CURDATE() AND status = 'POSTED'`, [orgId]),
      safeScalar(`SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE organization_id = ? AND module = 'LOANS' AND type = 'DEBIT' AND DATE(created_at) = CURDATE() AND status = 'POSTED'`, [orgId]),
      safeScalar(`SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE organization_id = ? AND module = 'LOANS' AND type = 'CREDIT' AND DATE(created_at) = CURDATE() AND status = 'POSTED'`, [orgId]),
      safeScalar(`SELECT COUNT(*) AS total FROM members WHERE organization_id = ? AND DATE(created_at) = CURDATE()`, [orgId]),
    ]);

    const staffActivity = await safeQuery(
      `SELECT u.id, u.first_name, u.last_name, u.email, u.role, u.last_login_at,
              (SELECT COUNT(*) FROM audit_logs al WHERE al.user_id = u.id AND al.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)) AS actionsLast7Days
       FROM users u
       WHERE u.organization_id = ? AND u.user_type IN ('STAFF','ADMIN')
       ORDER BY actionsLast7Days DESC`,
      [orgId]
    );

    const [pendingApprovalsCount, openTicketsCount, highValuePending, overdueSchedules] = await Promise.all([
      safeScalar(`SELECT COUNT(*) AS total FROM approval_requests WHERE organization_id = ? AND decision = 'PENDING'`, [orgId]),
      safeScalar(`SELECT COUNT(*) AS total FROM support_tickets WHERE organization_id = ? AND status IN ('OPEN','IN_REVIEW','ESCALATED')`, [orgId]),
      safeScalar(`SELECT COUNT(*) AS total FROM approval_requests WHERE organization_id = ? AND decision = 'PENDING' AND request_type IN ('HIGH_VALUE_WITHDRAWAL','TRANSACTION_REVERSAL')`, [orgId]),
      safeScalar(`SELECT COUNT(DISTINCT ls.loan_id) AS total FROM loan_schedules ls JOIN loans l ON l.id = ls.loan_id JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND ls.status IN ('PENDING','PARTIAL','OVERDUE') AND ls.due_date < CURDATE()`, [orgId]),
    ]);

    return successResponse(res, {
      data: {
        branchPerformance: branchPerformance.map((b) => ({
          ...b,
          totalMembers: Number(b.totalMembers || 0),
          totalSavings: parseFloat(b.totalSavings || 0),
          outstandingLoans: parseFloat(b.outstandingLoans || 0),
          defaultedLoans: Number(b.defaultedLoans || 0),
        })),
        dailySummary: {
          date: new Date().toISOString().split('T')[0],
          depositsToday: todayDeposits,
          withdrawalsToday: todayWithdrawals,
          disbursementsToday: todayDisbursements,
          repaymentsToday: todayRepayments,
          newMembersToday: todayNewMembers,
        },
        staffActivity,
        operationalRisks: {
          pendingApprovalsCount,
          openTicketsCount,
          highValueQueueCount: highValuePending,
          loansWithOverdueInstallments: overdueSchedules,
        },
      },
    });
  } catch (err) { next(err); }
});

// ─── Member Complaints, Escalations & Support Tickets ─────────────────────────
router.get('/tickets', async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const orgId = req.user.organizationId;
    if (req.user.role === 'member') {
      const ownMemberId = await resolveMemberIdForUser({
        organizationId: orgId,
        userId: req.user.id,
        email: req.user.email,
        memberId: req.user.memberId,
      });
      const rows = await safeQuery(
        `SELECT * FROM support_tickets
         WHERE organization_id = ? AND (user_id = ? ${ownMemberId ? 'OR member_id = ?' : ''})
         ORDER BY created_at DESC`,
        ownMemberId ? [orgId, req.user.id, ownMemberId] : [orgId, req.user.id]
      );
      return successResponse(res, { data: rows });
    }

    const params = [orgId];
    let filter = '';
    if (req.query.status) {
      filter += ' AND st.status = ?';
      params.push(String(req.query.status).toUpperCase());
    }
    if (req.query.priority) {
      filter += ' AND st.priority = ?';
      params.push(String(req.query.priority).toUpperCase());
    }
    const rows = await safeQuery(
      `SELECT st.*, m.member_number, m.first_name, m.last_name
       FROM support_tickets st
       LEFT JOIN members m ON m.id = st.member_id
       WHERE st.organization_id = ? ${filter}
       ORDER BY FIELD(st.status, 'ESCALATED','OPEN','IN_REVIEW','RESOLVED','CLOSED'), st.created_at DESC`,
      params
    );
    return successResponse(res, { data: rows });
  } catch (err) { next(err); }
});

router.post('/tickets', validate(createTicketSchema), sanitizeTextFields(['subject', 'description']), auditLog('create', 'support_ticket'), async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const { category = 'GENERAL', subject, description, priority = 'MEDIUM' } = req.body;
    if (!subject || !description) throw new AppError('Subject and description are required.', 400);

    const orgId = req.user.organizationId;
    const memberId = await resolveMemberIdForUser({
      organizationId: orgId,
      userId: req.user.id,
      email: req.user.email,
      memberId: req.user.memberId,
    });
    const count = await safeScalar(`SELECT COUNT(*) AS total FROM support_tickets WHERE organization_id = ?`, [orgId]);
    const ticketNo = `TKT-${new Date().getFullYear()}${String(count + 1).padStart(4, '0')}`;
    const id = crypto.randomUUID();

    await sequelize.query(
      `INSERT INTO support_tickets (id, organization_id, branch_id, member_id, user_id, ticket_number, category, subject, description, priority, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', NOW(), NOW())`,
      {
        replacements: [
          id, orgId, req.user.branchId || null, memberId || null, req.user.id,
          ticketNo, String(category).toUpperCase(), subject, description, String(priority).toUpperCase(),
        ],
      }
    );

    return createdResponse(res, {
      message: `Support ticket ${ticketNo} created.`,
      data: { id, ticket_number: ticketNo, status: 'OPEN', subject, category },
    });
  } catch (err) { next(err); }
});

router.patch('/tickets/:id', authorize(...managersAndAdmin, ROLES.LOAN_OFFICER), validate(updateTicketSchema), sanitizeTextFields(['resolutionNotes']), auditLog('update', 'support_ticket'), async (req, res, next) => {
  try {
    const [ticket] = await safeQuery(
      `SELECT * FROM support_tickets WHERE id = ? AND organization_id = ? LIMIT 1`,
      [req.params.id, req.user.organizationId]
    );
    if (!ticket) throw new NotFoundError('Ticket not found.');
    const nextStatus = req.body.status ? String(req.body.status).toUpperCase() : ticket.status;
    if (['RESOLVED', 'CLOSED'].includes(nextStatus) && ![ROLES.MANAGER, ROLES.SACCO_ADMIN].includes(req.user.role)) {
      throw new ForbiddenError('Only a Manager or Administrator can close resolved complaints.');
    }
    const resolvedAtSql = ['RESOLVED', 'CLOSED'].includes(nextStatus) ? 'NOW()' : 'NULL';
    await sequelize.query(
      `UPDATE support_tickets SET status = ?, resolution_notes = ?, resolved_by = ?, resolved_at = ${resolvedAtSql}, updated_at = NOW() WHERE id = ?`,
      {
        replacements: [
          nextStatus,
          req.body.resolutionNotes ?? ticket.resolution_notes,
          ['RESOLVED', 'CLOSED'].includes(nextStatus) ? req.user.id : ticket.resolved_by,
          ticket.id,
        ],
      }
    );
    return successResponse(res, { message: `Ticket ${ticket.ticket_number} updated to ${nextStatus}.` });
  } catch (err) { next(err); }
});

// ─── SACCO Announcements ──────────────────────────────────────────────────────
router.get('/announcements', async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const rows = await safeQuery(
      `SELECT * FROM announcements
       WHERE organization_id = ? AND is_active = 1
       ORDER BY FIELD(priority, 'IMPORTANT','NORMAL'), created_at DESC LIMIT 20`,
      [req.user.organizationId]
    );
    return successResponse(res, { data: rows });
  } catch (err) { next(err); }
});

router.post('/announcements', authorize(...managersAndAdmin), validate(createAnnouncementSchema), sanitizeTextFields(['title', 'message']), auditLog('create', 'announcement'), async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const { title, message, audience = 'ALL', priority = 'NORMAL' } = req.body;
    if (!title || !message) throw new AppError('Title and message are required.', 400);
    const id = crypto.randomUUID();
    const author = `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim() || req.user.email;
    await sequelize.query(
      `INSERT INTO announcements (id, organization_id, title, message, audience, priority, is_active, created_by, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, NOW())`,
      {
        replacements: [
          id, req.user.organizationId, title, message,
          String(audience).toUpperCase(), String(priority).toUpperCase(), req.user.id, author,
        ],
      }
    );
    return createdResponse(res, { message: 'Announcement published.', data: { id, title, message, priority } });
  } catch (err) { next(err); }
});

// ─── Active SACCO Products Catalog (for Member & Staff Views) ─────────────────
router.get('/products/active', async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const orgId = req.user.organizationId;
    const [savingsProducts, loanProducts] = await Promise.all([
      safeQuery(`SELECT * FROM savings_products WHERE organization_id = ? AND status = 'ACTIVE' ORDER BY name ASC`, [orgId]),
      safeQuery(`SELECT * FROM loan_products WHERE organization_id = ? AND status = 'ACTIVE' ORDER BY name ASC`, [orgId]),
    ]);
    return successResponse(res, { data: { savingsProducts, loanProducts } });
  } catch (err) { next(err); }
});

// ─── Member Dividends & Share Capital Summary ─────────────────────────────────
router.get('/my-dividends', async (req, res, next) => {
  try {
    const memberId = await resolveMemberIdForUser({
      organizationId: req.user.organizationId,
      userId: req.user.id,
      email: req.user.email,
      memberId: req.user.memberId,
    });
    if (!memberId) return successResponse(res, { data: { shareAccounts: [], dividends: [], totalShareCapital: 0 } });

    const shareAccounts = await safeQuery(
      `SELECT * FROM share_accounts WHERE member_id = ? ORDER BY created_at DESC`,
      [memberId]
    );
    const dividends = await safeQuery(
      `SELECT d.*, sa.account_number
       FROM dividends d
       JOIN share_accounts sa ON sa.id = d.share_account_id
       WHERE sa.member_id = ?
       ORDER BY d.financial_year DESC, d.created_at DESC`,
      [memberId]
    );
    const totalShareCapital = shareAccounts.reduce((s, a) => s + parseFloat(a.total_amount || 0), 0);
    return successResponse(res, { data: { shareAccounts, dividends, totalShareCapital } });
  } catch (err) { next(err); }
});

export default router;

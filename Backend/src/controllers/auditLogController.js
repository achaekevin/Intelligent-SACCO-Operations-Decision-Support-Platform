import { AuditLog } from '../models/index.js';
import { paginatedResponse, successResponse } from '../utils/response.js';
import { getDbSchema, safeQuery, safeScalar } from '../utils/schemaHelper.js';
import { sanitizeCsvCell } from '../utils/security.js';
import { Op } from 'sequelize';

const buildSnakeAuditFilter = (req) => {
  const conds = [
    `(u.organization_id = ? OR (al.user_id IS NULL AND JSON_UNQUOTE(JSON_EXTRACT(al.new_values, '$.organizationId')) = ?))`,
  ];
  const params = [req.user.organizationId, req.user.organizationId];
  if (req.query.userId) { conds.push('al.user_id = ?'); params.push(req.query.userId); }
  if (req.query.action) { conds.push('al.action = ?'); params.push(req.query.action); }
  if (req.query.module) { conds.push('al.entity_name LIKE ?'); params.push(`%${req.query.module}%`); }

  const cat = String(req.query.category || '').toLowerCase();
  if (req.query.financialOnly === 'true' || cat === 'financial') {
    conds.push(`(al.entity_name LIKE '%loan%' OR al.entity_name LIKE '%savings%' OR al.entity_name LIKE '%share%' OR al.entity_name LIKE '%dividend%' OR al.entity_name LIKE '%accounting%' OR al.entity_name LIKE '%journal%' OR al.action IN ('deposit','withdraw','disburse','approve','reject','reverse','LOAN_REPAYMENT_RECORDED','LOAN_REPAYMENT_REVERSED','LOAN_DISBURSED'))`);
  } else if (cat === 'loan_decisions') {
    conds.push(`al.action IN ('LOAN_APPLIED','LOAN_ASSESSED','LOAN_DETAILS_VERIFIED','LOAN_RETURNED','LOAN_DEFERRED','LOAN_RESUBMITTED','LOAN_APPROVED','LOAN_REJECTED','LOAN_DISBURSED','approve','reject','defer','return','resubmit','assess')`);
  } else if (cat === 'member_changes') {
    conds.push(`(al.entity_name LIKE '%member%' OR al.action LIKE '%MEMBER%')`);
  } else if (cat === 'permission_changes') {
    conds.push(`(al.entity_name IN ('roles','role_permissions') OR al.action IN ('ROLE_PERMISSIONS_UPDATED','USER_ROLE_OR_STATUS_CHANGED'))`);
  } else if (cat === 'staff_deactivations') {
    conds.push(`(al.action IN ('STAFF_DEACTIVATED','STAFF_REACTIVATED','STAFF_PERMANENTLY_DELETED') OR (al.entity_name = 'user' AND al.action IN ('update','delete')))`);
  } else if (cat === 'security') {
    conds.push(`al.action IN ('login','login_failed','logout','access_denied','password_change','mfa_enable','mfa_disable','session_revoke')`);
  }

  if (req.query.search) {
    const q = `%${String(req.query.search).trim()}%`;
    conds.push(`(al.action LIKE ? OR al.entity_name LIKE ? OR COALESCE(u.email, '') LIKE ? OR COALESCE(al.entity_id, '') LIKE ?)`);
    params.push(q, q, q, q);
  }
  if (req.query.startDate) { conds.push('al.created_at >= ?'); params.push(req.query.startDate); }
  if (req.query.endDate) {
    const endVal = String(req.query.endDate).length === 10 ? `${req.query.endDate} 23:59:59` : req.query.endDate;
    conds.push('al.created_at <= ?');
    params.push(endVal);
  }

  return { conds, params };
};

class AuditLogController {
  async list(req, res, next) {
    try {
      const page = parseInt(req.query.page, 10) || 1;
      const limit = Math.min(parseInt(req.query.limit, 10) || 20, 200);
      const offset = (page - 1) * limit;
      const schema = await getDbSchema();

      if (schema.isSnakeCase) {
        const { conds, params } = buildSnakeAuditFilter(req);

        const total = Number(await safeScalar(
          `SELECT COUNT(*) AS val FROM audit_logs al LEFT JOIN users u ON u.id = al.user_id WHERE ${conds.join(' AND ')}`,
          params
        ));
        const rows = await safeQuery(
          `SELECT al.id, al.user_id AS userId, u.email AS userEmail, u.first_name AS firstName, u.last_name AS lastName, u.role AS userRole,
                  al.action, al.entity_name AS module, al.entity_id AS entityId,
                  al.old_values AS oldValues, al.new_values AS metadata, al.ip_address AS ipAddress, al.created_at AS createdAt
           FROM audit_logs al
           LEFT JOIN users u ON u.id = al.user_id
           WHERE ${conds.join(' AND ')}
           ORDER BY al.created_at DESC
           LIMIT ? OFFSET ?`,
          [...params, limit, offset]
        );
        return paginatedResponse(res, { data: rows, total, page, limit });
      }

      const where = { organizationId: req.user.organizationId };
      if (req.query.userId)  where.userId = req.query.userId;
      if (req.query.action)  where.action = req.query.action;
      if (req.query.module)  where.module = req.query.module;
      if (req.query.financialOnly === 'true') {
        where.module = { [Op.in]: ['loan', 'savings', 'accounting', 'mpesa', 'journal'] };
      }
      if (req.query.startDate || req.query.endDate) {
        where.createdAt = {};
        if (req.query.startDate) where.createdAt[Op.gte] = new Date(req.query.startDate);
        if (req.query.endDate)   where.createdAt[Op.lte] = new Date(req.query.endDate);
      }
      const { count, rows } = await AuditLog.findAndCountAll({
        where, limit, offset, order: [['createdAt', 'DESC']],
      });
      return paginatedResponse(res, { data: rows, total: count, page, limit });
    } catch (err) { next(err); }
  }

  async exportCsv(req, res, next) {
    try {
      const schema = await getDbSchema();
      let rows = [];
      if (schema.isSnakeCase) {
        const { conds, params } = buildSnakeAuditFilter(req);
        rows = await safeQuery(
          `SELECT al.id, u.email AS userEmail, u.role AS userRole, al.action, al.entity_name AS module,
                  al.entity_id AS entityId, al.ip_address AS ipAddress, al.created_at AS createdAt
           FROM audit_logs al
           LEFT JOIN users u ON u.id = al.user_id
           WHERE ${conds.join(' AND ')}
           ORDER BY al.created_at DESC
           LIMIT 2000`,
          params
        );
      } else {
        rows = await AuditLog.findAll({
          where: { organizationId: req.user.organizationId },
          limit: 2000,
          order: [['createdAt', 'DESC']],
        });
      }

      const headers = ['Timestamp', 'Actor', 'Role', 'Action', 'Module', 'Entity ID', 'IP Address'];
      const lines = [headers.map(sanitizeCsvCell).join(',')];
      for (const r of rows) {
        lines.push([
          r.createdAt || r.created_at,
          r.userEmail || 'System',
          r.userRole || '',
          r.action,
          r.module || '',
          r.entityId || '',
          r.ipAddress || '',
        ].map(sanitizeCsvCell).join(','));
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${new Date().toISOString().slice(0, 10)}.csv"`);
      return res.status(200).send(lines.join('\n'));
    } catch (err) { next(err); }
  }

  async listSecurityEvents(req, res, next) {
    try {
      const schema = await getDbSchema();
      if (schema.isSnakeCase && schema.tables.has('login_history')) {
        const logins = await safeQuery(
          `SELECT lh.id, lh.user_id AS userId, u.email AS userEmail, u.first_name AS firstName, u.last_name AS lastName,
                  lh.login_status AS loginStatus, lh.ip_address AS ipAddress, lh.failure_reason AS failureReason, lh.created_at AS createdAt
           FROM login_history lh
           LEFT JOIN users u ON u.id = lh.user_id
           WHERE u.organization_id = ?
           ORDER BY lh.created_at DESC
           LIMIT 50`,
          [req.user.organizationId]
        );
        const denied = await safeQuery(
          `SELECT al.id, al.user_id AS userId, u.email AS userEmail, al.action, al.entity_name AS module,
                  al.new_values AS metadata, al.ip_address AS ipAddress, al.created_at AS createdAt
           FROM audit_logs al
           LEFT JOIN users u ON u.id = al.user_id
           WHERE (u.organization_id = ? OR (al.user_id IS NULL AND JSON_UNQUOTE(JSON_EXTRACT(al.new_values, '$.organizationId')) = ?))
             AND al.action IN ('access_denied', 'login_failed', 'STAFF_DEACTIVATED', 'STAFF_PERMANENTLY_DELETED')
           ORDER BY al.created_at DESC
           LIMIT 50`,
          [req.user.organizationId, req.user.organizationId]
        );
        return successResponse(res, { data: { loginHistory: logins, securityAlerts: denied } });
      }
      const denied = await AuditLog.findAll({
        where: { organizationId: req.user.organizationId, action: { [Op.in]: ['access_denied', 'login_failed'] } },
        limit: 50,
        order: [['createdAt', 'DESC']],
      }).catch(() => []);
      return successResponse(res, { data: { loginHistory: [], securityAlerts: denied } });
    } catch (err) { next(err); }
  }

  async getById(req, res, next) {
    try {
      const { notFoundResponse } = await import('../utils/response.js');
      const schema = await getDbSchema();
      if (schema.isSnakeCase) {
        const rows = await safeQuery(
          `SELECT al.*, u.email AS userEmail, u.first_name AS firstName, u.last_name AS lastName, u.role AS userRole
           FROM audit_logs al
           LEFT JOIN users u ON u.id = al.user_id
           WHERE al.id = ?
             AND (u.organization_id = ? OR (al.user_id IS NULL AND JSON_UNQUOTE(JSON_EXTRACT(al.new_values, '$.organizationId')) = ?))
           LIMIT 1`,
          [req.params.id, req.user.organizationId, req.user.organizationId]
        );
        if (!rows[0]) return notFoundResponse(res, 'Audit log entry not found.');
        return successResponse(res, { data: rows[0] });
      }
      const log = await AuditLog.findOne({ where: { id: req.params.id, organizationId: req.user.organizationId } });
      if (!log) return notFoundResponse(res, 'Audit log entry not found.');
      return successResponse(res, { data: log });
    } catch (err) { next(err); }
  }

  async getByUser(req, res, next) {
    try {
      const page  = parseInt(req.query.page, 10)  || 1;
      const limit = parseInt(req.query.limit, 10) || 20;
      const offset = (page - 1) * limit;
      const schema = await getDbSchema();
      if (schema.isSnakeCase) {
        const total = Number(await safeScalar(
          `SELECT COUNT(*) AS val FROM audit_logs al INNER JOIN users u ON u.id = al.user_id WHERE al.user_id = ? AND u.organization_id = ?`,
          [req.params.userId, req.user.organizationId]
        ));
        const rows = await safeQuery(
          `SELECT al.* FROM audit_logs al INNER JOIN users u ON u.id = al.user_id WHERE al.user_id = ? AND u.organization_id = ? ORDER BY al.created_at DESC LIMIT ? OFFSET ?`,
          [req.params.userId, req.user.organizationId, limit, offset]
        );
        return paginatedResponse(res, { data: rows, total, page, limit });
      }
      const { count, rows } = await AuditLog.findAndCountAll({
        where: { userId: req.params.userId, organizationId: req.user.organizationId },
        limit, offset, order: [['createdAt', 'DESC']],
      });
      return paginatedResponse(res, { data: rows, total: count, page, limit });
    } catch (err) { next(err); }
  }
}

export default new AuditLogController();

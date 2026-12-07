import { AuditLog } from '../models/index.js';
import { paginatedResponse, successResponse } from '../utils/response.js';
import { getDbSchema, safeQuery, safeScalar } from '../utils/schemaHelper.js';
import { Op } from 'sequelize';

class AuditLogController {
  async list(req, res, next) {
    try {
      const page  = parseInt(req.query.page, 10)  || 1;
      const limit = parseInt(req.query.limit, 10) || 20;
      const offset = (page - 1) * limit;
      const schema = await getDbSchema();

      if (schema.isSnakeCase) {
        const conds = ['u.organization_id = ?'];
        const params = [req.user.organizationId];
        if (req.query.userId) { conds.push('al.user_id = ?'); params.push(req.query.userId); }
        if (req.query.action) { conds.push('al.action = ?'); params.push(req.query.action); }
        if (req.query.module) { conds.push('al.entity_name LIKE ?'); params.push(`%${req.query.module}%`); }
        if (req.query.financialOnly === 'true') {
          conds.push(`(al.entity_name LIKE '%loan%' OR al.entity_name LIKE '%savings%' OR al.entity_name LIKE '%accounting%' OR al.entity_name LIKE '%journal%' OR al.action IN ('deposit','withdraw','disburse','approve','reject','reverse'))`);
        }
        if (req.query.startDate) { conds.push('al.created_at >= ?'); params.push(req.query.startDate); }
        if (req.query.endDate) { conds.push('al.created_at <= ?'); params.push(req.query.endDate); }

        const total = Number(await safeScalar(
          `SELECT COUNT(*) AS val FROM audit_logs al INNER JOIN users u ON u.id = al.user_id WHERE ${conds.join(' AND ')}`,
          params
        ));
        const rows = await safeQuery(
          `SELECT al.id, al.user_id AS userId, u.email AS userEmail, u.first_name AS firstName, u.last_name AS lastName,
                  al.action, al.entity_name AS module, al.entity_id AS entityId,
                  al.new_values AS metadata, al.ip_address AS ipAddress, al.created_at AS createdAt
           FROM audit_logs al
           INNER JOIN users u ON u.id = al.user_id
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

  async listSecurityEvents(req, res, next) {
    try {
      const schema = await getDbSchema();
      if (schema.isSnakeCase && schema.tables.has('login_history')) {
        const logins = await safeQuery(
          `SELECT lh.id, lh.user_id AS userId, u.email AS userEmail, lh.login_status AS loginStatus,
                  lh.ip_address AS ipAddress, lh.failure_reason AS failureReason, lh.created_at AS createdAt
           FROM login_history lh
           INNER JOIN users u ON u.id = lh.user_id
           WHERE u.organization_id = ?
           ORDER BY lh.created_at DESC
           LIMIT 50`,
          [req.user.organizationId]
        );
        const denied = await safeQuery(
          `SELECT al.id, al.user_id AS userId, u.email AS userEmail, al.action, al.entity_name AS module,
                  al.new_values AS metadata, al.ip_address AS ipAddress, al.created_at AS createdAt
           FROM audit_logs al
           INNER JOIN users u ON u.id = al.user_id
           WHERE u.organization_id = ?
             AND al.action IN ('access_denied', 'login_failed')
           ORDER BY al.created_at DESC
           LIMIT 50`,
          [req.user.organizationId]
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
          `SELECT al.* FROM audit_logs al INNER JOIN users u ON u.id = al.user_id WHERE al.id = ? AND u.organization_id = ? LIMIT 1`,
          [req.params.id, req.user.organizationId]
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

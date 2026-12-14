import crypto from 'crypto';
import { AuditLog, sequelize } from '../models/index.js';
import { getDbSchema } from '../utils/schemaHelper.js';
import logger from '../utils/logger.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'confirmpassword',
  'passwordhash',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'secretkey',
  'twofactorsecret',
  'mfasecret',
  'pin',
  'krapin',
  'otp',
  'otpcode',
  'cvv',
  'authorization',
]);

const sanitizeBody = (body) => {
  if (!body || typeof body !== 'object') return {};
  if (Array.isArray(body)) return body.slice(0, 20).map((item) => (typeof item === 'object' ? sanitizeBody(item) : item));
  const sanitized = {};
  for (const [key, val] of Object.entries(body)) {
    if (SENSITIVE_KEYS.has(String(key).toLowerCase())) {
      sanitized[key] = '***';
    } else if (val && typeof val === 'object') {
      sanitized[key] = sanitizeBody(val);
    } else {
      sanitized[key] = val;
    }
  }
  return sanitized;
};

/**
 * Audit logging middleware factory.
 *
 * Usage:
 *   router.post('/login', auditLog('login', 'auth'), controller.login)
 */
export const auditLog = (action, module) => async (req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = async (body) => {
    res.json = originalJson;
    if (body?.success) {
      const safeUserId = req.user?.id || body?.data?.user?.id || null;
      const orgId = req.user?.organizationId || body?.data?.user?.organizationId || null;
      const entityId =
        req.params?.id ||
        req.params?.transactionId ||
        req.params?.repaymentId ||
        req.params?.roleId ||
        req.params?.userId ||
        body?.data?.id ||
        null;
      const ipAddress = String(req.ip || req.connection?.remoteAddress || '').slice(0, 45);
      const payload = {
        organizationId: orgId,
        method: req.method,
        path: String(req.originalUrl || '').replace(/[\r\n]/g, ''),
        statusCode: res.statusCode,
        params: req.params,
        query: req.query,
        body: sanitizeBody(req.body),
      };

      try {
        const schema = await getDbSchema();
        if (schema.isSnakeCase && schema.tables.has('audit_logs')) {
          try {
            await sequelize.query(
              `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, old_values, new_values, ip_address, created_at)
               VALUES (?, ?, ?, ?, ?, NULL, ?, ?, NOW())`,
              {
                replacements: [
                  crypto.randomUUID(),
                  safeUserId,
                  action,
                  module,
                  entityId ? String(entityId).slice(0, 36) : null,
                  JSON.stringify(payload),
                  ipAddress,
                ],
              }
            );
          } catch (fkErr) {
            if (safeUserId && /foreign key constraint fails/i.test(fkErr?.message || '')) {
              await sequelize.query(
                `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, old_values, new_values, ip_address, created_at)
                 VALUES (?, NULL, ?, ?, ?, NULL, ?, ?, NOW())`,
                {
                  replacements: [
                    crypto.randomUUID(),
                    action,
                    module,
                    entityId ? String(entityId).slice(0, 36) : null,
                    JSON.stringify({ ...payload, actorId: safeUserId }),
                    ipAddress,
                  ],
                }
              );
            } else {
              throw fkErr;
            }
          }
        } else {
          await AuditLog.create({
            userId: safeUserId,
            organizationId: orgId,
            action,
            module,
            description: `${req.method} ${req.originalUrl}`,
            ipAddress,
            userAgent: req.get('User-Agent'),
            metadata: JSON.stringify(payload),
            statusCode: res.statusCode,
          });
        }
      } catch (err) {
        logger.error('Audit log creation failed:', err.message);
      }
    }
    return originalJson(body);
  };
  next();
};

import { AppError } from '../utils/errors.js';
import { sanitizeLogData } from '../utils/security.js';
import logger from '../utils/logger.js';

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';
  let errors = err.errors || [];

  if (err.name === 'SequelizeValidationError') {
    statusCode = 400;
    message = 'Validation failed';
    errors = err.errors.map((e) => ({ field: e.path, message: e.message }));
  }

  if (err.name === 'SequelizeUniqueConstraintError') {
    statusCode = 409;
    message = 'Resource already exists';
    errors = err.errors.map((e) => ({ field: e.path, message: e.message }));
  }

  if (err.name === 'SequelizeForeignKeyConstraintError') {
    statusCode = 400;
    message = 'Invalid reference: related resource not found';
  }

  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid token';
  }
  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Token has expired';
  }

  if (err.code === 'LIMIT_FILE_SIZE') {
    statusCode = 413;
    message = `File too large. Maximum size is ${process.env.UPLOAD_MAX_SIZE_MB || 5}MB`;
  }

  if (statusCode === 403 && req.user?.id) {
    import('../utils/schemaHelper.js').then(async ({ safeQuery, getDbSchema }) => {
      const schema = await getDbSchema();
      const id = (await import('uuid')).v4();
      if (schema.isSnakeCase && schema.tables.has('audit_logs')) {
        await safeQuery(
          `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, new_values, ip_address, created_at)
           VALUES (?, ?, 'access_denied', ?, ?, ?, ?, NOW())`,
          [id, req.user.id, req.baseUrl || req.path, null, JSON.stringify({ method: req.method, path: req.originalUrl, role: req.user.role, reason: message }), req.ip || '']
        );
      } else if (schema.tables.has('audit_logs')) {
        await safeQuery(
          `INSERT INTO audit_logs (id, userId, organizationId, action, module, description, ipAddress, statusCode, createdAt)
           VALUES (?, ?, ?, 'access_denied', ?, ?, ?, 403, NOW())`,
          [id, req.user.id, req.user.organizationId || null, req.baseUrl || 'security', `${req.method} ${req.originalUrl}: ${message}`, req.ip || '']
        );
      }
    }).catch(() => {});
  }

  if (statusCode >= 500) {
    logger.error(`[${req.method}] ${req.path} - ${statusCode}: ${message}`, {
      stack: err.stack,
      body: sanitizeLogData(req.body),
      user: req.user?.id,
    });
  }

  return res.status(statusCode).json({
    success: false,
    message,
    errors,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};

export default errorHandler;

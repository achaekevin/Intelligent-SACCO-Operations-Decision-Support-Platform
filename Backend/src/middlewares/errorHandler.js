import { resolveErrorCode } from '../utils/errors.js';
import { sanitizeLogData } from '../utils/security.js';
import logger from '../utils/logger.js';
import { generateErrorReferenceId } from './requestContext.js';
import { inferAffectedModule, recordErrorDiagnostic } from '../utils/errorDiagnostics.js';

const DB_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'PROTOCOL_CONNECTION_LOST',
  'ENOTFOUND',
  'ER_CON_COUNT_ERROR',
  'ER_ACCESS_DENIED_ERROR',
]);

const DB_BUSY_CODES = new Set([
  'ER_LOCK_DEADLOCK',
  'ER_LOCK_WAIT_TIMEOUT',
  'ETIMEDOUT',
]);

const SENSITIVE_TEXT_PATTERN = /(ECONN|ER_|SELECT\s|INSERT\s|UPDATE\s|DELETE\s|FROM\s|PASSWORD|SECRET|JWT|TOKEN|DATABASE_URL|:\d{4,5}\/|C:\\|\/Users\/|\/home\/|node_modules)/i;

function sanitizeClientMessage(rawMessage, statusCode, isOperational) {
  if (statusCode >= 500 && !isOperational) {
    return 'An unexpected system error occurred. Please try again or quote your reference ID.';
  }
  const text = String(rawMessage || '').trim();
  if (!text || (statusCode >= 500 && SENSITIVE_TEXT_PATTERN.test(text))) {
    return 'The server encountered an internal issue while processing your request.';
  }
  return text;
}

function classifyError(err) {
  const parentCode = err?.parent?.code || err?.original?.code || err?.code;
  let statusCode = err?.statusCode || err?.status || 500;
  let message = err?.message || 'Internal Server Error';
  let errors = Array.isArray(err?.errors) ? err.errors : [];
  let code = err?.code && typeof err.code === 'string' && !parentCode?.startsWith?.('ER_')
    ? err.code
    : null;
  let isOperational = Boolean(err?.isOperational);

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON request payload. Please verify your request format.';
    isOperational = true;
  } else if (err?.type === 'entity.too.large' || statusCode === 413) {
    statusCode = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request payload exceeds the maximum permitted limit.';
    isOperational = true;
  } else if (typeof err?.message === 'string' && err.message.startsWith('CORS:')) {
    statusCode = 403;
    code = 'CORS_FORBIDDEN';
    message = 'Origin is not authorized to access this API resource.';
    isOperational = true;
  } else if (err?.name === 'SequelizeValidationError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Validation failed';
    errors = (err.errors || []).map((e) => ({ field: e.path, message: e.message }));
    isOperational = true;
  } else if (err?.name === 'SequelizeUniqueConstraintError' || parentCode === 'ER_DUP_ENTRY') {
    statusCode = 409;
    code = 'DUPLICATE_RESOURCE';
    message = 'A record with these unique details already exists.';
    errors = (err.errors || []).map((e) => ({ field: e.path, message: e.message }));
    isOperational = true;
  } else if (
    err?.name === 'SequelizeForeignKeyConstraintError' ||
    parentCode === 'ER_NO_REFERENCED_ROW_2' ||
    parentCode === 'ER_ROW_IS_REFERENCED_2'
  ) {
    statusCode = 400;
    code = 'INVALID_REFERENCE';
    message = 'Invalid reference: related resource was not found or cannot be modified.';
    isOperational = true;
  } else if (
    [
      'SequelizeConnectionError',
      'SequelizeConnectionRefusedError',
      'SequelizeConnectionTimedOutError',
      'SequelizeHostNotReachableError',
      'SequelizeAccessDeniedError',
    ].includes(err?.name) ||
    DB_UNAVAILABLE_CODES.has(parentCode)
  ) {
    statusCode = 503;
    code = 'SERVICE_UNAVAILABLE';
    message = 'Database service is temporarily unavailable. Please try again shortly.';
    isOperational = true;
  } else if (err?.name === 'SequelizeTimeoutError' || DB_BUSY_CODES.has(parentCode)) {
    statusCode = 503;
    code = 'DATABASE_BUSY';
    message = 'System is currently busy processing concurrent transactions. Please retry safely.';
    isOperational = true;
  } else if (err?.name === 'SequelizeDatabaseError') {
    statusCode = 500;
    code = 'DATABASE_ERROR';
    message = 'A database operation could not be completed. Please quote your reference ID.';
    isOperational = false;
  } else if (err?.name === 'JsonWebTokenError' || err?.name === 'NotBeforeError') {
    statusCode = 401;
    code = 'INVALID_TOKEN';
    message = 'Invalid authentication token. Please sign in again.';
    isOperational = true;
  } else if (err?.name === 'TokenExpiredError') {
    statusCode = 401;
    code = 'TOKEN_EXPIRED';
    message = 'Your session has expired. Please sign in again.';
    isOperational = true;
  } else if (err?.code === 'LIMIT_FILE_SIZE') {
    statusCode = 413;
    code = 'FILE_TOO_LARGE';
    message = `File too large. Maximum size is ${process.env.UPLOAD_MAX_SIZE_MB || 5}MB`;
    isOperational = true;
  } else if (err?.name === 'MulterError') {
    statusCode = 400;
    code = 'UPLOAD_ERROR';
    message = err.message || 'Uploaded file could not be processed.';
    isOperational = true;
  } else if (err?.isAxiosError) {
    const timedOut = err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT';
    statusCode = timedOut ? 408 : 502;
    code = timedOut ? 'UPSTREAM_TIMEOUT' : 'BAD_GATEWAY';
    message = timedOut
      ? 'External service request timed out. Please verify status before retrying.'
      : 'An external service integration is temporarily unavailable.';
    isOperational = true;
  } else if (err?.code === 'ECONNABORTED') {
    statusCode = 408;
    code = 'REQUEST_TIMEOUT';
    message = 'The request took too long to complete. Please try again.';
    isOperational = true;
  }

  return {
    statusCode,
    code: code || resolveErrorCode(statusCode),
    message: sanitizeClientMessage(message, statusCode, isOperational),
    errors,
    isOperational,
  };
}

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  const referenceId = req.errorReferenceId || generateErrorReferenceId();
  req.errorReferenceId = referenceId;

  const { statusCode, code, message, errors, isOperational } = classifyError(err);

  if (statusCode === 403 && req.user?.id) {
    import('../utils/schemaHelper.js').then(async ({ safeQuery, getDbSchema }) => {
      const schema = await getDbSchema();
      const id = (await import('uuid')).v4();
      if (schema.isSnakeCase && schema.tables.has('audit_logs')) {
        await safeQuery(
          `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, new_values, ip_address, created_at)
           VALUES (?, ?, 'access_denied', ?, ?, ?, ?, NOW())`,
          [
            id,
            req.user.id,
            req.baseUrl || req.path,
            null,
            JSON.stringify({ method: req.method, path: req.originalUrl, role: req.user.role, reason: message, referenceId }),
            req.ip || '',
          ]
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

  const logPayload = {
    referenceId,
    requestId: req.requestId || null,
    code,
    statusCode,
    method: req.method,
    path: req.originalUrl || req.path,
    userId: req.user?.id || null,
    userRole: req.user?.role || null,
    errorType: err?.name || 'Error',
    body: sanitizeLogData(req.body),
  };

  if (statusCode >= 500) {
    logger.error(`[${req.method}] ${req.path} - ${statusCode}: ${err?.message || message}`, {
      ...logPayload,
      stack: err?.stack,
    });
  } else if ([403, 408, 422, 429].includes(statusCode)) {
    logger.warn(`[${req.method}] ${req.path} - ${statusCode}: ${message}`, logPayload);
  }

  void recordErrorDiagnostic({
    referenceId,
    requestId: req.requestId,
    organizationId: req.user?.organizationId || null,
    userId: req.user?.id || null,
    userRole: req.user?.role || null,
    errorType: err?.name || 'Error',
    errorCode: code,
    statusCode,
    message,
    moduleName: inferAffectedModule(req.originalUrl || req.path),
    httpMethod: req.method,
    requestPath: req.originalUrl || req.path,
    metadata: {
      isOperational,
      errors: Array.isArray(errors) ? errors.slice(0, 20) : [],
      query: sanitizeLogData(req.query),
    },
  });

  if (!res.headersSent) {
    res.setHeader('X-Error-Reference-Id', referenceId);
  }

  return res.status(statusCode).json({
    success: false,
    message,
    code,
    referenceId,
    timestamp: new Date().toISOString(),
    errors,
  });
};

export default errorHandler;

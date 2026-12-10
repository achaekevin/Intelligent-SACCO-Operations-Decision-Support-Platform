import { resolveErrorCode } from './errors.js';
import { generateErrorReferenceId } from '../middlewares/requestContext.js';

export const successResponse = (res, { message = 'Operation successful', data = null, meta = null, statusCode = 200 } = {}) => {
  const payload = { success: true, message, data };
  if (meta) payload.meta = meta;
  return res.status(statusCode).json(payload);
};

export const createdResponse = (res, { message = 'Resource created successfully', data = null } = {}) =>
  successResponse(res, { message, data, statusCode: 201 });

export const errorResponse = (
  res,
  { message = 'Operation failed', errors = [], statusCode = 400, code = null, referenceId = null, ...extra } = {}
) => {
  const resolvedRef = referenceId || res?.req?.errorReferenceId || generateErrorReferenceId();
  if (res?.setHeader && typeof res.headersSent === 'boolean' && !res.headersSent) {
    res.setHeader('X-Error-Reference-Id', resolvedRef);
  }
  return res.status(statusCode).json({
    success: false,
    message,
    code: code || resolveErrorCode(statusCode),
    referenceId: resolvedRef,
    timestamp: new Date().toISOString(),
    errors,
    ...extra,
  });
};

export const badRequestResponse = (res, message = 'Invalid request', errors = []) =>
  errorResponse(res, { message, errors, statusCode: 400, code: 'BAD_REQUEST' });

export const notFoundResponse = (res, message = 'Resource not found') =>
  errorResponse(res, { message, statusCode: 404, code: 'NOT_FOUND' });

export const unauthorizedResponse = (res, message = 'Unauthorized') =>
  errorResponse(res, { message, statusCode: 401, code: 'UNAUTHORIZED' });

export const forbiddenResponse = (res, message = 'Forbidden') =>
  errorResponse(res, { message, statusCode: 403, code: 'FORBIDDEN' });

export const conflictResponse = (res, message = 'Resource already exists') =>
  errorResponse(res, { message, statusCode: 409, code: 'CONFLICT' });

export const unprocessableResponse = (res, message = 'Validation failed', errors = []) =>
  errorResponse(res, { message, errors, statusCode: 422, code: 'UNPROCESSABLE_ENTITY' });

export const serverErrorResponse = (res, message = 'Internal server error') =>
  errorResponse(res, { message, statusCode: 500, code: 'INTERNAL_SERVER_ERROR' });

export const serviceUnavailableResponse = (res, message = 'Service temporarily unavailable') =>
  errorResponse(res, { message, statusCode: 503, code: 'SERVICE_UNAVAILABLE' });

export const paginatedResponse = (res, { message = 'Operation successful', data, page, limit, total } = {}) =>
  successResponse(res, {
    message,
    data,
    meta: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPrevPage: page > 1,
    },
  });

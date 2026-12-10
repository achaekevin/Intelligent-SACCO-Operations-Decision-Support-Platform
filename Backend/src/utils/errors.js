const STATUS_TO_CODE = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  408: 'REQUEST_TIMEOUT',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
  500: 'INTERNAL_SERVER_ERROR',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
};

export function resolveErrorCode(statusCode, fallback = 'INTERNAL_SERVER_ERROR') {
  return STATUS_TO_CODE[Number(statusCode)] || fallback;
}

export class AppError extends Error {
  constructor(message, statusCode = 500, errors = [], code = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errors = errors;
    this.code = code || resolveErrorCode(statusCode);
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Invalid request', errors = [], code = 'BAD_REQUEST') {
    super(message, 400, errors, code);
    this.name = 'BadRequestError';
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', errors = []) {
    super(message, 400, errors, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
  }
}

export class UnprocessableEntityError extends AppError {
  constructor(message = 'Submitted information failed validation checks', errors = []) {
    super(message, 422, errors, 'UNPROCESSABLE_ENTITY');
    this.name = 'UnprocessableEntityError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, [], 'NOT_FOUND');
    this.name = 'NotFoundError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized', errors = []) {
    super(message, 401, errors, 'UNAUTHORIZED');
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(message, 403, [], 'FORBIDDEN');
    this.name = 'ForbiddenError';
  }
}

export class RequestTimeoutError extends AppError {
  constructor(message = 'The request took too long to complete. Please try again.') {
    super(message, 408, [], 'REQUEST_TIMEOUT');
    this.name = 'RequestTimeoutError';
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource already exists') {
    super(message, 409, [], 'CONFLICT');
    this.name = 'ConflictError';
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests. Please wait before trying again.') {
    super(message, 429, [], 'TOO_MANY_REQUESTS');
    this.name = 'RateLimitError';
  }
}

export class BadGatewayError extends AppError {
  constructor(message = 'An upstream service is temporarily unavailable. Please try again later.') {
    super(message, 502, [], 'BAD_GATEWAY');
    this.name = 'BadGatewayError';
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'The service is temporarily unavailable. Please try again shortly.') {
    super(message, 503, [], 'SERVICE_UNAVAILABLE');
    this.name = 'ServiceUnavailableError';
  }
}

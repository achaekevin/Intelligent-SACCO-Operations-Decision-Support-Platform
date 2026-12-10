import crypto from 'crypto';

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._-]{8,64}$/;

export function generateErrorReferenceId() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ERR-${datePart}-${randomPart}`;
}

export function generateRequestId() {
  return `REQ-${crypto.randomUUID()}`;
}

export function resolveSafeRequestId(headerValue) {
  if (typeof headerValue === 'string') {
    const trimmed = headerValue.trim();
    if (SAFE_REQUEST_ID_RE.test(trimmed)) {
      return trimmed;
    }
  }
  return generateRequestId();
}

export default function requestContext(req, res, next) {
  const incoming = req.headers['x-request-id'] || req.headers['x-correlation-id'];
  const requestId = resolveSafeRequestId(incoming);
  req.requestId = requestId;
  req.errorReferenceId = null;
  res.setHeader('X-Request-Id', requestId);
  next();
}

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import xss from 'xss';
import { AppError } from './errors.js';
import logger from './logger.js';

// Process-scoped ephemeral secret used ONLY in automated test runs when env vars are unset.
const EPHEMERAL_TEST_ACCESS_SECRET = crypto.randomBytes(48).toString('hex');
const EPHEMERAL_TEST_REFRESH_SECRET = crypto.randomBytes(48).toString('hex');

const SENSITIVE_KEY_PATTERN = /pass(word|phrase|wd|key)?|secret|token|pin|api[-_]?key|authorization|cookie|otp|cvv|credential|private[-_]?key/i;

const MIME_TO_CANONICAL_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

const EXT_TO_ALLOWED_MIMES = {
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png'],
  '.pdf': ['application/pdf'],
};

const strictXssFilter = new xss.FilterXSS({
  whiteList: {},
  stripIgnoreTag: true,
  stripIgnoreTagBody: ['script', 'style', 'iframe', 'object', 'embed'],
});

/**
 * Resolve the JWT access token signing/verification secret without hardcoded fallbacks.
 */
export function getJwtAccessSecret() {
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret;
  }
  if (process.env.NODE_ENV === 'test') {
    return EPHEMERAL_TEST_ACCESS_SECRET;
  }
  throw new Error('FATAL: JWT_ACCESS_SECRET or JWT_SECRET environment variable must be configured.');
}

/**
 * Resolve the JWT refresh token signing/verification secret without hardcoded fallbacks.
 */
export function getJwtRefreshSecret() {
  const secret = process.env.JWT_REFRESH_SECRET || process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret;
  }
  if (process.env.NODE_ENV === 'test') {
    return EPHEMERAL_TEST_REFRESH_SECRET;
  }
  throw new Error('FATAL: JWT_REFRESH_SECRET or JWT_SECRET environment variable must be configured.');
}

/**
 * Redact credentials, passwords, tokens, PINs, and secrets from structured log objects.
 */
export function sanitizeLogData(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 6) return '[TRUNCATED]';

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeLogData(item, depth + 1));
  }

  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeLogData(val, depth + 1);
      }
    }
    return out;
  }

  if (typeof value === 'string' && value.length > 500) {
    return `${value.slice(0, 500)}...[truncated]`;
  }
  return value;
}

/**
 * Generate a cryptographically strong temporary password meeting uppercase/lowercase/digit/symbol rules.
 */
export function generateSecureTempPassword(length = 12) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$!%*?&';
  const all = `${upper}${lower}${digits}${symbols}`;

  const chars = [
    upper[crypto.randomInt(0, upper.length)],
    lower[crypto.randomInt(0, lower.length)],
    digits[crypto.randomInt(0, digits.length)],
    symbols[crypto.randomInt(0, symbols.length)],
  ];

  const targetLen = Math.max(8, length);
  while (chars.length < targetLen) {
    chars.push(all[crypto.randomInt(0, all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/**
 * Generate a cryptographically secure numeric code of exact length.
 */
export function generateSecureDigits(length = 6) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String(crypto.randomInt(0, 10));
  }
  return out;
}

/**
 * Strip dangerous HTML/script tags from untrusted plain-text input fields.
 */
export function sanitizePlainText(input) {
  if (typeof input !== 'string') return input;
  return strictXssFilter.process(input).trim();
}

/**
 * Middleware that sanitizes string fields on req.body while leaving credentials untouched.
 */
export function sanitizeTextFields(fields = []) {
  const targetSet = new Set(fields);
  return (req, res, next) => {
    if (!req.body || typeof req.body !== 'object') return next();
    for (const [key, val] of Object.entries(req.body)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) continue;
      if ((targetSet.size === 0 || targetSet.has(key)) && typeof val === 'string') {
        req.body[key] = sanitizePlainText(val);
      }
    }
    return next();
  };
}

/**
 * Reject automated bot form submissions when a hidden honeypot field is populated.
 */
export function honeypotGuard(fieldNames = ['website', '_gotcha', 'companyWebsite']) {
  return (req, res, next) => {
    if (!req.body || typeof req.body !== 'object') return next();
    for (const field of fieldNames) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        const val = req.body[field];
        if (typeof val === 'string' && val.trim().length > 0) {
          logger.warn(`Bot submission blocked via honeypot field "${field}" on ${req.originalUrl}`, { ip: req.ip });
          return next(new AppError('Invalid form submission.', 400));
        }
        delete req.body[field];
      }
    }
    return next();
  };
}

/**
 * Inspect magic-byte header of an uploaded file on disk against allowed MIME types.
 */
export function detectFileMagicMime(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, header, 0, 12, 0);
    if (bytesRead >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      bytesRead >= 8 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a
    ) {
      return 'image/png';
    }
    if (
      bytesRead >= 5 &&
      header[0] === 0x25 &&
      header[1] === 0x50 &&
      header[2] === 0x44 &&
      header[3] === 0x46 &&
      header[4] === 0x2d
    ) {
      return 'application/pdf';
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

function collectUploadedFiles(req) {
  const list = [];
  if (req.file) list.push(req.file);
  if (Array.isArray(req.files)) {
    list.push(...req.files);
  } else if (req.files && typeof req.files === 'object') {
    for (const group of Object.values(req.files)) {
      if (Array.isArray(group)) list.push(...group);
    }
  }
  return list;
}

function removeUploadedFilesQuietly(files) {
  for (const file of files) {
    if (file?.path) {
      try {
        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

/**
 * Express middleware verifying extension, declared MIME type, and actual binary magic bytes.
 */
export function verifyUploadedFilesMiddleware(allowedMimes = ['image/jpeg', 'image/png', 'application/pdf']) {
  const allowedSet = new Set(allowedMimes);
  return (req, res, next) => {
    const files = collectUploadedFiles(req);
    if (files.length === 0) return next();

    try {
      for (const file of files) {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const allowedForExt = EXT_TO_ALLOWED_MIMES[ext];
        const detectedMime = detectFileMagicMime(file.path);

        if (!detectedMime || !allowedSet.has(detectedMime)) {
          throw new AppError('Uploaded file content is invalid or unsupported. Only verified JPEG, PNG, and PDF files are allowed.', 400);
        }
        if (allowedForExt && !allowedForExt.includes(detectedMime)) {
          throw new AppError('File extension does not match actual file content.', 400);
        }
        if (file.mimetype && file.mimetype !== 'application/octet-stream') {
          const normalizedDeclared = file.mimetype === 'image/jpg' ? 'image/jpeg' : file.mimetype;
          if (normalizedDeclared !== detectedMime) {
            throw new AppError('Declared MIME type does not match actual file content.', 400);
          }
        }
        file.verifiedMimeType = detectedMime;
        file.canonicalExtension = MIME_TO_CANONICAL_EXT[detectedMime];
      }
      return next();
    } catch (err) {
      removeUploadedFilesQuietly(files);
      return next(err);
    }
  };
}

/**
 * Safely resolve a filename strictly within baseDir to block directory traversal.
 */
export function resolveContainedPath(baseDir, untrustedName) {
  const resolvedBase = path.resolve(baseDir);
  const safeName = path.basename(String(untrustedName || ''));
  if (!safeName || safeName === '.' || safeName === '..') {
    throw new AppError('Invalid file path.', 400);
  }
  const resolvedTarget = path.resolve(resolvedBase, safeName);
  if (!resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)) {
    throw new AppError('Access to requested file path is denied.', 403);
  }
  return resolvedTarget;
}

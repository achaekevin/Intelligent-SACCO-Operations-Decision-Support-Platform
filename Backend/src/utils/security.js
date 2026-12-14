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

const MAX_SAFE_DIMENSION = 12000;
const MAX_SAFE_PIXELS = 64000000;
const DANGEROUS_PDF_TOKEN = /\/(?:JavaScript|JS|Launch|EmbeddedFiles|EmbeddedFile|RichMedia|SubmitForm|ImportData|GoToR)\b/i;
const DANGEROUS_PDF_OPEN_ACTION = /\/OpenAction\s*<<[\s\S]{0,256}?\/S\s*\/(?:JavaScript|JS|Launch|URI|SubmitForm|ImportData|GoToR)\b/i;

function validateJpegStructure(buf) {
  if (buf.length < 32 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
    throw new AppError('Uploaded JPEG file header is corrupt or invalid.', 400);
  }

  let hasEoi = false;
  const tailStart = Math.max(2, buf.length - 128);
  for (let i = buf.length - 2; i >= tailStart; i -= 1) {
    if (buf[i] === 0xff && buf[i + 1] === 0xd9) {
      hasEoi = true;
      break;
    }
  }
  if (!hasEoi) {
    throw new AppError('Uploaded JPEG file appears incomplete or corrupt (missing end marker).', 400);
  }

  let pos = 2;
  let hasSof = false;
  let hasSos = false;
  const sofMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

  while (pos + 1 < buf.length) {
    if (buf[pos] !== 0xff) {
      pos += 1;
      continue;
    }
    while (pos < buf.length && buf[pos] === 0xff) pos += 1;
    if (pos >= buf.length) break;
    const marker = buf[pos];
    pos += 1;

    if (marker === 0x00 || marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (marker === 0xd9) break;
    if (marker === 0xda) {
      hasSos = true;
      break;
    }
    if (pos + 1 >= buf.length) {
      throw new AppError('Uploaded JPEG file is truncated or corrupt.', 400);
    }
    const segLen = buf.readUInt16BE(pos);
    if (segLen < 2 || pos + segLen > buf.length) {
      throw new AppError('Uploaded JPEG file contains a corrupted data segment.', 400);
    }
    if (sofMarkers.has(marker)) {
      if (segLen < 8) {
        throw new AppError('Uploaded JPEG image frame is corrupt.', 400);
      }
      const height = buf.readUInt16BE(pos + 3);
      const width = buf.readUInt16BE(pos + 5);
      if (
        width === 0 ||
        height === 0 ||
        width > MAX_SAFE_DIMENSION ||
        height > MAX_SAFE_DIMENSION ||
        width * height > MAX_SAFE_PIXELS
      ) {
        throw new AppError('Uploaded JPEG image has invalid or excessive dimensions.', 400);
      }
      hasSof = true;
    }
    pos += segLen;
  }

  if (!hasSof || !hasSos) {
    throw new AppError('Uploaded JPEG file structure is incomplete or corrupt.', 400);
  }
}

function validatePngStructure(buf) {
  if (buf.length < 45) {
    throw new AppError('Uploaded PNG file is empty or corrupt.', 400);
  }

  let pos = 8;
  let hasIhdr = false;
  let hasIdat = false;
  let hasIend = false;

  while (pos + 8 <= buf.length) {
    const chunkLen = buf.readUInt32BE(pos);
    const chunkType = buf.toString('ascii', pos + 4, pos + 8);
    const nextPos = pos + 12 + chunkLen;
    if (chunkLen > 50 * 1024 * 1024 || nextPos > buf.length) {
      throw new AppError('Uploaded PNG file is truncated or corrupt.', 400);
    }
    if (pos === 8) {
      if (chunkType !== 'IHDR' || chunkLen !== 13) {
        throw new AppError('Uploaded PNG image header is corrupt.', 400);
      }
      const width = buf.readUInt32BE(pos + 8);
      const height = buf.readUInt32BE(pos + 12);
      if (
        width === 0 ||
        height === 0 ||
        width > MAX_SAFE_DIMENSION ||
        height > MAX_SAFE_DIMENSION ||
        width * height > MAX_SAFE_PIXELS
      ) {
        throw new AppError('Uploaded PNG image has invalid or excessive dimensions.', 400);
      }
      hasIhdr = true;
    }
    if (chunkType === 'IDAT') hasIdat = true;
    if (chunkType === 'IEND') {
      hasIend = true;
      break;
    }
    pos = nextPos;
  }

  if (!hasIhdr || !hasIdat || !hasIend) {
    throw new AppError('Uploaded PNG image is incomplete or corrupt.', 400);
  }
}

function validatePdfStructure(buf) {
  if (buf.length < 32) {
    throw new AppError('Uploaded PDF file is too small or corrupt.', 400);
  }
  const headText = buf.subarray(0, 16).toString('latin1');
  if (!/^%PDF-[12]\./.test(headText)) {
    throw new AppError('Uploaded PDF version header is invalid or corrupt.', 400);
  }
  const tailText = buf.subarray(Math.max(0, buf.length - 2048)).toString('latin1');
  if (!tailText.includes('%%EOF')) {
    throw new AppError('Uploaded PDF file appears truncated or corrupt (missing %%EOF).', 400);
  }

  const content = buf.toString('latin1');
  if (!/\bobj\b/.test(content) || !/\bendobj\b/.test(content)) {
    throw new AppError('Uploaded PDF document structure is invalid or corrupt.', 400);
  }
  if (DANGEROUS_PDF_TOKEN.test(content) || DANGEROUS_PDF_OPEN_ACTION.test(content)) {
    throw new AppError('Uploaded PDF contains unsafe active scripts or embedded content and was blocked.', 400);
  }
}

/**
 * Inspect full file integrity and block corrupt images/PDFs and dangerous active PDF content.
 */
export function validateUploadedFileIntegrity(filePath, detectedMime) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size < 32) {
    throw new AppError('Uploaded file is empty or corrupt.', 400);
  }
  const buf = fs.readFileSync(filePath);
  if (detectedMime === 'image/jpeg') {
    validateJpegStructure(buf);
  } else if (detectedMime === 'image/png') {
    validatePngStructure(buf);
  } else if (detectedMime === 'application/pdf') {
    validatePdfStructure(buf);
  }
}

/**
 * Express middleware verifying extension, declared MIME type, binary magic bytes, and structural integrity.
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
        validateUploadedFileIntegrity(file.path, detectedMime);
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

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Generate a RFC 4648 Base32 secret for RFC 6238 TOTP two-factor authentication.
 */
export function generateTotpSecret(byteLength = 20) {
  const buf = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(base32) {
  const clean = String(base32 || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function hotp(secretBuf, counter) {
  const counterBuf = Buffer.alloc(8);
  let c = BigInt(counter);
  for (let i = 7; i >= 0; i -= 1) {
    counterBuf[i] = Number(c & 0xffn);
    c >>= 8n;
  }
  const hmac = crypto.createHmac('sha1', secretBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

/**
 * Build standard otpauth:// URI compatible with Google Authenticator / Authy.
 */
export function buildOtpAuthUri({ secret, email, issuer = 'Imara SACCO' }) {
  const encIssuer = encodeURIComponent(issuer);
  const encAccount = encodeURIComponent(email);
  return `otpauth://totp/${encIssuer}:${encAccount}?secret=${secret}&issuer=${encIssuer}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Verify a 6-digit RFC 6238 TOTP code with +-1 step clock drift tolerance.
 */
export function verifyTotpCode(base32Secret, code, windowSteps = 1) {
  const cleanCode = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const secretBuf = decodeBase32(base32Secret);
  if (secretBuf.length === 0) return false;

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const codeBuf = Buffer.from(cleanCode);
  for (let w = -windowSteps; w <= windowSteps; w += 1) {
    const candidate = Buffer.from(hotp(secretBuf, currentStep + w));
    if (candidate.length === codeBuf.length && crypto.timingSafeEqual(candidate, codeBuf)) {
      return true;
    }
  }
  return false;
}

/**
 * Encrypt buffer using AES-256-GCM when BACKUP_ENCRYPTION_KEY is provided.
 */
export function encryptBackupBuffer(plainBuf, keyString = process.env.BACKUP_ENCRYPTION_KEY) {
  if (!keyString || !keyString.trim()) return { encrypted: false, data: plainBuf };
  const key = crypto.createHash('sha256').update(keyString.trim()).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { encrypted: true, data: Buffer.concat([Buffer.from('SACCOENC1'), iv, tag, encrypted]) };
}

export function decryptBackupBuffer(cipherBuf, keyString = process.env.BACKUP_ENCRYPTION_KEY) {
  const header = Buffer.from('SACCOENC1');
  if (!Buffer.isBuffer(cipherBuf) || cipherBuf.length < header.length + 28 || !cipherBuf.subarray(0, header.length).equals(header)) {
    return cipherBuf;
  }
  if (!keyString || !keyString.trim()) {
    throw new AppError('BACKUP_ENCRYPTION_KEY is required to decrypt encrypted backup archives.', 500);
  }
  const key = crypto.createHash('sha256').update(keyString.trim()).digest();
  const offset = header.length;
  const iv = cipherBuf.subarray(offset, offset + 12);
  const tag = cipherBuf.subarray(offset + 12, offset + 28);
  const ciphertext = cipherBuf.subarray(offset + 28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function sanitizeCsvCell(value) {
  let str = String(value ?? '').replace(/[\r\n]+/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}


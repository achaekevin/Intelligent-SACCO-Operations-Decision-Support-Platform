import net from 'net';
import rateLimit from 'express-rate-limit';
import logger from '../utils/logger.js';
import { errorResponse } from '../utils/response.js';

export const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const AUTH_RATE_LIMIT_MAX = 5;

const expandIpv6ToHextets = (ip) => {
  const clean = ip.split('%')[0].toLowerCase();
  const parts = clean.split('::');
  if (parts.length > 2) return null;

  const left = parts[0] ? parts[0].split(':').filter(Boolean) : [];
  const right = parts[1] ? parts[1].split(':').filter(Boolean) : [];
  const missing = 8 - (left.length + right.length);
  if (missing < 0) return null;

  const full = [...left, ...Array(missing).fill('0'), ...right];
  if (full.length !== 8) return null;
  return full.map((h) => h.padStart(4, '0'));
};

/**
 * Normalizes client IPs to prevent dual-stack (::ffff:x.x.x.x vs x.x.x.x),
 * loopback (::1 vs 127.0.0.1), and IPv6 /64 rotation bypasses.
 */
export const normalizeClientIp = (rawIp) => {
  if (!rawIp || typeof rawIp !== 'string') return 'unidentified-client';

  let ip = rawIp.trim().toLowerCase().split('%')[0];

  // Strip bracketed IPv6 or IPv4:port suffixes if present
  const bracketMatch = ip.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracketMatch) {
    ip = bracketMatch[1];
  } else if (ip.includes('.') && ip.includes(':') && !ip.startsWith('::ffff:')) {
    const lastColon = ip.lastIndexOf(':');
    const maybeHost = ip.slice(0, lastColon);
    if (net.isIPv4(maybeHost)) ip = maybeHost;
  }

  // Normalize IPv4-mapped IPv6 (e.g., ::ffff:192.0.2.1 -> 192.0.2.1)
  if (ip.startsWith('::ffff:')) {
    const mappedV4 = ip.slice(7);
    if (net.isIPv4(mappedV4)) ip = mappedV4;
  }

  // Unify IPv6 loopback (::1) and IPv4 loopback (127.x.x.x) into one canonical key
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip.startsWith('127.')) {
    return '127.0.0.1';
  }

  if (net.isIPv4(ip)) {
    return ip;
  }

  if (net.isIPv6(ip)) {
    const hextets = expandIpv6ToHextets(ip);
    if (hextets) {
      return `${hextets.slice(0, 4).join(':')}::/64`;
    }
    return ip;
  }

  return ip || 'unidentified-client';
};

/**
 * Resolves the verified client IP.
 * When Express `trust proxy` is disabled (default), ignores spoofable headers
 * like X-Forwarded-For / X-Real-IP and relies strictly on the TCP socket peer.
 */
export const getClientIp = (req) => {
  const trustProxy = Boolean(req.app?.get('trust proxy'));
  const rawIp = trustProxy
    ? (req.ip || req.socket?.remoteAddress || req.connection?.remoteAddress)
    : (req.socket?.remoteAddress || req.connection?.remoteAddress || req.ip);
  return normalizeClientIp(rawIp);
};

export const createAuthRateLimiter = () =>
  rateLimit({
    windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
    limit: AUTH_RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    skipFailedRequests: false,
    skip: () => false,
    validate: {
      xForwardedForHeader: false,
      trustProxy: false,
    },
    keyGenerator: (req) => getClientIp(req),
    handler: (req, res) => {
      const clientIp = getClientIp(req);
      logger.warn(`Auth rate limit exceeded for IP ${clientIp} on ${req.method} ${req.originalUrl}`);
      const retryAfterSeconds = req.rateLimit?.resetTime
        ? Math.max(1, Math.ceil((new Date(req.rateLimit.resetTime).getTime() - Date.now()) / 1000))
        : Math.ceil(AUTH_RATE_LIMIT_WINDOW_MS / 1000);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return errorResponse(res, {
        message: 'Too many authentication attempts from this IP address. Please try again in 15 minutes.',
        statusCode: 429,
        code: 'TOO_MANY_REQUESTS',
        retryAfterSeconds,
      });
    },
  });

export const createRegistrationRateLimiter = () =>
  rateLimit({
    windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
    limit: 15,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    skipFailedRequests: false,
    skip: () => false,
    validate: {
      xForwardedForHeader: false,
      trustProxy: false,
    },
    keyGenerator: (req) => `reg:${getClientIp(req)}`,
    handler: (req, res) => {
      const clientIp = getClientIp(req);
      logger.warn(`Registration rate limit exceeded for IP ${clientIp} on ${req.method} ${req.originalUrl}`);
      const retryAfterSeconds = req.rateLimit?.resetTime
        ? Math.max(1, Math.ceil((new Date(req.rateLimit.resetTime).getTime() - Date.now()) / 1000))
        : Math.ceil(AUTH_RATE_LIMIT_WINDOW_MS / 1000);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return errorResponse(res, {
        message: 'Too many registration attempts from this IP address. Please try again in 15 minutes.',
        statusCode: 429,
        code: 'TOO_MANY_REQUESTS',
        retryAfterSeconds,
      });
    },
  });

export const createPublicInquiryRateLimiter = () =>
  rateLimit({
    windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
    limit: 8,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    skipFailedRequests: false,
    skip: () => process.env.NODE_ENV === 'test',
    validate: { xForwardedForHeader: false, trustProxy: false },
    keyGenerator: (req) => `pubinq:${getClientIp(req)}`,
    handler: (req, res) =>
      errorResponse(res, {
        statusCode: 429,
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many inquiry submissions from this IP. Please try again later.',
      }),
  });

export const authRateLimiter = createAuthRateLimiter();
export const registrationRateLimiter = createRegistrationRateLimiter();
export const publicInquiryRateLimiter = createPublicInquiryRateLimiter();
export default authRateLimiter;

import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { UnauthorizedError, ForbiddenError } from '../utils/errors.js';
import { redisGet } from '../config/redis.js';
import { getDbSchema, safeQuery, resolveMemberIdForUser } from '../utils/schemaHelper.js';
import { getJwtAccessSecret } from '../utils/security.js';
import { ROLES } from '../constants/index.js';

/**
 * Verifies JWT access token from Authorization: Bearer <token> header.
 * Attaches decoded user payload to req.user.
 */
export const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedError('Access token required');
    }

    const token = authHeader.split(' ')[1];
    const secret = getJwtAccessSecret();
    const decoded = jwt.verify(token, secret);

    // Check if token has been blacklisted (e.g. after logout)
    const isBlacklisted = await redisGet(`blacklist:${token}`);
    if (isBlacklisted) {
      throw new UnauthorizedError('Token has been invalidated. Please log in again.');
    }

    // Enforce permanent denial for deleted or revoked users even on unexpired JWTs
    if (decoded?.id) {
      const isRevokedRedis = await redisGet(`revoked_user:${decoded.id}`);
      if (isRevokedRedis) {
        throw new UnauthorizedError('Your account has been permanently revoked. Access denied.');
      }
      const schema = await getDbSchema();
      if (schema.isSnakeCase) {
        if (schema.tables.has('revoked_tokens')) {
          const tokenHash = crypto.createHash('sha256').update(String(token)).digest('hex');
          const revTok = await safeQuery(
            `SELECT token_hash FROM revoked_tokens WHERE token_hash = ? LIMIT 1`,
            [tokenHash]
          );
          if (revTok.length > 0) {
            throw new UnauthorizedError('Your session has expired. Please log in again.');
          }
        }
        if (decoded.sid && schema.tables.has('user_sessions')) {
          const sessionRows = await safeQuery(
            `SELECT is_active, expires_at FROM user_sessions WHERE id = ? LIMIT 1`,
            [decoded.sid]
          );
          if (
            sessionRows.length > 0 &&
            (Number(sessionRows[0].is_active) === 0 ||
              (sessionRows[0].expires_at && new Date(sessionRows[0].expires_at) <= new Date()))
          ) {
            throw new UnauthorizedError('Your session has expired. Please log in again.');
          }
        }
        if (schema.tables.has('revoked_users')) {
          const revoked = await safeQuery(`SELECT user_id FROM revoked_users WHERE user_id = ? LIMIT 1`, [decoded.id]);
          if (revoked.length > 0) {
            throw new UnauthorizedError('Your account has been permanently removed. Access denied.');
          }
        }
        const statusRows = await safeQuery(`SELECT status FROM users WHERE id = ? LIMIT 1`, [decoded.id]);
        if (statusRows.length > 0) {
          const st = String(statusRows[0].status || '').toUpperCase();
          if (['INACTIVE', 'LOCKED', 'SUSPENDED', 'DELETED'].includes(st)) {
            throw new UnauthorizedError('Your account is inactive or suspended. Access denied.');
          }
        }
      }
    }

    req.user = decoded;
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Role-based access control middleware factory.
 * Usage: authorize(ROLES.SACCO_ADMIN, ROLES.LOAN_OFFICER)
 */
export const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user) return next(new UnauthorizedError());
  if (!allowedRoles.includes(req.user.role)) {
    return next(new ForbiddenError(`Access denied. Required roles: ${allowedRoles.join(', ')}`));
  }
  next();
};

/**
 * Permission-based authorization middleware factory.
 * Usage: requirePermission(PERMISSIONS.LOAN_APPROVE)
 */
export const requirePermission = (permission) => (req, res, next) => {
  if (!req.user) return next(new UnauthorizedError());
  const userPermissions = req.user.permissions || [];
  if (!userPermissions.includes(permission) && req.user.role !== 'super_admin') {
    return next(new ForbiddenError(`Missing permission: ${permission}`));
  }
  next();
};

/**
 * Tenant isolation middleware.
 * Ensures users can only access data from their own organization.
 */
export const tenantIsolation = (req, res, next) => {
  if (!req.user?.organizationId && req.user?.role !== 'super_admin') {
    return next(new UnauthorizedError('Organization context required'));
  }
  // Attach organizationId to body/query for downstream use
  req.organizationId = req.user.organizationId;
  next();
};

/**
 * Ensures member-role callers can only access their own memberId record.
 */
export const requireSelfOrRoles = (staffRoles = [], paramKey = 'memberId') => async (req, res, next) => {
  try {
    if (!req.user) return next(new UnauthorizedError());
    const role = (req.user.role || '').toLowerCase();
    if (staffRoles.includes(role)) return next();

    if (role !== ROLES.MEMBER) {
      return next(new ForbiddenError(`Access denied. Required roles: ${staffRoles.join(', ')}`));
    }

    const ownMemberId = await resolveMemberIdForUser({
      organizationId: req.user.organizationId,
      userId: req.user.id,
      email: req.user.email,
      memberId: req.user.memberId,
    });

    if (!ownMemberId) {
      return next(new ForbiddenError('No member profile linked to this account.'));
    }

    req.ownedMemberId = ownMemberId;
    const requestedId = req.params[paramKey] || req.query[paramKey] || req.body?.[paramKey];
    if (requestedId && String(requestedId) !== String(ownMemberId)) {
      return next(new ForbiddenError('Members may only access their own financial records.'));
    }

    next();
  } catch (err) {
    next(err);
  }
};

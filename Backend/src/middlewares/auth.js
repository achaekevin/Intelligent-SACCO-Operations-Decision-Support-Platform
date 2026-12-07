import jwt from 'jsonwebtoken';
import { UnauthorizedError, ForbiddenError } from '../utils/errors.js';
import { redisGet } from '../config/redis.js';
import { resolveMemberIdForUser } from '../utils/schemaHelper.js';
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
    const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || 'sacco_jwt_secret_key_2026_super_secure';
    const decoded = jwt.verify(token, secret);

    // Check if token has been blacklisted (e.g. after logout)
    const isBlacklisted = await redisGet(`blacklist:${token}`);
    if (isBlacklisted) {
      throw new UnauthorizedError('Token has been invalidated. Please log in again.');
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

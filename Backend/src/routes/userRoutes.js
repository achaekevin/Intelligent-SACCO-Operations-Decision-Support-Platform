import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { sequelize, User, Role, Permission, Branch } from '../models/index.js';
import { authenticate, authorize, tenantIsolation } from '../middlewares/auth.js';
import { auditLog } from '../middlewares/auditLog.js';
import validate from '../middlewares/validate.js';
import { createdResponse, successResponse, paginatedResponse, notFoundResponse, badRequestResponse } from '../utils/response.js';
import { ConflictError } from '../utils/errors.js';
import { ROLES } from '../constants/index.js';
import { getDbSchema, safeQuery, safeScalar, ensureGovernanceTables } from '../utils/schemaHelper.js';
import { generateSecureTempPassword } from '../utils/security.js';
import { redisSet, redisDel } from '../config/redis.js';
import tokenService from '../services/tokenService.js';
import authService from '../services/authService.js';
import emailService from '../services/emailService.js';
import logger from '../utils/logger.js';
import Joi from 'joi';

const deactivateUserSessions = async (userId, schema) => {
  if (schema.tables.has('user_sessions')) {
    await safeQuery(`UPDATE user_sessions SET is_active = 0 WHERE user_id = ? AND is_active = 1`, [userId]);
  }
  if (schema.tables.has('refresh_tokens')) {
    await safeQuery(`UPDATE refresh_tokens SET is_revoked = 1 WHERE user_id = ? AND is_revoked = 0`, [userId]);
  }
};

const writeUserSecurityAudit = async (actorId, action, entityId, oldValues, newValues, ip = '') => {
  try {
    await sequelize.query(
      `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, old_values, new_values, ip_address, created_at)
       VALUES (UUID(), ?, ?, 'users', ?, ?, ?, ?, NOW())`,
      {
        replacements: [
          actorId || null,
          action,
          entityId || null,
          oldValues ? JSON.stringify(oldValues) : null,
          newValues ? JSON.stringify(newValues) : null,
          String(ip || '').slice(0, 45),
        ],
      }
    );
  } catch (e) {
    logger.warn(`User security audit skipped (${action}): ${e.message}`);
  }
};

const createUserSchema = Joi.object({
  firstName:   Joi.string().trim().min(2).max(100).required(),
  lastName:    Joi.string().trim().min(2).max(100).required(),
  email:       Joi.string().trim().email().required(),
  phone:       Joi.string().trim().pattern(/^\+?[\d\s\-]{9,15}$/).required(),
  role:        Joi.string().valid(...Object.values(ROLES)).required(),
  branchId:    Joi.string().uuid().optional().allow(null, ''),
  password:    Joi.string().min(8).optional().allow(null, ''),
});

const updateUserSchema = Joi.object({
  firstName: Joi.string().min(2).max(100).optional(),
  lastName:  Joi.string().min(2).max(100).optional(),
  phone:     Joi.string().pattern(/^\+?[\d\s\-]{9,15}$/).optional(),
  role:      Joi.string().valid(...Object.values(ROLES)).optional(),
  branchId:  Joi.string().uuid().optional().allow(null),
  status:    Joi.string().valid('active', 'inactive', 'suspended').optional(),
});

const router = Router();
router.use(authenticate, tenantIsolation);

const admins = [ROLES.SACCO_ADMIN];

/**
 * @swagger
 * tags:
 *   name: Users
 *   description: Staff user management (create, update roles, suspend)
 */

/**
 * @swagger
 * /users:
 *   get:
 *     summary: List all staff users in the organization
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/', authorize(...admins), async (req, res, next) => {
  try {
    const page  = parseInt(req.query.page, 10)  || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      await ensureGovernanceTables();
      const params = [req.user.organizationId];
      let extra = '';
      if (req.query.role) { extra += ' AND u.role = ?'; params.push(req.query.role); }
      if (req.query.status) { extra += ' AND LOWER(u.status) = ?'; params.push(String(req.query.status).toLowerCase()); }
      if (req.query.branchId) { extra += ' AND u.branch_id = ?'; params.push(req.query.branchId); }
      const total = await safeScalar(`SELECT COUNT(*) AS total FROM users u WHERE u.organization_id = ? ${extra}`, params);
      const rows = await safeQuery(
        `SELECT u.id, u.email, u.username, u.first_name, u.last_name, u.phone, u.user_type, u.role, u.status, u.branch_id, u.last_login_at, u.created_at,
                b.name AS branch_name, b.code AS branch_code
         FROM users u LEFT JOIN branches b ON b.id = u.branch_id
         WHERE u.organization_id = ? ${extra}
         ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
        [...params, limit, (page - 1) * limit]
      );
      const mapped = rows.map((u) => ({
        id: u.id,
        firstName: u.first_name,
        lastName: u.last_name,
        email: u.email,
        phone: u.phone,
        role: u.role || (u.user_type === 'ADMIN' ? 'sacco_admin' : u.user_type === 'MEMBER' ? 'member' : 'loan_officer'),
        userType: u.user_type,
        status: String(u.status || 'ACTIVE').toLowerCase(),
        branchId: u.branch_id,
        branch: u.branch_name ? { id: u.branch_id, name: u.branch_name, code: u.branch_code } : null,
        lastLoginAt: u.last_login_at,
        createdAt: u.created_at,
      }));
      return paginatedResponse(res, { data: mapped, total, page, limit });
    }

    const where = { organizationId: req.user.organizationId };
    if (req.query.role)     where.role   = req.query.role;
    if (req.query.status)   where.status = req.query.status;
    if (req.query.branchId) where.branchId = req.query.branchId;

    const { count, rows } = await User.findAndCountAll({
      where, limit, offset: (page - 1) * limit,
      order: [['createdAt', 'DESC']],
      attributes: { exclude: ['password', 'emailVerificationToken', 'passwordResetToken', 'twoFactorSecret'] },
      include: [{ model: Branch, as: 'branch', attributes: ['id', 'name', 'code'] }],
    });
    return paginatedResponse(res, { data: rows, total: count, page, limit });
  } catch (err) { next(err); }
});

/**
 * @swagger
 * /users:
 *   post:
 *     summary: Create a staff user (manager, loan officer, accountant, etc.)
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [firstName, lastName, email, phone, role]
 *             properties:
 *               firstName: { type: string }
 *               lastName:  { type: string }
 *               email:     { type: string, format: email }
 *               phone:     { type: string }
 *               role:      { type: string, enum: [sacco_admin, manager, loan_officer, accountant] }
 *               branchId:  { type: string, format: uuid }
 */
router.post('/', authorize(...admins), validate(createUserSchema), auditLog('create', 'user'), async (req, res, next) => {
  try {
    const { firstName, lastName, email, phone, role, branchId, password } = req.body;
    const schema = await getDbSchema();

    if (schema.isSnakeCase) {
      await ensureGovernanceTables();
      const cleanEmail = String(email).trim().toLowerCase();
      const cleanUsername = cleanEmail.slice(0, 100);
      const existingRows = await safeQuery(
        `SELECT id FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1`,
        [cleanEmail, cleanUsername]
      );
      if (existingRows.length > 0) throw new ConflictError('A user with this email already exists.');

      const tempPassword = password || generateSecureTempPassword(12);
      const bcryptRounds = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12;
      const hash = await bcrypt.hash(tempPassword, bcryptRounds);
      const id = crypto.randomUUID();
      const userType = role === ROLES.SACCO_ADMIN ? 'ADMIN' : role === ROLES.MEMBER ? 'MEMBER' : 'STAFF';

      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id, req.user.organizationId, branchId || req.user.branchId || null,
            cleanUsername, cleanEmail, hash, firstName.trim(), lastName.trim(), phone.trim(), userType, role,
          ],
        }
      );

      const prevRevoked = await safeQuery(
        `SELECT user_id FROM revoked_users WHERE LOWER(email) = ?`,
        [cleanEmail]
      );
      for (const rev of prevRevoked) {
        if (rev?.user_id) {
          await redisDel(`revoked_user:${rev.user_id}`);
          await redisDel(`login_fail:${rev.user_id}`);
        }
      }
      await sequelize.query(
        `DELETE FROM revoked_users WHERE LOWER(email) = ?`,
        { replacements: [cleanEmail] }
      );

      logger.info(`Staff user created in sacco_db: ${cleanEmail} (${role}) by ${req.user.email}`);
      return createdResponse(res, {
        message: `Staff user ${firstName.trim()} ${lastName.trim()} (${role}) created.`,
        data: {
          id,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: cleanEmail,
          phone: phone.trim(),
          role,
          branchId: branchId || req.user.branchId,
          status: 'active',
          ...(!password ? { temporaryPassword: tempPassword } : {}),
        },
      });
    }

    const existing = await User.findOne({ where: { email: email.toLowerCase() } });
    if (existing) throw new ConflictError('A user with this email already exists.');

    const tempPassword = password || generateSecureTempPassword(12);

    // Find or create the role record
    const [roleRecord] = await Role.findOrCreate({
      where: { slug: role, organizationId: req.user.organizationId },
      defaults: { name: role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), slug: role, isSystem: true },
    });

    const user = await User.create({
      organizationId: req.user.organizationId,
      branchId: branchId || null,
      roleId: roleRecord.id,
      firstName, lastName, phone,
      email: email.toLowerCase(),
      password: tempPassword,
      role,
      isEmailVerified: false,
      mustChangePassword: true,
      status: 'active',
    });

    // Send welcome email with temp password
    emailService.sendWelcomeEmail(user, tempPassword).catch((e) =>
      logger.error('Welcome email failed:', e.message)
    );

    const safeUser = user.toSafeJSON();
    logger.info(`Staff user created: ${email} with role ${role} by ${req.user.email}`);
    return createdResponse(res, { message: `User created. Temporary password sent to ${email}.`, data: safeUser });
  } catch (err) { next(err); }
});

/**
 * @swagger
 * /users/{id}:
 *   get:
 *     summary: Get a staff user by ID
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/:id', authorize(...admins), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const [u] = await safeQuery(
        `SELECT u.id, u.organization_id AS organizationId, u.branch_id AS branchId, u.username, u.email,
                u.first_name AS firstName, u.last_name AS lastName, u.phone, u.user_type AS userType,
                u.role, u.status, u.mfa_enabled AS mfaEnabled, u.last_login_at AS lastLoginAt,
                u.created_at AS createdAt, u.updated_at AS updatedAt,
                b.name AS branchName, b.code AS branchCode
         FROM users u
         LEFT JOIN branches b ON b.id = u.branch_id
         WHERE u.id = ? AND u.organization_id = ? LIMIT 1`,
        [req.params.id, req.user.organizationId]
      );
      if (!u) return notFoundResponse(res, 'User not found.');
      return successResponse(res, {
        data: {
          id: u.id,
          organizationId: u.organizationId,
          branchId: u.branchId,
          username: u.username,
          email: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          phone: u.phone,
          userType: u.userType,
          role: u.role,
          status: String(u.status || 'ACTIVE').toLowerCase(),
          mfaEnabled: Boolean(Number(u.mfaEnabled)),
          lastLoginAt: u.lastLoginAt,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt,
          branch: u.branchId ? { id: u.branchId, name: u.branchName, code: u.branchCode } : null,
        },
      });
    }
    const user = await User.findOne({
      where: { id: req.params.id, organizationId: req.user.organizationId },
      attributes: { exclude: ['password', 'emailVerificationToken', 'passwordResetToken', 'twoFactorSecret'] },
      include: [
        { model: Role, as: 'roleData', include: [{ model: Permission, as: 'permissions', through: { attributes: [] } }] },
        { model: Branch, as: 'branch', attributes: ['id', 'name', 'code'] },
      ],
    });
    if (!user) return notFoundResponse(res, 'User not found.');
    return successResponse(res, { data: user });
  } catch (err) { next(err); }
});

/**
 * @swagger
 * /users/{id}:
 *   put:
 *     summary: Update a staff user (role, branch, status)
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 */
router.put('/:id', authorize(...admins), validate(updateUserSchema), auditLog('update', 'user'), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      await ensureGovernanceTables();
      const [u] = await safeQuery(`SELECT * FROM users WHERE id = ? AND organization_id = ? LIMIT 1`, [req.params.id, req.user.organizationId]);
      if (!u) return notFoundResponse(res, 'User not found.');
      const nextRole = req.body.role ?? u.role;
      const nextUserType = nextRole === ROLES.SACCO_ADMIN ? 'ADMIN' : nextRole === ROLES.MEMBER ? 'MEMBER' : 'STAFF';
      const nextStatus = req.body.status
        ? (req.body.status === 'active' ? 'ACTIVE' : req.body.status === 'suspended' ? 'LOCKED' : 'INACTIVE')
        : u.status;
      await sequelize.query(
        `UPDATE users SET first_name = ?, last_name = ?, phone = ?, role = ?, user_type = ?, branch_id = ?, status = ?, updated_at = NOW() WHERE id = ?`,
        {
          replacements: [
            req.body.firstName ?? u.first_name,
            req.body.lastName ?? u.last_name,
            req.body.phone ?? u.phone,
            nextRole,
            nextUserType,
            req.body.branchId !== undefined ? req.body.branchId : u.branch_id,
            nextStatus,
            u.id,
          ],
        }
      );
      if (nextStatus !== 'ACTIVE') {
        await deactivateUserSessions(u.id, schema);
      }
      if (nextRole !== u.role || nextStatus !== u.status || (req.body.branchId !== undefined && req.body.branchId !== u.branch_id)) {
        await writeUserSecurityAudit(
          req.user.id,
          'USER_ROLE_OR_STATUS_CHANGED',
          u.id,
          { role: u.role, status: u.status, branchId: u.branch_id },
          { role: nextRole, status: nextStatus, branchId: req.body.branchId !== undefined ? req.body.branchId : u.branch_id, email: u.email, organizationId: req.user.organizationId },
          req.ip
        );
      }
      return successResponse(res, { message: 'User updated.', data: { id: u.id, role: nextRole, status: String(nextStatus).toLowerCase() } });
    }
    const user = await User.findOne({ where: { id: req.params.id, organizationId: req.user.organizationId } });
    if (!user) return notFoundResponse(res, 'User not found.');
    await user.update(req.body);
    // Clear cached permissions if role changed
    if (req.body.role) await tokenService.clearCachedPermissions(user.id);
    return successResponse(res, { message: 'User updated.', data: user.toSafeJSON() });
  } catch (err) { next(err); }
});

/**
 * @swagger
 * /users/{id}/suspend:
 *   patch:
 *     summary: Suspend a staff user
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 */
router.patch('/:id/suspend', authorize(...admins), auditLog('update', 'user'), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      if (req.params.id === req.user.id) return badRequestResponse(res, 'You cannot suspend yourself.');
      const [target] = await safeQuery(`SELECT id, email, role, status FROM users WHERE id = ? AND organization_id = ? LIMIT 1`, [req.params.id, req.user.organizationId]);
      if (!target) return notFoundResponse(res, 'User not found.');
      await sequelize.query(`UPDATE users SET status = 'INACTIVE', updated_at = NOW() WHERE id = ? AND organization_id = ?`, {
        replacements: [req.params.id, req.user.organizationId],
      });
      await deactivateUserSessions(req.params.id, schema);
      await writeUserSecurityAudit(
        req.user.id,
        'STAFF_DEACTIVATED',
        target.id,
        { status: target.status, role: target.role },
        { status: 'INACTIVE', email: target.email, reason: req.body?.reason || 'Deactivated by administrator', organizationId: req.user.organizationId },
        req.ip
      );
      return successResponse(res, { message: 'User deactivated.' });
    }
    const user = await User.findOne({ where: { id: req.params.id, organizationId: req.user.organizationId } });
    if (!user) return notFoundResponse(res, 'User not found.');
    if (user.id === req.user.id) return badRequestResponse(res, 'You cannot suspend yourself.');
    await user.update({ status: 'suspended' });
    await tokenService.clearCachedPermissions(user.id);
    return successResponse(res, { message: 'User suspended.', data: user.toSafeJSON() });
  } catch (err) { next(err); }
});

/**
 * @swagger
 * /users/{id}/activate:
 *   patch:
 *     summary: Reactivate a suspended user
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 */
router.patch('/:id/activate', authorize(...admins), auditLog('update', 'user'), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      await ensureGovernanceTables();
      await sequelize.query(`UPDATE users SET status = 'ACTIVE', updated_at = NOW() WHERE id = ? AND organization_id = ?`, {
        replacements: [req.params.id, req.user.organizationId],
      });
      await sequelize.query(`DELETE FROM revoked_users WHERE user_id = ? AND organization_id = ?`, {
        replacements: [req.params.id, req.user.organizationId],
      });
      await redisDel(`revoked_user:${req.params.id}`);
      await redisDel(`login_fail:${req.params.id}`);
      await writeUserSecurityAudit(
        req.user.id,
        'STAFF_REACTIVATED',
        req.params.id,
        { status: 'INACTIVE' },
        { status: 'ACTIVE', organizationId: req.user.organizationId },
        req.ip
      );
      return successResponse(res, { message: 'User activated.' });
    }
    const user = await User.findOne({ where: { id: req.params.id, organizationId: req.user.organizationId } });
    if (!user) return notFoundResponse(res, 'User not found.');
    await user.update({ status: 'active', lockedUntil: null, loginAttempts: 0 });
    return successResponse(res, { message: 'User activated.', data: user.toSafeJSON() });
  } catch (err) { next(err); }
});

/**
 * @swagger
 * /users/{id}:
 *   delete:
 *     summary: Permanently delete a staff user and revoke all access
 *     tags: [Users]
 *     security: [{ bearerAuth: [] }]
 */
router.delete('/:id', authorize(ROLES.SACCO_ADMIN), auditLog('delete', 'user'), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      await ensureGovernanceTables();
      if (String(req.params.id) === String(req.user.id)) {
        return badRequestResponse(res, 'You cannot delete your own account.');
      }

      const [target] = await safeQuery(
        `SELECT id, organization_id, email, first_name, last_name FROM users WHERE id = ? AND organization_id = ? LIMIT 1`,
        [req.params.id, req.user.organizationId]
      );
      if (!target) return notFoundResponse(res, 'User not found.');

      const t = await sequelize.transaction();
      try {
        await sequelize.query(
          `INSERT INTO revoked_users (user_id, organization_id, email, reason, revoked_by, revoked_at)
           VALUES (?, ?, ?, 'DELETED_BY_ADMIN', ?, NOW())
           ON DUPLICATE KEY UPDATE reason = 'DELETED_BY_ADMIN', revoked_by = VALUES(revoked_by), revoked_at = NOW()`,
          { replacements: [target.id, target.organization_id, target.email, req.user.id], transaction: t }
        );
        if (schema.tables.has('refresh_tokens')) {
          await sequelize.query(`UPDATE refresh_tokens SET is_revoked = 1 WHERE user_id = ?`, {
            replacements: [target.id],
            transaction: t,
          });
        }
        if (schema.tables.has('user_sessions')) {
          await sequelize.query(`DELETE FROM user_sessions WHERE user_id = ?`, {
            replacements: [target.id],
            transaction: t,
          });
        }
        await sequelize.query(`DELETE FROM users WHERE id = ? AND organization_id = ?`, {
          replacements: [target.id, req.user.organizationId],
          transaction: t,
        });
        await t.commit();
      } catch (err) {
        await t.rollback();
        throw err;
      }

      await redisSet(`revoked_user:${target.id}`, { email: target.email, revokedAt: new Date().toISOString() }, 60 * 60 * 24 * 30);
      await tokenService.clearCachedPermissions(target.id);
      await writeUserSecurityAudit(
        req.user.id,
        'STAFF_PERMANENTLY_DELETED',
        target.id,
        { email: target.email },
        { revokedBy: req.user.id, email: target.email, organizationId: req.user.organizationId },
        req.ip
      );
      logger.info(`User ${target.email} (${target.id}) permanently deleted by ${req.user.email}`);
      return successResponse(res, { message: `User ${target.first_name || ''} ${target.last_name || ''} (${target.email}) permanently deleted and access revoked.`.trim() });
    }

    const user = await User.findOne({ where: { id: req.params.id, organizationId: req.user.organizationId } });
    if (!user) return notFoundResponse(res, 'User not found.');
    if (user.id === req.user.id) return badRequestResponse(res, 'You cannot delete yourself.');
    await user.destroy({ force: true });
    await redisSet(`revoked_user:${user.id}`, { email: user.email, revokedAt: new Date().toISOString() }, 60 * 60 * 24 * 30);
    await tokenService.clearCachedPermissions(user.id);
    return successResponse(res, { message: 'User permanently deleted.' });
  } catch (err) { next(err); }
});

router.get('/:id/sessions', authorize(ROLES.SACCO_ADMIN), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const [u] = await safeQuery(`SELECT id FROM users WHERE id = ? AND organization_id = ? LIMIT 1`, [req.params.id, req.user.organizationId]);
      if (!u) return notFoundResponse(res, 'User not found.');
    }
    const sessions = await authService.listSessions(req.params.id, null);
    return successResponse(res, { data: sessions });
  } catch (err) { next(err); }
});

router.delete('/:id/sessions/:sessionId', authorize(ROLES.SACCO_ADMIN), auditLog('session_revoke', 'users'), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const [u] = await safeQuery(`SELECT id, email FROM users WHERE id = ? AND organization_id = ? LIMIT 1`, [req.params.id, req.user.organizationId]);
      if (!u) return notFoundResponse(res, 'User not found.');
      const result = await authService.revokeSession(req.params.id, req.params.sessionId);
      await writeUserSecurityAudit(
        req.user.id,
        'STAFF_SESSION_REVOKED',
        req.params.id,
        null,
        { sessionId: req.params.sessionId, targetEmail: u.email, organizationId: req.user.organizationId },
        req.ip
      );
      return successResponse(res, { message: 'Session terminated by administrator.', data: result });
    }
    return successResponse(res, { message: 'Session terminated.' });
  } catch (err) { next(err); }
});

export default router;

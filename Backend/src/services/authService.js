import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { sequelize, User, Organization, Role, Permission } from '../models/index.js';
import authRepository from '../repositories/authRepository.js';
import tokenService from './tokenService.js';
import emailService from './emailService.js';
import { AppError, UnauthorizedError, ConflictError, NotFoundError } from '../utils/errors.js';
import { generateSecureToken } from '../utils/helpers.js';
import { getDbSchema, safeQuery, safeScalar, resolveMemberIdForUser, ensureGovernanceTables } from '../utils/schemaHelper.js';
import { generateTotpSecret, buildOtpAuthUri, verifyTotpCode } from '../utils/security.js';
import { redisGet, redisSet, redisDel } from '../config/redis.js';
import logger from '../utils/logger.js';

const recordLoginEvent = async ({ userId, email, status, ipAddress, reason = null }) => {
  try {
    const schema = await getDbSchema();
    const { v4: uuidv4 } = await import('uuid');
    if (schema.isSnakeCase) {
      let resolvedUserId = userId;
      if (!resolvedUserId || String(resolvedUserId).startsWith('demo-user-')) {
        const uRows = await safeQuery(`SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`, [email]);
        resolvedUserId = uRows[0]?.id || null;
      }
      if (resolvedUserId && schema.tables.has('login_history')) {
        await safeQuery(
          `INSERT INTO login_history (id, user_id, login_status, ip_address, failure_reason, created_at)
           VALUES (?, ?, ?, ?, ?, NOW())`,
          [uuidv4(), resolvedUserId, status, ipAddress || '', reason]
        );
      }
      if (schema.tables.has('audit_logs')) {
        let orgId = null;
        if (resolvedUserId) {
          const orgRows = await safeQuery(`SELECT organization_id FROM users WHERE id = ? LIMIT 1`, [resolvedUserId]);
          orgId = orgRows[0]?.organization_id || null;
        }
        await safeQuery(
          `INSERT INTO audit_logs (id, user_id, action, entity_name, new_values, ip_address, created_at)
           VALUES (?, ?, ?, 'auth', ?, ?, NOW())`,
          [uuidv4(), resolvedUserId, status === 'SUCCESS' ? 'login' : 'login_failed', JSON.stringify({ email, reason, organizationId: orgId }), ipAddress || '']
        );
      }
    }
  } catch {
    // Audit logging must not block login flow
  }
};

const LOCKOUT_DURATION_MS =
  (parseInt(process.env.LOCKOUT_DURATION_MINUTES) || 30) * 60 * 1000;
const MAX_ATTEMPTS = parseInt(process.env.MAX_LOGIN_ATTEMPTS) || 5;

class AuthService {
  /**
   * Register a new SACCO organization with a Super/SACCO Admin account
   */
  async registerOrganization({ orgName, orgCode, orgEmail, orgPhone, adminEmail, adminPassword, adminFirstName, adminLastName, adminPhone }) {
    const t = await sequelize.transaction();
    try {
      // 1. Check uniqueness
      const existingOrg = await Organization.findOne({ where: { [sequelize.Sequelize?.Op ? 'email' : 'email']: orgEmail }, transaction: t });
      if (existingOrg) throw new ConflictError('An organization with this email already exists.');

      const existingUser = await User.findOne({ where: { email: adminEmail }, transaction: t });
      if (existingUser) throw new ConflictError('A user with this email already exists.');

      // 2. Create organization
      const organization = await Organization.create({
        name: orgName, code: orgCode.toUpperCase(), email: orgEmail, phone: orgPhone,
      }, { transaction: t });

      // 3. Get or create sacco_admin role
      let [adminRole] = await Role.findOrCreate({
        where: { slug: 'sacco_admin', organizationId: organization.id },
        defaults: { name: 'SACCO Admin', slug: 'sacco_admin', isSystem: true, organizationId: organization.id },
        transaction: t,
      });

      // 4. Create admin user
      const verificationToken = generateSecureToken();
      const verificationExpiry = new Date(Date.now() + 48 * 60 * 60 * 1000);

      const user = await User.create({
        organizationId: organization.id,
        roleId: adminRole.id,
        firstName: adminFirstName,
        lastName: adminLastName,
        email: adminEmail.toLowerCase(),
        phone: adminPhone,
        password: adminPassword,
        role: 'sacco_admin',
        emailVerificationToken: verificationToken,
        emailVerificationExpires: verificationExpiry,
      }, { transaction: t });

      await t.commit();

      // 5. Send verification email (non-blocking)
      emailService.sendVerificationEmail(user, verificationToken).catch((e) =>
        logger.error('Verification email failed:', e.message)
      );

      logger.info(`New SACCO registered: ${organization.code} — Admin: ${user.email}`);
      return { organization, user: user.toSafeJSON() };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  /**
   * Authenticate a user and issue access + refresh tokens
   */
  async login({ email, password, otpCode, ipAddress, userAgent = '' }) {
    let user = null;
    const lowerEmail = (email || '').toLowerCase().trim();
    const schema = await getDbSchema();

    if (!schema.isSnakeCase) {
      try {
        user = await authRepository.findByEmail(lowerEmail);
      } catch (dbErr) {
        logger.warn(`DB login lookup notice: ${dbErr.message}`);
      }
    }

    if (!user) {
      if (schema.isSnakeCase) {
        const dbRows = await safeQuery(
          `SELECT id, organization_id, branch_id, email, password_hash, first_name, last_name, user_type, role, status, mfa_enabled, mfa_secret
           FROM users WHERE LOWER(email) = ? LIMIT 1`,
          [lowerEmail]
        );
        const dbU = dbRows[0];
        if (!dbU) {
          if (schema.tables.has('revoked_users')) {
            const revokedRows = await safeQuery(
              `SELECT user_id FROM revoked_users WHERE LOWER(email) = ? LIMIT 1`,
              [lowerEmail]
            );
            if (revokedRows.length > 0) {
              const revokedMsg = 'Your account has been permanently removed from this system. Access is denied.';
              await recordLoginEvent({ userId: null, email: lowerEmail, status: 'FAILED', ipAddress, reason: 'REVOKED_ACCOUNT' });
              throw new UnauthorizedError(revokedMsg, [{ field: 'email', code: 'ACCOUNT_REVOKED', message: revokedMsg }]);
            }
          }
          const msg = 'Incorrect email address. No account was found for that email.';
          await recordLoginEvent({ userId: null, email: lowerEmail, status: 'FAILED', ipAddress, reason: 'INVALID_EMAIL' });
          throw new UnauthorizedError(msg, [{ field: 'email', code: 'INVALID_EMAIL', message: msg }]);
        }

        const upperStatus = String(dbU.status || '').toUpperCase();
        if (upperStatus === 'INACTIVE' || upperStatus === 'PENDING') {
          throw new UnauthorizedError('Your account is inactive or pending approval. Contact your administrator.');
        }
        if (upperStatus === 'LOCKED') {
          throw new UnauthorizedError('Your account is locked due to failed login attempts. Reset your password or contact an administrator.');
        }

        const bcryptMatches = await bcrypt.compare(password || '', dbU.password_hash || '').catch(() => false);
        if (!bcryptMatches) {
          const failKey = `login_fail:${dbU.id}`;
          const prevFails = Number((await redisGet(failKey)) || 0);
          let attempts = prevFails + 1;
          if (!prevFails && schema.tables.has('login_history')) {
            const recentFails = Number(
              await safeScalar(
                `SELECT COUNT(*) AS val FROM login_history
                 WHERE user_id = ? AND login_status = 'FAILED'
                   AND created_at >= DATE_SUB(NOW(), INTERVAL 30 MINUTE)
                   AND created_at > COALESCE((SELECT MAX(created_at) FROM login_history WHERE user_id = ? AND login_status = 'SUCCESS'), '1970-01-01')`,
                [dbU.id, dbU.id]
              )
            );
            attempts = recentFails + 1;
          }
          await redisSet(failKey, attempts, 1800);
          await recordLoginEvent({ userId: dbU.id, email: lowerEmail, status: 'FAILED', ipAddress, reason: 'INVALID_PASSWORD' });

          if (attempts >= MAX_ATTEMPTS) {
            await safeQuery(`UPDATE users SET status = 'LOCKED', updated_at = NOW() WHERE id = ?`, [dbU.id]);
            throw new UnauthorizedError(
              `Incorrect password. Too many failed attempts. Account locked for security.`,
              [{ field: 'password', code: 'ACCOUNT_LOCKED', message: 'Account locked.' }]
            );
          }
          const passMsg = `Incorrect password. ${MAX_ATTEMPTS - attempts} attempt(s) remaining.`;
          throw new UnauthorizedError(passMsg, [{ field: 'password', code: 'INVALID_PASSWORD', message: passMsg }]);
        }

        // Enforce TOTP two-factor check if enabled on this account
        if (Number(dbU.mfa_enabled) === 1 && dbU.mfa_secret) {
          if (!otpCode) {
            return {
              mfaRequired: true,
              user: { id: dbU.id, email: lowerEmail, mfaEnabled: true },
            };
          }
          if (!verifyTotpCode(dbU.mfa_secret, otpCode)) {
            await recordLoginEvent({ userId: dbU.id, email: lowerEmail, status: 'FAILED', ipAddress, reason: 'INVALID_MFA_CODE' });
            throw new UnauthorizedError('Invalid two-factor authentication code.', [
              { field: 'otpCode', code: 'INVALID_MFA', message: 'Invalid verification code.' },
            ]);
          }
        }

        await redisDel(`login_fail:${dbU.id}`);
        const derivedRole = dbU.role || (dbU.user_type === 'ADMIN' ? 'sacco_admin' : dbU.user_type === 'MEMBER' ? 'member' : 'loan_officer');
        const resolvedMemberId = derivedRole === 'member'
          ? await resolveMemberIdForUser({ organizationId: dbU.organization_id, userId: dbU.id, email: lowerEmail })
          : null;
        const authUser = {
          id: dbU.id,
          email: lowerEmail,
          firstName: dbU.first_name || '',
          lastName: dbU.last_name || '',
          name: `${dbU.first_name || ''} ${dbU.last_name || ''}`.trim() || lowerEmail,
          role: derivedRole,
          organizationId: dbU.organization_id,
          branchId: dbU.branch_id,
          memberId: resolvedMemberId,
          mfaEnabled: Boolean(Number(dbU.mfa_enabled)),
          isEmailVerified: true,
          mustChangePassword: false,
        };

        const sessionId = crypto.randomUUID();
        if (schema.tables.has('user_sessions')) {
          await safeQuery(
            `INSERT INTO user_sessions (id, user_id, ip_address, user_agent, is_active, expires_at, created_at)
             VALUES (?, ?, ?, ?, 1, DATE_ADD(NOW(), INTERVAL 7 DAY), NOW())`,
            [sessionId, dbU.id, ipAddress || '', String(userAgent || '').slice(0, 500)]
          );
        }

        const accessToken = tokenService.generateAccessToken({ ...authUser, sid: sessionId }, ['all']);
        const refreshToken = generateSecureToken(40);
        const refreshHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

        if (schema.tables.has('refresh_tokens')) {
          await safeQuery(
            `INSERT INTO refresh_tokens (id, user_id, token, is_revoked, expires_at, created_at)
             VALUES (UUID(), ?, ?, 0, DATE_ADD(NOW(), INTERVAL 7 DAY), NOW())`,
            [dbU.id, refreshHash]
          );
        } else {
          await tokenService.generateRefreshToken(dbU.id, ipAddress);
        }

        await safeQuery(`UPDATE users SET last_login_at = NOW() WHERE id = ?`, [dbU.id]);
        await recordLoginEvent({ userId: dbU.id, email: lowerEmail, status: 'SUCCESS', ipAddress });
        return { accessToken, refreshToken, user: authUser };
      }

      const msg = 'Incorrect email address or password.';
      throw new UnauthorizedError(msg, [{ field: 'email', code: 'INVALID_CREDENTIALS', message: msg }]);
    }

    // Account lockout check
    if (user.isLocked && user.isLocked()) {
      const minutesLeft = Math.ceil((new Date(user.lockedUntil) - Date.now()) / 60000);
      const lockMsg = `Account locked. Try again in ${minutesLeft} minute(s).`;
      throw new UnauthorizedError(lockMsg, [
        { field: 'form', code: 'ACCOUNT_LOCKED', message: lockMsg },
      ]);
    }

    if (user.status === 'suspended') {
      const suspendedMsg = 'Your account has been suspended. Contact support.';
      throw new UnauthorizedError(suspendedMsg, [
        { field: 'form', code: 'ACCOUNT_SUSPENDED', message: suspendedMsg },
      ]);
    }

    if (user.status === 'inactive') {
      const inactiveMsg = 'Your account is inactive. Contact your administrator.';
      throw new UnauthorizedError(inactiveMsg, [
        { field: 'form', code: 'ACCOUNT_INACTIVE', message: inactiveMsg },
      ]);
    }

    // Password check (never skip verification when comparePassword is missing)
    const isValid = user.comparePassword
      ? await user.comparePassword(password)
      : await bcrypt.compare(password || '', user.password || '');
    if (!isValid) {
      const attempts = (user.loginAttempts || 0) + 1;
      if (attempts >= MAX_ATTEMPTS) {
        const lockUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
        if (authRepository.lockAccount) await authRepository.lockAccount(user.id, lockUntil);
        const lockMsg = `Incorrect password. Too many failed attempts. Account locked for ${process.env.LOCKOUT_DURATION_MINUTES || 30} minutes.`;
        throw new UnauthorizedError(lockMsg, [
          { field: 'password', code: 'ACCOUNT_LOCKED', message: lockMsg },
        ]);
      }
      if (authRepository.incrementLoginAttempts) await authRepository.incrementLoginAttempts(user.id);
      const passMsg = `Incorrect password. ${MAX_ATTEMPTS - attempts} attempt(s) remaining.`;
      throw new UnauthorizedError(passMsg, [
        { field: 'password', code: 'INVALID_PASSWORD', message: passMsg },
      ]);
    }

    // Extract permissions from role
    const permissions = (user.roleData?.permissions || []).map((p) => p.name);

    // Issue tokens
    const accessToken = tokenService.generateAccessToken(user, permissions);
    const refreshToken = await tokenService.generateRefreshToken(user.id, ipAddress);

    // Cache permissions
    await tokenService.cacheUserPermissions(user.id, permissions);

    // Update last login
    if (authRepository.updateLastLogin) await authRepository.updateLastLogin(user.id, ipAddress);

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        name: `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email,
        role: user.role,
        organizationId: user.organizationId,
        branchId: user.branchId,
        isEmailVerified: user.isEmailVerified,
        mustChangePassword: user.mustChangePassword,
      },
    };
  }

  /**
   * Logout — blacklist access token and revoke refresh token
   */
  async logout(userId, accessToken, refreshToken) {
    await ensureGovernanceTables().catch(() => {});
    const schema = await getDbSchema();
    const ops = [
      accessToken ? tokenService.blacklistAccessToken(accessToken) : Promise.resolve(),
      refreshToken ? tokenService.revokeRefreshToken(userId, refreshToken) : Promise.resolve(),
      tokenService.clearCachedPermissions(userId),
    ];

    if (schema.isSnakeCase) {
      if (accessToken && schema.tables.has('revoked_tokens')) {
        const tokenHash = crypto.createHash('sha256').update(String(accessToken)).digest('hex');
        const decoded = jwt.decode(accessToken);
        const expEpoch = decoded?.exp && Number(decoded.exp) > Math.floor(Date.now() / 1000)
          ? Number(decoded.exp)
          : Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
        ops.push(
          safeQuery(
            `INSERT IGNORE INTO revoked_tokens (token_hash, user_id, expires_at)
             VALUES (?, ?, FROM_UNIXTIME(?))`,
            [tokenHash, userId, expEpoch]
          )
        );
      }

      if (schema.tables.has('user_sessions')) {
        const decoded = accessToken ? jwt.decode(accessToken) : null;
        if (decoded?.sid) {
          ops.push(
            safeQuery(`UPDATE user_sessions SET is_active = 0 WHERE id = ? AND user_id = ?`, [decoded.sid, userId])
          );
        } else {
          ops.push(
            safeQuery(`UPDATE user_sessions SET is_active = 0 WHERE user_id = ? AND is_active = 1`, [userId])
          );
        }
      }

      if (schema.tables.has('refresh_tokens')) {
        if (refreshToken) {
          const hash = crypto.createHash('sha256').update(String(refreshToken)).digest('hex');
          ops.push(
            safeQuery(`UPDATE refresh_tokens SET is_revoked = 1 WHERE user_id = ? AND (token = ? OR token = ?)`, [userId, hash, refreshToken])
          );
        } else {
          ops.push(
            safeQuery(`UPDATE refresh_tokens SET is_revoked = 1 WHERE user_id = ? AND is_revoked = 0`, [userId])
          );
        }
      }
    }

    await Promise.all(ops);
  }

  /**
   * Rotate refresh token and issue new access token
   */
  async refreshAccessToken(userId, refreshToken, ipAddress) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase && schema.tables.has('refresh_tokens')) {
      const hash = crypto.createHash('sha256').update(String(refreshToken || '')).digest('hex');
      const [row] = await safeQuery(
        `SELECT * FROM refresh_tokens WHERE user_id = ? AND (token = ? OR token = ?) AND is_revoked = 0 AND expires_at > NOW() LIMIT 1`,
        [userId, hash, refreshToken]
      );
      if (!row) throw new UnauthorizedError('Invalid or expired refresh token. Please log in again.');

      const [dbU] = await safeQuery(
        `SELECT id, organization_id, branch_id, email, first_name, last_name, role, status FROM users WHERE id = ? LIMIT 1`,
        [userId]
      );
      if (!dbU || String(dbU.status).toUpperCase() !== 'ACTIVE') {
        throw new UnauthorizedError('User account is not active.');
      }

      const sessionId = crypto.randomUUID();
      if (schema.tables.has('user_sessions')) {
        await safeQuery(
          `INSERT INTO user_sessions (id, user_id, ip_address, user_agent, is_active, expires_at, created_at)
           VALUES (?, ?, ?, '', 1, DATE_ADD(NOW(), INTERVAL 7 DAY), NOW())`,
          [sessionId, dbU.id, ipAddress || '']
        );
      }

      const authUser = {
        id: dbU.id,
        email: dbU.email,
        firstName: dbU.first_name,
        lastName: dbU.last_name,
        role: dbU.role,
        organizationId: dbU.organization_id,
        branchId: dbU.branch_id,
        sid: sessionId,
      };
      const newAccessToken = tokenService.generateAccessToken(authUser, ['all']);
      const newRefreshToken = generateSecureToken(40);
      const newHash = crypto.createHash('sha256').update(newRefreshToken).digest('hex');

      await safeQuery(`UPDATE refresh_tokens SET is_revoked = 1 WHERE id = ?`, [row.id]);
      await safeQuery(
        `INSERT INTO refresh_tokens (id, user_id, token, is_revoked, expires_at, created_at)
         VALUES (UUID(), ?, ?, 0, DATE_ADD(NOW(), INTERVAL 7 DAY), NOW())`,
        [dbU.id, newHash]
      );
      return { accessToken: newAccessToken, refreshToken: newRefreshToken };
    }

    const stored = await tokenService.validateRefreshToken(userId, refreshToken);
    if (!stored) throw new UnauthorizedError('Invalid or expired refresh token. Please log in again.');

    const user = await authRepository.findWithPermissions(userId);
    if (!user || user.status !== 'active') throw new UnauthorizedError('User account is not active.');

    const permissions = (user.roleData?.permissions || []).map((p) => p.name);
    const newAccessToken = tokenService.generateAccessToken(user, permissions);
    const newRefreshToken = await tokenService.rotateRefreshToken(userId, refreshToken, ipAddress);

    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
  }

  async setupMfa(userId) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) throw new AppError('MFA setup requires v2 schema.', 400);
    const [u] = await safeQuery(`SELECT id, email, mfa_enabled FROM users WHERE id = ? LIMIT 1`, [userId]);
    if (!u) throw new NotFoundError('User not found.');
    const secret = generateTotpSecret(20);
    await sequelize.query(`UPDATE users SET mfa_secret = ?, updated_at = NOW() WHERE id = ?`, {
      replacements: [secret, userId],
    });
    const otpauthUrl = buildOtpAuthUri({ secret, email: u.email, issuer: 'Imara SACCO' });
    return { secret, otpauthUrl, mfaEnabled: Boolean(Number(u.mfa_enabled)) };
  }

  async enableMfa(userId, code) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) throw new AppError('MFA requires v2 schema.', 400);
    const [u] = await safeQuery(`SELECT id, mfa_secret FROM users WHERE id = ? LIMIT 1`, [userId]);
    if (!u || !u.mfa_secret) throw new AppError('Initiate MFA setup first before verifying a code.', 400);
    if (!verifyTotpCode(u.mfa_secret, code)) {
      throw new AppError('Invalid authentication code. Ensure device time is synced.', 400);
    }
    await sequelize.query(`UPDATE users SET mfa_enabled = 1, updated_at = NOW() WHERE id = ?`, {
      replacements: [userId],
    });
    return { mfaEnabled: true };
  }

  async disableMfa(userId, currentPassword, code = null) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) throw new AppError('MFA requires v2 schema.', 400);
    const [u] = await safeQuery(`SELECT id, password_hash, mfa_secret, mfa_enabled FROM users WHERE id = ? LIMIT 1`, [userId]);
    if (!u) throw new NotFoundError('User not found.');
    const pwdOk = await bcrypt.compare(currentPassword || '', u.password_hash || '');
    if (!pwdOk) throw new UnauthorizedError('Current password is incorrect.');
    if (Number(u.mfa_enabled) === 1 && u.mfa_secret && code && !verifyTotpCode(u.mfa_secret, code)) {
      throw new AppError('Invalid verification code.', 400);
    }
    await sequelize.query(`UPDATE users SET mfa_enabled = 0, mfa_secret = NULL, updated_at = NOW() WHERE id = ?`, {
      replacements: [userId],
    });
    return { mfaEnabled: false };
  }

  /**
   * Verify email with token
   */
  async verifyEmail(token) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      throw new AppError('Email verification tokens are managed during account activation on this deployment.', 400);
    }
    const user = await authRepository.findByEmailVerificationToken(token);
    if (!user) throw new AppError('Invalid or expired verification token.', 400);

    await user.update({
      isEmailVerified: true,
      emailVerifiedAt: new Date(),
      emailVerificationToken: null,
      emailVerificationExpires: null,
    });
    return user.toSafeJSON();
  }

  /**
   * Send password reset email
   */
  async forgotPassword(email) {
    const lowerEmail = String(email || '').trim().toLowerCase();
    if (!lowerEmail) return;

    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const [u] = await safeQuery(
        `SELECT id, email, first_name, status FROM users WHERE LOWER(email) = ? LIMIT 1`,
        [lowerEmail]
      );
      if (!u || String(u.status).toUpperCase() === 'INACTIVE') return;

      const resetToken = generateSecureToken();
      const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');

      await sequelize.query(`UPDATE password_resets SET is_used = 1 WHERE LOWER(email) = ? AND is_used = 0`, {
        replacements: [lowerEmail],
      });
      await sequelize.query(
        `INSERT INTO password_resets (id, email, token, is_used, expires_at, created_at)
         VALUES (UUID(), ?, ?, 0, DATE_ADD(NOW(), INTERVAL 2 HOUR), NOW())`,
        { replacements: [lowerEmail, tokenHash] }
      );

      if (process.env.SMTP_HOST) {
        await emailService
          .sendPasswordResetEmail({ email: u.email, firstName: u.first_name || 'Member' }, resetToken)
          .catch((e) => logger.warn(`Password reset email delivery notice: ${e.message}`));
      } else {
        logger.info(`Password reset token created in password_resets for ${lowerEmail} (SMTP_HOST not configured).`);
      }
      return;
    }

    const user = await authRepository.findByEmail(lowerEmail);
    if (!user) return; // Never reveal if email exists

    const resetToken = generateSecureToken();
    const resetExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000);

    await user.update({ passwordResetToken: resetToken, passwordResetExpires: resetExpiry });
    await emailService.sendPasswordResetEmail(user, resetToken);
    logger.info(`Password reset token issued for: ${email}`);
  }

  /**
   * Reset password using token
   */
  async resetPassword(token, newPassword) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const tokenHash = crypto.createHash('sha256').update(String(token || '')).digest('hex');
      const [resetRow] = await safeQuery(
        `SELECT * FROM password_resets
         WHERE (token = ? OR token = ?) AND is_used = 0 AND expires_at > NOW()
         ORDER BY created_at DESC LIMIT 1`,
        [tokenHash, token]
      );
      if (!resetRow) throw new AppError('Invalid or expired password reset token.', 400);

      const [u] = await safeQuery(
        `SELECT id, email, first_name, last_name, role, organization_id FROM users WHERE LOWER(email) = ? LIMIT 1`,
        [String(resetRow.email).toLowerCase()]
      );
      if (!u) throw new NotFoundError('Account associated with reset token not found.');

      const bcryptRounds = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12;
      const hash = await bcrypt.hash(newPassword, bcryptRounds);

      const t = await sequelize.transaction();
      try {
        await sequelize.query(
          `UPDATE users
           SET password_hash = ?, status = CASE WHEN status = 'LOCKED' THEN 'ACTIVE' ELSE status END, updated_at = NOW()
           WHERE id = ?`,
          { replacements: [hash, u.id], transaction: t }
        );
        await sequelize.query(
          `UPDATE password_resets SET is_used = 1 WHERE id = ?`,
          { replacements: [resetRow.id], transaction: t }
        );
        await sequelize.query(
          `UPDATE refresh_tokens SET is_revoked = 1 WHERE user_id = ?`,
          { replacements: [u.id], transaction: t }
        );
        await t.commit();
      } catch (err) {
        await t.rollback();
        throw err;
      }

      await redisDel(`login_fail:${u.id}`);
      await tokenService.clearCachedPermissions(u.id);
      return { id: u.id, email: u.email, firstName: u.first_name, lastName: u.last_name, role: u.role };
    }

    const user = await authRepository.findByPasswordResetToken(token);
    if (!user) throw new AppError('Invalid or expired password reset token.', 400);

    await user.update({
      password: newPassword,
      passwordResetToken: null,
      passwordResetExpires: null,
      loginAttempts: 0,
      lockedUntil: null,
    });
    await tokenService.clearCachedPermissions(user.id);
    return user.toSafeJSON();
  }

  /**
   * Change password (requires current password)
   */
  async changePassword(userId, currentPassword, newPassword) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const [u] = await safeQuery(`SELECT id, password_hash FROM users WHERE id = ? LIMIT 1`, [userId]);
      if (!u) throw new NotFoundError('User not found.');
      const isValid = await bcrypt.compare(currentPassword || '', u.password_hash || '');
      if (!isValid) throw new UnauthorizedError('Current password is incorrect.');

      const bcryptRounds = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12;
      const hash = await bcrypt.hash(newPassword, bcryptRounds);
      await sequelize.query(`UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?`, {
        replacements: [hash, userId],
      });
      await tokenService.clearCachedPermissions(userId);
      return;
    }

    const user = await User.findByPk(userId);
    if (!user) throw new NotFoundError('User not found.');

    const isValid = await user.comparePassword(currentPassword);
    if (!isValid) throw new UnauthorizedError('Current password is incorrect.');

    await user.update({ password: newPassword, mustChangePassword: false });
    await tokenService.clearCachedPermissions(userId);
  }

  /**
   * Resend verification email
   */
  async resendVerificationEmail(userId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const [u] = await safeQuery(`SELECT id, email, status FROM users WHERE id = ? LIMIT 1`, [userId]);
      if (!u) throw new NotFoundError('User not found.');
      throw new AppError('Email verification is already handled at account activation on this deployment.', 400);
    }
    const user = await User.findByPk(userId);
    if (!user) throw new NotFoundError('User not found.');
    if (user.isEmailVerified) throw new AppError('Email is already verified.', 400);

    const token = generateSecureToken();
    await user.update({
      emailVerificationToken: token,
      emailVerificationExpires: new Date(Date.now() + 48 * 60 * 60 * 1000),
    });
    await emailService.sendVerificationEmail(user, token);
  }

  async listSessions(userId, currentSid = null) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase || !schema.tables.has('user_sessions')) {
      return [];
    }
    const rows = await safeQuery(
      `SELECT id, user_id AS userId, ip_address AS ipAddress, user_agent AS userAgent,
              is_active AS isActive, expires_at AS expiresAt, created_at AS createdAt
       FROM user_sessions
       WHERE user_id = ? AND is_active = 1 AND expires_at > NOW()
       ORDER BY created_at DESC
       LIMIT 30`,
      [userId]
    );
    return rows.map((r) => ({
      ...r,
      isActive: Boolean(Number(r.isActive)),
      isCurrent: Boolean(currentSid && String(r.id) === String(currentSid)),
    }));
  }

  async revokeSession(userId, sessionId) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase || !schema.tables.has('user_sessions')) {
      return { revoked: false };
    }
    const [existing] = await safeQuery(
      `SELECT id FROM user_sessions WHERE id = ? AND user_id = ? LIMIT 1`,
      [sessionId, userId]
    );
    if (!existing) throw new NotFoundError('Session not found.');
    await safeQuery(
      `UPDATE user_sessions SET is_active = 0 WHERE id = ? AND user_id = ?`,
      [sessionId, userId]
    );
    return { id: sessionId, revoked: true };
  }

  async revokeOtherSessions(userId, currentSid) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase || !schema.tables.has('user_sessions')) {
      return { revokedCount: 0 };
    }
    if (currentSid) {
      const [res] = await sequelize.query(
        `UPDATE user_sessions SET is_active = 0 WHERE user_id = ? AND id != ? AND is_active = 1`,
        { replacements: [userId, currentSid] }
      );
      return { revokedCount: Number(res?.affectedRows || 0) };
    }
    const [res] = await sequelize.query(
      `UPDATE user_sessions SET is_active = 0 WHERE user_id = ? AND is_active = 1`,
      { replacements: [userId] }
    );
    return { revokedCount: Number(res?.affectedRows || 0) };
  }
}

export default new AuthService();

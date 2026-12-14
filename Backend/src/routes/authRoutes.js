import { Router } from 'express';
import authController from '../controllers/authController.js';
import { authenticate } from '../middlewares/auth.js';
import validate from '../middlewares/validate.js';
import { auditLog } from '../middlewares/auditLog.js';
import authRateLimiter from '../middlewares/rateLimit.js';
import { ForbiddenError } from '../utils/errors.js';
import { honeypotGuard } from '../utils/security.js';
import {
  loginSchema, forgotPasswordSchema,
  resetPasswordSchema, changePasswordSchema, verifyEmailSchema,
  mfaCodeSchema, mfaDisableSchema,
} from '../validators/authValidator.js';

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Authentication and account management
 */

/**
 * @swagger
 * /auth/register:
 *   post:
 *     summary: Register a new SACCO organization (Disabled for public self-service)
 *     tags: [Auth]
 *     responses:
 *       403: { description: Public SACCO registration is disabled }
 */
router.post('/register', (req, res, next) =>
  next(new ForbiddenError('Public SACCO registration is disabled. New organizations must be provisioned by an administrator.'))
);

/**
 * @swagger
 * /auth/login:
 *   post:
 *     summary: Login with email and password
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, format: email }
 *               password: { type: string }
 *     responses:
 *       200: { description: Login successful, returns access + refresh tokens }
 *       401: { description: Invalid credentials or account locked }
 */
router.post('/login', authRateLimiter, honeypotGuard(['_gotcha', 'companyWebsite']), validate(loginSchema), auditLog('login', 'auth'), authController.login);

/**
 * @swagger
 * /auth/logout:
 *   post:
 *     summary: Logout and invalidate tokens
 *     tags: [Auth]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Logged out successfully }
 */
router.post('/logout', authenticate, auditLog('logout', 'auth'), authController.logout);

/**
 * @swagger
 * /auth/refresh:
 *   post:
 *     summary: Refresh access token using refresh token
 *     tags: [Auth]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               userId: { type: string, format: uuid }
 *               refreshToken: { type: string }
 *     responses:
 *       200: { description: New access token issued }
 *       401: { description: Invalid refresh token }
 */
router.post('/refresh', authRateLimiter, authController.refresh);

/**
 * @swagger
 * /auth/verify-email:
 *   post:
 *     summary: Verify email with token from email link
 *     tags: [Auth]
 */
router.post('/verify-email', authRateLimiter, validate(verifyEmailSchema), authController.verifyEmail);

/**
 * @swagger
 * /auth/resend-verification:
 *   post:
 *     summary: Resend email verification link
 *     tags: [Auth]
 *     security: [{ bearerAuth: [] }]
 */
router.post('/resend-verification', authenticate, authController.resendVerification);

/**
 * @swagger
 * /auth/forgot-password:
 *   post:
 *     summary: Request password reset email
 *     tags: [Auth]
 */
router.post('/forgot-password', authRateLimiter, honeypotGuard(['_gotcha', 'companyWebsite']), validate(forgotPasswordSchema), authController.forgotPassword);

/**
 * @swagger
 * /auth/reset-password:
 *   post:
 *     summary: Reset password with token
 *     tags: [Auth]
 */
router.post('/reset-password', authRateLimiter, validate(resetPasswordSchema), authController.resetPassword);

/**
 * @swagger
 * /auth/change-password:
 *   post:
 *     summary: Change password (requires authentication)
 *     tags: [Auth]
 *     security: [{ bearerAuth: [] }]
 */
router.post('/change-password', authenticate, validate(changePasswordSchema), auditLog('password_change', 'auth'), authController.changePassword);

/**
 * @swagger
 * /auth/me:
 *   get:
 *     summary: Get current authenticated user profile
 *     tags: [Auth]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/me', authenticate, authController.me);

router.post('/mfa/setup', authenticate, authController.setupMfa);
router.post('/mfa/enable', authenticate, validate(mfaCodeSchema), auditLog('mfa_enable', 'auth'), authController.enableMfa);
router.post('/mfa/disable', authenticate, validate(mfaDisableSchema), auditLog('mfa_disable', 'auth'), authController.disableMfa);

router.get('/sessions', authenticate, authController.listSessions);
router.post('/sessions/revoke-others', authenticate, auditLog('session_revoke', 'auth'), authController.revokeOtherSessions);
router.delete('/sessions/:sessionId', authenticate, auditLog('session_revoke', 'auth'), authController.revokeSession);

export default router;

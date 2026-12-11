import { Router } from 'express';
import crypto from 'crypto';
import Joi from 'joi';
import { authenticate, authorize, tenantIsolation } from '../middlewares/auth.js';
import validate from '../middlewares/validate.js';
import { auditLog } from '../middlewares/auditLog.js';
import { requireIdempotency } from '../middlewares/idempotency.js';
import { resolveOrganizationId, resolveMemberIdForUser, safeQuery } from '../utils/schemaHelper.js';
import { ForbiddenError } from '../utils/errors.js';
import mpesaService from '../services/mpesaService.js';
import { successResponse, createdResponse, notFoundResponse, paginatedResponse } from '../utils/response.js';
import { ROLES } from '../constants/index.js';
import logger from '../utils/logger.js';

const router = Router();

const stkPushSchema = Joi.object({
  phoneNumber: Joi.string().pattern(/^(254|\+254|0)[17][0-9]{8}$/).required(),
  amount: Joi.number().positive().max(500000).required(),
  accountRef: Joi.string().min(2).max(100).required(),
  description: Joi.string().max(200).optional(),
});

const b2cSchema = Joi.object({
  phoneNumber: Joi.string().pattern(/^(254|\+254|0)[17][0-9]{8}$/).required(),
  amount: Joi.number().positive().max(500000).required(),
  remarks: Joi.string().min(2).max(200).required(),
  occasion: Joi.string().max(100).optional().allow('', null),
});

const reconcileMpesaSchema = Joi.object({
  accountReference: Joi.string().min(2).max(100).optional().allow('', null),
});

function verifyWebhookSecret(req) {
  const expected = process.env.MPESA_CALLBACK_SECRET;
  if (!expected) return true;
  const provided = String(req.headers['x-mpesa-signature'] || req.query.token || '');
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.post(
  '/stk-push',
  authenticate,
  tenantIsolation,
  authorize(ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.ACCOUNTANT, ROLES.MEMBER),
  requireIdempotency('mpesa_stk_push'),
  validate(stkPushSchema),
  auditLog('create', 'mpesa_stk_push'),
  async (req, res, next) => {
    try {
      const { phoneNumber, amount, accountRef, description } = req.body;
      const stkResponse = await mpesaService.stkPush({
        organizationId: req.user.organizationId,
        phoneNumber,
        amount,
        accountRef,
        description,
      });

      return createdResponse(res, {
        message: 'STK Push sent. Check your phone to complete payment.',
        data: { checkoutRequestId: stkResponse.CheckoutRequestID },
      });
    } catch (err) { next(err); }
  }
);

router.post('/callback', async (req, res, next) => {
  try {
    if (!verifyWebhookSecret(req)) {
      return next(new ForbiddenError('Invalid M-Pesa webhook signature.'));
    }
    const orgId = await resolveOrganizationId(req.headers['x-organization-id'] || null);
    await mpesaService.handleCallback(orgId, req.body);
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (err) {
    logger.error('M-Pesa callback error:', err.message);
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
});

router.post('/c2b/validation', async (req, res, next) => {
  try {
    if (!verifyWebhookSecret(req)) {
      return next(new ForbiddenError('Invalid M-Pesa webhook signature.'));
    }
    const orgId = await resolveOrganizationId(req.headers['x-organization-id'] || null);
    const result = await mpesaService.validateC2B(orgId, req.body);
    return res.json(result);
  } catch (err) {
    logger.error('M-Pesa C2B validation error:', err.message);
    return res.json({ ResultCode: 'C2B00016', ResultDesc: 'Validation Error' });
  }
});

router.post('/c2b/confirmation', async (req, res, next) => {
  try {
    if (!verifyWebhookSecret(req)) {
      return next(new ForbiddenError('Invalid M-Pesa webhook signature.'));
    }
    const orgId = await resolveOrganizationId(req.headers['x-organization-id'] || null);
    await mpesaService.handleC2BConfirmation(orgId, req.body);
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (err) {
    logger.error('M-Pesa C2B confirmation error:', err.message);
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
});

router.get('/status/:checkoutRequestId', authenticate, tenantIsolation, async (req, res, next) => {
  try {
    const skipGateway = req.query.localOnly === 'true';
    const record = await mpesaService.getStatus(req.user.organizationId, req.params.checkoutRequestId, { skipGateway });
    if (!record) return notFoundResponse(res, 'Transaction not found.');

    if ((req.user.role || '').toLowerCase() === ROLES.MEMBER) {
      const memberId = await resolveMemberIdForUser({
        organizationId: req.user.organizationId,
        userId: req.user.id,
        email: req.user.email,
        memberId: req.user.memberId,
      });
      const recPhone = String(record.phone_number || record.phoneNumber || '').replace(/\D/g, '').slice(-9);
      const userPhone = String(req.user.phone || '').replace(/\D/g, '').slice(-9);
      let ownsTx = Boolean(recPhone && userPhone && recPhone === userPhone);

      if (!ownsTx && memberId) {
        const ownedContacts = await safeQuery(
          `SELECT contact_value FROM member_contacts WHERE member_id = ?`,
          [memberId]
        );
        if (ownedContacts.some((c) => recPhone && String(c.contact_value || '').replace(/\D/g, '').slice(-9) === recPhone)) {
          ownsTx = true;
        }
        const ref = String(record.account_reference || record.accountReference || '').trim().toUpperCase();
        if (!ownsTx && ref) {
          const [ownedRef] = await safeQuery(
            `SELECT 1 AS ok FROM members m
             LEFT JOIN savings_accounts sa ON sa.member_id = m.id
             LEFT JOIN loans l ON l.member_id = m.id
             WHERE m.id = ? AND (UPPER(m.member_number) = ? OR UPPER(sa.account_number) = ? OR UPPER(l.loan_number) = ?)
             LIMIT 1`,
            [memberId, ref, ref, ref]
          );
          if (ownedRef?.ok) ownsTx = true;
        }
      }

      if (!ownsTx) {
        return next(new ForbiddenError('You do not have permission to view this M-Pesa transaction.'));
      }
    }

    return successResponse(res, { data: record });
  } catch (err) { next(err); }
});

router.get(
  '/transactions',
  authenticate,
  tenantIsolation,
  authorize(ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.ACCOUNTANT),
  async (req, res, next) => {
    try {
      const { rows, count, page, limit } = await mpesaService.listTransactions(req.user.organizationId, req.query);
      return paginatedResponse(res, { data: rows, total: count, page, limit });
    } catch (err) { next(err); }
  }
);

router.post(
  '/b2c',
  authenticate,
  tenantIsolation,
  authorize(ROLES.SACCO_ADMIN, ROLES.ACCOUNTANT),
  requireIdempotency('mpesa_b2c'),
  validate(b2cSchema),
  auditLog('disburse', 'mpesa_b2c'),
  async (req, res, next) => {
    try {
      const { phoneNumber, amount, remarks, occasion } = req.body;
      const result = await mpesaService.b2cPayment({ phoneNumber, amount, remarks, occasion });
      return createdResponse(res, { message: 'B2C payment initiated.', data: result });
    } catch (err) { next(err); }
  }
);

router.patch(
  '/transactions/:id/reconcile',
  authenticate,
  tenantIsolation,
  authorize(ROLES.SACCO_ADMIN, ROLES.ACCOUNTANT),
  validate(reconcileMpesaSchema),
  auditLog('reconcile', 'mpesa_transaction'),
  async (req, res, next) => {
    try {
      const result = await mpesaService.reconcileManual(req.user.organizationId, req.params.id, {
        accountReference: req.body.accountReference,
        processedBy: req.user.id,
      });
      return successResponse(res, { message: 'M-Pesa transaction reconciled to ledger.', data: result });
    } catch (err) { next(err); }
  }
);

export default router;

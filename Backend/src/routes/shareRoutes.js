import { Router } from 'express';
import Joi from 'joi';
import { authenticate, authorize, tenantIsolation, requireSelfOrRoles } from '../middlewares/auth.js';
import validate from '../middlewares/validate.js';
import { auditLog } from '../middlewares/auditLog.js';
import { requireIdempotency } from '../middlewares/idempotency.js';
import { ROLES } from '../constants/index.js';
import { resolveMemberIdForUser } from '../utils/schemaHelper.js';
import { successResponse, createdResponse } from '../utils/response.js';
import shareService from '../services/shareService.js';

const router = Router();
router.use(authenticate, tenantIsolation);

const financeStaff = [ROLES.SACCO_ADMIN, ROLES.ACCOUNTANT, ROLES.MANAGER, ROLES.LOAN_OFFICER];
const equityManagers = [ROLES.SACCO_ADMIN, ROLES.ACCOUNTANT, ROLES.MANAGER];

const contributeSchema = Joi.object({
  memberId: Joi.string().uuid().optional(),
  amount: Joi.number().positive().max(100000000).required(),
  paymentMethod: Joi.string().valid('cash', 'mpesa', 'bank_transfer', 'cheque', 'savings_transfer', 'savings', 'CASH', 'MPESA', 'BANK_TRANSFER', 'CHEQUE', 'SAVINGS_TRANSFER', 'SAVINGS').default('CASH'),
  externalReference: Joi.string().max(100).optional().allow('', null),
  description: Joi.string().max(500).optional().allow('', null),
});

const transferSchema = Joi.object({
  fromMemberId: Joi.string().uuid().required(),
  toMemberId: Joi.string().uuid().required(),
  amount: Joi.number().positive().max(100000000).required(),
  reason: Joi.string().min(5).max(500).required(),
  approvalRequestId: Joi.string().uuid().optional().allow(null, ''),
});

const adjustSchema = Joi.object({
  memberId: Joi.string().uuid().required(),
  amountDelta: Joi.number().not(0).min(-100000000).max(100000000).required(),
  reason: Joi.string().min(5).max(500).required(),
});

router.get('/accounts', authorize(...financeStaff), async (req, res, next) => {
  try {
    const accounts = await shareService.listAccounts(req.user.organizationId, req.query);
    return successResponse(res, { data: accounts });
  } catch (err) { next(err); }
});

router.get('/transactions', authorize(...financeStaff), async (req, res, next) => {
  try {
    const transactions = await shareService.listTransactions(req.user.organizationId, req.query);
    return successResponse(res, { data: transactions });
  } catch (err) { next(err); }
});

router.get('/my', authorize(ROLES.MEMBER), async (req, res, next) => {
  try {
    const memberId = await resolveMemberIdForUser({
      organizationId: req.user.organizationId,
      userId: req.user.id,
      email: req.user.email,
      memberId: req.user.memberId,
    });
    const data = await shareService.getMyShares(memberId, req.user.organizationId);
    return successResponse(res, { data });
  } catch (err) { next(err); }
});

router.get('/:memberId/statement', requireSelfOrRoles(financeStaff, 'memberId'), async (req, res, next) => {
  try {
    const targetId = req.user.role === 'member' ? req.ownedMemberId : req.params.memberId;
    const data = await shareService.getShareStatement(targetId, req.user.organizationId);
    return successResponse(res, { data });
  } catch (err) { next(err); }
});

router.post(
  '/contribute',
  authorize(...equityManagers, ROLES.MEMBER),
  requireIdempotency('share_contribute'),
  validate(contributeSchema),
  auditLog('create', 'share_contribution'),
  async (req, res, next) => {
    try {
      let targetMemberId = req.body.memberId;
      if (String(req.user.role).toLowerCase() === ROLES.MEMBER) {
        targetMemberId = await resolveMemberIdForUser({
          organizationId: req.user.organizationId,
          userId: req.user.id,
          email: req.user.email,
          memberId: req.user.memberId,
        });
      }
      if (!targetMemberId) {
        return res.status(400).json({ success: false, message: 'memberId is required.' });
      }
      const data = await shareService.contribute(req.user.organizationId, req.user.branchId, {
        ...req.body,
        memberId: targetMemberId,
        processedBy: req.user.id,
      });
      return createdResponse(res, { message: 'Share capital contribution recorded.', data });
    } catch (err) { next(err); }
  }
);

router.post(
  '/transfer',
  authorize(...equityManagers),
  requireIdempotency('share_transfer'),
  validate(transferSchema),
  auditLog('transfer', 'share_account'),
  async (req, res, next) => {
    try {
      const result = await shareService.transferShares(req.user.organizationId, {
        ...req.body,
        initiatedBy: req.user,
      });
      if (result.requiresApproval) {
        return res.status(202).json({
          success: true,
          requiresApproval: true,
          message: 'Share transfer submitted for secondary authorization (maker-checker).',
          data: result.approvalRequest,
        });
      }
      return successResponse(res, { message: 'Share capital transfer executed.', data: result });
    } catch (err) { next(err); }
  }
);

router.post(
  '/adjust',
  authorize(ROLES.SACCO_ADMIN, ROLES.ACCOUNTANT),
  requireIdempotency('share_adjust'),
  validate(adjustSchema),
  auditLog('adjust', 'share_account'),
  async (req, res, next) => {
    try {
      const data = await shareService.adjustShares(req.user.organizationId, {
        ...req.body,
        authorizedBy: req.user.id,
      });
      return successResponse(res, { message: 'Share capital adjustment recorded.', data });
    } catch (err) { next(err); }
  }
);

export default router;

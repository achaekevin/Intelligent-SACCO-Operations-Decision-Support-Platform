import { Router } from 'express';
import auditLogController from '../controllers/auditLogController.js';
import { authenticate, authorize, tenantIsolation } from '../middlewares/auth.js';
import { forbiddenResponse } from '../utils/response.js';
import { ROLES } from '../constants/index.js';

const router = Router();
router.use(authenticate, tenantIsolation);

const auditAdmins = [ROLES.SACCO_ADMIN];
const blockAuditMutation = (req, res) =>
  forbiddenResponse(res, 'Audit logs are immutable and cannot be modified or deleted.');

/**
 * @swagger
 * tags:
 *   name: Audit
 *   description: Immutable audit trail of all system actions
 */

/**
 * @swagger
 * /audit-logs:
 *   get:
 *     summary: List audit log entries with filters
 *     tags: [Audit]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: page,      schema: { type: integer } }
 *       - { in: query, name: limit,     schema: { type: integer } }
 *       - { in: query, name: userId,    schema: { type: string, format: uuid } }
 *       - { in: query, name: action,    schema: { type: string } }
 *       - { in: query, name: module,    schema: { type: string } }
 *       - { in: query, name: startDate, schema: { type: string, format: date } }
 *       - { in: query, name: endDate,   schema: { type: string, format: date } }
 */
router.get('/financial', (req, res, next) => { req.query.financialOnly = 'true'; next(); }, authorize(ROLES.SACCO_ADMIN, ROLES.ACCOUNTANT), auditLogController.list);
router.get('/security-events', authorize(...auditAdmins), auditLogController.listSecurityEvents);
router.get('/export',          authorize(...auditAdmins), auditLogController.exportCsv);
router.get('/',                   authorize(...auditAdmins), auditLogController.list);
router.get('/user/:userId',       authorize(...auditAdmins), auditLogController.getByUser);
router.get('/:id',                authorize(...auditAdmins), auditLogController.getById);

router.put('/*', blockAuditMutation);
router.patch('/*', blockAuditMutation);
router.delete('/*', blockAuditMutation);

export default router;

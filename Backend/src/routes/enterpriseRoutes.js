import { Router } from 'express';
import * as enterpriseCtrl from '../controllers/enterpriseSuiteController.js';
import { authenticate, authorize, tenantIsolation } from '../middlewares/auth.js';
import validate from '../middlewares/validate.js';
import { sanitizeTextFields } from '../utils/security.js';
import {
  evaluateEligibilitySchema,
  signEnterpriseDocumentSchema,
  resolveAlertSchema,
  processApprovalSchema,
  processBatchApprovalSchema,
  createEnterpriseMessageSchema,
  createEnterpriseProductSchema,
  createRuleSchema,
  createWorkflowSchema,
} from '../validators/operationsValidator.js';
import { ROLES } from '../constants/index.js';

const router = Router();
router.use(authenticate, tenantIsolation);

const admins = [ROLES.SACCO_ADMIN];
const managers = [ROLES.SACCO_ADMIN, ROLES.MANAGER];
const loanTeam = [
  ROLES.SACCO_ADMIN,
  'admin',
  'system_admin',
  'super_admin',
  ROLES.MANAGER,
  'branch_manager',
  ROLES.LOAN_OFFICER,
  'credit_officer',
];
const financeManagers = [ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.ACCOUNTANT];
const allStaff = [ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.LOAN_OFFICER, ROLES.ACCOUNTANT];

// 1. Eligibility Engine
router.post('/loans/evaluate-eligibility', authorize(...loanTeam), validate(evaluateEligibilitySchema), enterpriseCtrl.evaluateLoanEligibility);

// 2. Workflows
router.get('/workflows', authorize(...managers, ROLES.LOAN_OFFICER), enterpriseCtrl.getWorkflows);
router.post('/workflows', authorize(...admins), validate(createWorkflowSchema), sanitizeTextFields(['name']), enterpriseCtrl.createWorkflow);
router.get('/workflows/pending', authorize(...managers, ROLES.LOAN_OFFICER), enterpriseCtrl.getPendingWorkflows);

// 3. Rules & Compliance (Admin configuration)
router.get('/rules', authorize(...admins), enterpriseCtrl.getRules);
router.post('/rules', authorize(...admins), validate(createRuleSchema), sanitizeTextFields(['name', 'description']), enterpriseCtrl.createRule);
router.patch('/rules/:id/toggle', authorize(...admins), enterpriseCtrl.toggleRule);
router.get('/rules/compliance-summary', authorize(...admins, ROLES.MANAGER), enterpriseCtrl.getComplianceSummary);

// 4. Digital Documents
router.get('/documents/member/:memberId', authorize(...allStaff), enterpriseCtrl.getMemberDocuments);
router.post('/documents/sign', authorize(...allStaff), validate(signEnterpriseDocumentSchema), enterpriseCtrl.signDocument);

// 5. Member Timeline
router.get('/members/:memberId/timeline', authorize(...loanTeam), enterpriseCtrl.getMemberTimeline);

// 6. Financial Health
router.get('/dashboard/financial-health', authorize(...financeManagers), enterpriseCtrl.getFinancialHealth);

// 7. Smart Alerts
router.get('/smart-alerts', authorize(...managers), enterpriseCtrl.getSmartAlerts);
router.post('/smart-alerts/resolve', authorize(...managers), validate(resolveAlertSchema), sanitizeTextFields(['note']), enterpriseCtrl.resolveSmartAlert);

// 8. Fraud Detection
router.get('/fraud-alerts', authorize(...managers), enterpriseCtrl.getFraudFlags);

// 9. Central Approvals
router.get('/approvals/central', authorize(...managers), enterpriseCtrl.getCentralApprovals);
router.post('/approvals/process', authorize(...managers), validate(processApprovalSchema), sanitizeTextFields(['notes']), enterpriseCtrl.processCentralApproval);
router.post('/approvals/process-batch', authorize(...managers), validate(processBatchApprovalSchema), sanitizeTextFields(['notes']), enterpriseCtrl.processBatchApprovals);

// 10. Dynamic Product Builder
router.get('/products', authorize(...allStaff), enterpriseCtrl.getProducts);
router.post('/products', authorize(...admins), validate(createEnterpriseProductSchema), sanitizeTextFields(['name', 'description']), enterpriseCtrl.createProduct);

// 12. Process Automation (Admin only)
router.get('/automation/jobs', authorize(...admins), enterpriseCtrl.getAutomationJobs);
router.post('/automation/jobs/:jobId/run', authorize(...admins), enterpriseCtrl.triggerAutomationJob);

// 13. Internal Messaging
router.get('/messages', authorize(...allStaff), enterpriseCtrl.getInternalMessages);
router.post('/messages', authorize(...allStaff), validate(createEnterpriseMessageSchema), sanitizeTextFields(['text']), enterpriseCtrl.sendInternalMessage);

// 14. Analytics Center
router.get('/analytics/overview', authorize(...financeManagers), enterpriseCtrl.getAnalyticsOverview);

export default router;

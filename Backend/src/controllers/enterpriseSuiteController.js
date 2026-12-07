import { LoanEligibilityEngine } from '../services/LoanEligibilityEngine.js';
import { WorkflowEngine } from '../services/WorkflowEngine.js';
import { RuleEngine } from '../services/RuleEngine.js';
import { DocumentWorkflowService } from '../services/DocumentWorkflowService.js';
import { MemberTimelineService } from '../services/MemberTimelineService.js';
import { FinancialHealthService } from '../services/FinancialHealthService.js';
import { SmartAlertService } from '../services/SmartAlertService.js';
import { FraudDetectionEngine } from '../services/FraudDetectionEngine.js';
import { CentralApprovalService } from '../services/CentralApprovalService.js';
import { ProductBuilderService } from '../services/ProductBuilderService.js';
import { ProcessAutomationEngine } from '../services/ProcessAutomationEngine.js';
import { AnalyticsService } from '../services/AnalyticsService.js';
import { InternalMessagingService } from '../services/InternalMessagingService.js';
import { getDbSchema, safeScalar } from '../utils/schemaHelper.js';
import { ForbiddenError } from '../utils/errors.js';
import { Member } from '../models/index.js';

async function assertEnterpriseMemberInOrg(memberId, organizationId) {
  if (!memberId || !organizationId) throw new ForbiddenError('Invalid tenant or member scope.');
  const schema = await getDbSchema();
  if (schema.isSnakeCase) {
    const found = await safeScalar(
      `SELECT id AS total FROM members WHERE id = ? AND organization_id = ? LIMIT 1`,
      [memberId, organizationId]
    );
    if (!found) throw new ForbiddenError('Member not found in your organization.');
    return;
  }
  const found = await Member.findOne({ where: { id: memberId, organizationId }, attributes: ['id'] });
  if (!found) throw new ForbiddenError('Member not found in your organization.');
}

export const evaluateLoanEligibility = async (req, res, next) => {
  try {
    const requestedMemberId = req.user.role === 'member' ? req.user.memberId : req.body.memberId;
    const { requestedAmount = 0, loanProductId, monthlyIncome } = req.body;
    const result = await LoanEligibilityEngine.evaluateEligibility({
      memberId: requestedMemberId,
      organizationId: req.user.organizationId,
      requestedAmount: parseFloat(requestedAmount || 0),
      loanProductId,
      monthlyIncome: monthlyIncome ? parseFloat(monthlyIncome) : undefined,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const getWorkflows = (req, res) => {
  res.json({ success: true, data: WorkflowEngine.getWorkflows() });
};

export const createWorkflow = (req, res) => {
  const wf = WorkflowEngine.createWorkflow(req.body);
  res.status(201).json({ success: true, data: wf });
};

export const getPendingWorkflows = (req, res) => {
  const { role } = req.query;
  res.json({ success: true, data: WorkflowEngine.getPendingInstances(role) });
};

export const getRules = (req, res) => {
  res.json({ success: true, data: RuleEngine.getRules() });
};

export const createRule = (req, res) => {
  const rule = RuleEngine.createRule(req.body);
  res.status(201).json({ success: true, data: rule });
};

export const toggleRule = (req, res) => {
  const rule = RuleEngine.toggleRule(req.params.id);
  res.json({ success: true, data: rule });
};

export const getComplianceSummary = async (req, res, next) => {
  try {
    const data = await RuleEngine.getComplianceSummary(req.user?.organizationId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const getMemberDocuments = async (req, res, next) => {
  try {
    await assertEnterpriseMemberInOrg(req.params.memberId, req.user?.organizationId);
    const docs = DocumentWorkflowService.getMemberDocuments(req.params.memberId, req.user?.organizationId);
    res.json({ success: true, data: docs });
  } catch (err) {
    next(err);
  }
};

export const signDocument = (req, res) => {
  const { docId } = req.body;
  const signerName = req.user?.name || `${req.user?.firstName || ''} ${req.user?.lastName || ''}`.trim() || req.user?.email || 'Authenticated Staff';
  const signerId = req.user?.id;
  const doc = DocumentWorkflowService.signDocument(docId, signerName, signerId, req.user?.organizationId);
  res.json({ success: true, data: doc });
};

export const getMemberTimeline = async (req, res, next) => {
  try {
    await assertEnterpriseMemberInOrg(req.params.memberId, req.user?.organizationId);
    const data = await MemberTimelineService.getMemberTimeline(req.params.memberId, req.user?.organizationId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const getFinancialHealth = async (req, res, next) => {
  try {
    const data = await FinancialHealthService.getFinancialHealthOverview(req.user?.organizationId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const getSmartAlerts = async (req, res, next) => {
  try {
    const { severity, status } = req.query;
    const data = await SmartAlertService.getAlerts({
      severity,
      status,
      organizationId: req.user?.organizationId,
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const resolveSmartAlert = (req, res) => {
  const { alertId, note } = req.body;
  const alert = SmartAlertService.resolveAlert(alertId, note);
  res.json({ success: true, data: alert });
};

export const getFraudFlags = async (req, res, next) => {
  try {
    const data = await FraudDetectionEngine.getFraudFlags(req.user?.organizationId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const getCentralApprovals = async (req, res, next) => {
  try {
    const { category } = req.query;
    const data = await CentralApprovalService.getPendingApprovals(req.user?.organizationId, category);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const processCentralApproval = async (req, res, next) => {
  try {
    const { approvalId, action, notes } = req.body;
    const result = await CentralApprovalService.processAction(approvalId, action, notes, req.user);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const processBatchApprovals = async (req, res, next) => {
  try {
    const { approvalIds, action, notes } = req.body;
    const result = await CentralApprovalService.processBatch(approvalIds, action, notes, req.user);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const getProducts = (req, res) => {
  const { type } = req.query;
  res.json({ success: true, data: ProductBuilderService.getProducts(type, req.user?.organizationId) });
};

export const createProduct = (req, res) => {
  const prod = ProductBuilderService.createProduct(req.body, req.user?.organizationId);
  res.status(201).json({ success: true, data: prod });
};

export const getAutomationJobs = (req, res) => {
  res.json({ success: true, data: ProcessAutomationEngine.getJobs(), logs: ProcessAutomationEngine.getLogs() });
};

export const triggerAutomationJob = async (req, res, next) => {
  try {
    const result = await ProcessAutomationEngine.runJob(req.params.jobId, req.user?.organizationId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const getAnalyticsOverview = async (req, res, next) => {
  try {
    const data = await AnalyticsService.getAnalyticsOverview(req.user?.organizationId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const getInternalMessages = (req, res) => {
  const { entityType, entityId } = req.query;
  res.json({ success: true, data: InternalMessagingService.getMessagesForEntity(entityType, entityId, req.user?.organizationId) });
};

export const sendInternalMessage = (req, res) => {
  const msg = InternalMessagingService.sendMessage({
    ...req.body,
    senderRole: req.user?.role,
    senderName: req.user?.name || req.user?.email,
    organizationId: req.user?.organizationId,
  });
  res.status(201).json({ success: true, data: msg });
};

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
import { getDbSchema, safeScalar, resolveMemberIdForUser } from '../utils/schemaHelper.js';
import { ForbiddenError, BadRequestError } from '../utils/errors.js';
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
    let requestedMemberId = req.body.memberId ? String(req.body.memberId).trim() : '';
    if (req.user.role === 'member') {
      requestedMemberId = await resolveMemberIdForUser({
        organizationId: req.user.organizationId,
        userId: req.user.id,
        email: req.user.email,
        memberId: req.user.memberId,
      });
    }
    if (!requestedMemberId) {
      throw new BadRequestError('Please select a member before running eligibility assessment.');
    }

    const { requestedAmount = 0, loanProductId, monthlyIncome } = req.body;
    const parsedRequested = Number(requestedAmount);
    const hasIncome = monthlyIncome !== undefined && monthlyIncome !== null && monthlyIncome !== '';
    const parsedIncome = hasIncome ? Number(monthlyIncome) : undefined;

    const result = await LoanEligibilityEngine.evaluateEligibility({
      memberId: requestedMemberId,
      organizationId: req.user.organizationId,
      requestedAmount: Number.isFinite(parsedRequested) ? parsedRequested : 0,
      loanProductId: loanProductId ? String(loanProductId).trim() : undefined,
      monthlyIncome: parsedIncome !== undefined && Number.isFinite(parsedIncome) ? parsedIncome : undefined,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const getWorkflows = async (req, res, next) => {
  try {
    const data = await WorkflowEngine.getWorkflows();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const createWorkflow = async (req, res, next) => {
  try {
    const wf = await WorkflowEngine.createWorkflow(req.body);
    res.status(201).json({ success: true, data: wf });
  } catch (err) {
    next(err);
  }
};

export const getPendingWorkflows = async (req, res, next) => {
  try {
    const { role } = req.query;
    const data = await WorkflowEngine.getPendingInstances(role);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const getRules = async (req, res, next) => {
  try {
    const data = await RuleEngine.getRules();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const createRule = async (req, res, next) => {
  try {
    const rule = await RuleEngine.createRule(req.body);
    res.status(201).json({ success: true, data: rule });
  } catch (err) {
    next(err);
  }
};

export const toggleRule = async (req, res, next) => {
  try {
    const rule = await RuleEngine.toggleRule(req.params.id);
    res.json({ success: true, data: rule });
  } catch (err) {
    next(err);
  }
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
    const requestedId = req.params.memberId;
    const isStaffCaller = ['sacco_admin', 'manager', 'loan_officer', 'accountant'].includes(req.user?.role);
    const staffSelfView = isStaffCaller && String(requestedId) === String(req.user?.id);
    if (!staffSelfView) {
      await assertEnterpriseMemberInOrg(requestedId, req.user?.organizationId);
    }
    const docs = await DocumentWorkflowService.getMemberDocuments(requestedId, req.user?.organizationId, staffSelfView);
    res.json({ success: true, data: docs });
  } catch (err) {
    next(err);
  }
};

export const signDocument = async (req, res, next) => {
  try {
    const { docId } = req.body;
    const signerName = req.user?.name || `${req.user?.firstName || ''} ${req.user?.lastName || ''}`.trim() || req.user?.email || 'Authenticated Staff';
    const signerId = req.user?.id;
    const doc = await DocumentWorkflowService.signDocument(docId, signerName, signerId, req.user?.organizationId);
    res.json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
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

export const resolveSmartAlert = async (req, res, next) => {
  try {
    const { alertId, note } = req.body;
    const alert = await SmartAlertService.resolveAlert(alertId, note, req.user?.organizationId);
    res.json({ success: true, data: alert });
  } catch (err) {
    next(err);
  }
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

export const getProducts = async (req, res, next) => {
  try {
    const { type } = req.query;
    const data = await ProductBuilderService.getProducts(type, req.user?.organizationId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const createProduct = async (req, res, next) => {
  try {
    const prod = await ProductBuilderService.createProduct(req.body, req.user?.organizationId);
    res.status(201).json({ success: true, data: prod });
  } catch (err) {
    next(err);
  }
};

export const getAutomationJobs = async (req, res, next) => {
  try {
    const logs = await ProcessAutomationEngine.getLogs(req.user?.organizationId);
    res.json({ success: true, data: ProcessAutomationEngine.getJobs(), logs });
  } catch (err) {
    next(err);
  }
};

export const triggerAutomationJob = async (req, res, next) => {
  try {
    const result = await ProcessAutomationEngine.runJob(req.params.jobId, req.user?.organizationId, req.user?.id);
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

export const getInternalMessages = async (req, res, next) => {
  try {
    const { entityType, entityId } = req.query;
    const data = await InternalMessagingService.getMessagesForEntity(entityType, entityId, req.user?.organizationId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const sendInternalMessage = async (req, res, next) => {
  try {
    const msg = await InternalMessagingService.sendMessage({
      ...req.body,
      senderId: req.user?.id,
      senderRole: req.user?.role,
      senderName: req.user?.name || req.user?.email,
      organizationId: req.user?.organizationId,
    });
    res.status(201).json({ success: true, data: msg });
  } catch (err) {
    next(err);
  }
};

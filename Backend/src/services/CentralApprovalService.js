import approvalService from './approvalService.js';
import { getDbSchema, safeQuery, resolveOrganizationId } from '../utils/schemaHelper.js';

// Central Approval Center Service (backed by live approval_requests table)
export class CentralApprovalService {
  static async getPendingApprovals(organizationId = null, categoryFilter = null) {
    const schema = await getDbSchema();
    const orgId = await resolveOrganizationId(organizationId);
    if (!schema.isSnakeCase || !orgId) return [];

    const rows = await safeQuery(
      `SELECT ar.*, b.name AS branchName
       FROM approval_requests ar
       LEFT JOIN branches b ON b.id = ar.branch_id
       WHERE ar.organization_id = ? AND ar.decision = 'PENDING'
       ORDER BY ar.created_at DESC`,
      [orgId]
    );

    const mapCategory = (reqType) => {
      if (reqType === 'LOAN_APPROVAL' || reqType === 'LOAN_RESTRUCTURE') return 'LOANS';
      if (reqType === 'HIGH_VALUE_WITHDRAWAL') return 'WITHDRAWALS';
      if (reqType === 'TRANSACTION_REVERSAL' || reqType === 'JOURNAL_REVERSAL' || reqType === 'PERIOD_CLOSE') return 'EXPENSES';
      return 'BRANCH_REQUESTS';
    };

    const list = rows.map((r) => ({
      id: r.id,
      category: mapCategory(r.request_type),
      requestType: r.request_type,
      referenceNo: r.reference_no,
      title: r.title,
      applicantName: r.maker_name || 'Staff Initiator',
      branch: r.branchName || 'Headquarters Branch',
      requestedAmount: parseFloat(r.amount || 0),
      currentStep: 'Checker Authorization',
      submittedAt: r.created_at,
      priority: parseFloat(r.amount || 0) >= 100000 ? 'HIGH' : 'NORMAL',
      details: typeof r.metadata === 'object' && r.metadata !== null ? r.metadata : {},
    }));

    if (categoryFilter && categoryFilter !== 'ALL') {
      return list.filter((a) => a.category === categoryFilter);
    }
    return list;
  }

  static async processAction(approvalId, action, notes, checkerUser) {
    const decision = String(action || '').toUpperCase() === 'REJECTED' ? 'REJECTED' : 'APPROVED';
    return approvalService.decideRequest({
      requestId: approvalId,
      decision,
      notes,
      checker: checkerUser,
    });
  }

  static async processBatch(approvalIds, action, notes, checkerUser) {
    const results = [];
    for (const id of approvalIds || []) {
      try {
        const res = await this.processAction(id, action, notes, checkerUser);
        results.push(res);
      } catch {
        // Skip items failing validation/maker-checker individually
      }
    }
    return results;
  }
}

export default CentralApprovalService;

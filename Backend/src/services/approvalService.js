import { v4 as uuidv4 } from 'uuid';
import {
  ensureGovernanceTables,
  resolveOrganizationId,
  safeQuery,
  assertMakerChecker,
} from '../utils/schemaHelper.js';
import { ForbiddenError, NotFoundError, AppError } from '../utils/errors.js';
import { ROLES } from '../constants/index.js';

export const REQUEST_TYPES = {
  LOAN_APPROVAL: 'LOAN_APPROVAL',
  HIGH_VALUE_WITHDRAWAL: 'HIGH_VALUE_WITHDRAWAL',
  TRANSACTION_REVERSAL: 'TRANSACTION_REVERSAL',
  JOURNAL_REVERSAL: 'JOURNAL_REVERSAL',
  LOAN_RESTRUCTURE: 'LOAN_RESTRUCTURE',
  PERIOD_CLOSE: 'PERIOD_CLOSE',
};

const DEFAULT_LIMITS = {
  high_value_withdrawal_limit: 100000,
  manager_loan_approval_limit: 2000000,
};

class ApprovalService {
  async getThreshold(organizationId, key) {
    const orgId = await resolveOrganizationId(organizationId);
    const rows = await safeQuery(
      `SELECT setting_value FROM organization_settings WHERE organization_id = ? AND setting_key = ? LIMIT 1`,
      [orgId, key]
    );
    const val = parseFloat(rows[0]?.setting_value);
    return Number.isFinite(val) ? val : DEFAULT_LIMITS[key];
  }

  async createRequest({
    organizationId,
    branchId = null,
    requestType,
    entityId = null,
    referenceNo,
    amount = 0,
    title,
    reason = '',
    maker,
    metadata = {},
  }) {
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const id = uuidv4();

    await safeQuery(
      `INSERT INTO approval_requests (
         id, organization_id, branch_id, request_type, entity_id, reference_no,
         amount, title, reason, maker_id, maker_name, maker_role, decision, metadata, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, NOW())`,
      [
        id,
        orgId,
        branchId,
        requestType,
        entityId,
        referenceNo || `REQ-${Date.now().toString().slice(-6)}`,
        parseFloat(amount || 0),
        title,
        reason,
        maker.id,
        maker.name || maker.email,
        maker.role,
        JSON.stringify(metadata || {}),
      ]
    );

    const created = await safeQuery(`SELECT * FROM approval_requests WHERE id = ? LIMIT 1`, [id]);
    return created[0];
  }

  async listRequests(organizationId, { decision = null, requestType = null } = {}) {
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);

    if (!requestType || requestType.toUpperCase() === REQUEST_TYPES.LOAN_APPROVAL || requestType.toUpperCase() === 'ALL') {
      const openApps = await safeQuery(
        `SELECT a.id, a.member_id, a.application_number, a.applied_amount, a.duration_months, a.purpose,
                a.status, COALESCE(a.intake_channel, 'STAFF_ASSISTED') AS intake_channel, a.applicant_details, a.applied_at,
                m.branch_id, m.member_number, m.first_name, m.last_name, m.user_id, m.id_number, m.tax_number,
                p.name AS product_name
         FROM loan_applications a
         JOIN members m ON m.id = a.member_id
         LEFT JOIN loan_products p ON p.id = a.product_id
         WHERE m.organization_id = ?
           AND a.status IN ('SUBMITTED', 'VERIFIED')
           AND NOT EXISTS (
             SELECT 1 FROM approval_requests ar
             WHERE ar.entity_id = a.id AND ar.request_type = 'LOAN_APPROVAL' AND ar.decision = 'PENDING'
           )`,
        [orgId]
      );
      for (const app of openApps) {
        let parsedDetails = {};
        try {
          parsedDetails = typeof app.applicant_details === 'string'
            ? JSON.parse(app.applicant_details)
            : (app.applicant_details || {});
        } catch {
          parsedDetails = {};
        }
        const memberName = `${app.first_name || ''} ${app.last_name || ''}`.trim();
        await this.createRequest({
          organizationId: orgId,
          branchId: app.branch_id || null,
          requestType: REQUEST_TYPES.LOAN_APPROVAL,
          entityId: app.id,
          referenceNo: app.application_number,
          amount: parseFloat(app.applied_amount || 0),
          title: `Loan Application: ${app.application_number} (${memberName || app.member_number})`,
          reason: app.purpose || 'Member loan application awaiting review',
          maker: {
            id: app.user_id || app.member_id,
            name: memberName || app.member_number,
            role: app.intake_channel === 'MEMBER_PORTAL' ? 'member' : 'staff',
          },
          metadata: {
            memberId: app.member_id,
            memberNumber: app.member_number,
            memberName,
            nationalId: parsedDetails?.nationalId || app.id_number || null,
            kraPin: parsedDetails?.kraPin || app.tax_number || null,
            productName: app.product_name || 'Loan Facility',
            termMonths: app.duration_months,
            intakeChannel: app.intake_channel,
          },
        });
      }
    }

    const conditions = ['organization_id = ?'];
    const params = [orgId];

    if (decision && decision !== 'ALL') {
      conditions.push('decision = ?');
      params.push(decision.toUpperCase());
    }
    if (requestType && requestType !== 'ALL') {
      conditions.push('request_type = ?');
      params.push(requestType.toUpperCase());
    }

    return safeQuery(
      `SELECT * FROM approval_requests WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT 100`,
      params
    );
  }

  async getById(id, organizationId) {
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const rows = await safeQuery(
      `SELECT * FROM approval_requests WHERE id = ? AND organization_id = ? LIMIT 1`,
      [id, orgId]
    );
    if (!rows[0]) throw new NotFoundError('Approval request not found.');
    return rows[0];
  }

  async decideRequest({ id, organizationId, checker, decision, decisionNotes = '' }) {
    const reqRow = await this.getById(id, organizationId);
    if (reqRow.decision !== 'PENDING') {
      throw new AppError(`Approval request already ${reqRow.decision.toLowerCase()}.`, 400);
    }

    const normalizedDecision = String(decision || '').toUpperCase();
    if (!['APPROVED', 'REJECTED', 'RETURNED'].includes(normalizedDecision)) {
      throw new AppError('Decision must be APPROVED, REJECTED, or RETURNED.', 400);
    }
    if (['REJECTED', 'RETURNED'].includes(normalizedDecision) && !String(decisionNotes).trim()) {
      throw new AppError('A reason / decision note is required when rejecting or returning a request.', 400);
    }

    // Strict Maker-Checker: applies even to Administrators
    assertMakerChecker(reqRow.maker_id, checker.id, 'approve or reject your own financial request');

    // Authority limit check for Manager role
    if (
      normalizedDecision === 'APPROVED' &&
      checker.role === ROLES.MANAGER &&
      [REQUEST_TYPES.LOAN_APPROVAL, REQUEST_TYPES.LOAN_RESTRUCTURE].includes(reqRow.request_type)
    ) {
      const limit = await this.getThreshold(organizationId, 'manager_loan_approval_limit');
      if (parseFloat(reqRow.amount || 0) > limit) {
        throw new ForbiddenError(
          `Request amount KES ${parseFloat(reqRow.amount).toLocaleString()} exceeds Manager approval limit (KES ${limit.toLocaleString()}). Escalate to Administrator.`
        );
      }
    }

    await safeQuery(
      `UPDATE approval_requests
       SET decision = ?, decision_notes = ?, checker_id = ?, checker_name = ?, checker_role = ?, decided_at = NOW()
       WHERE id = ?`,
      [
        normalizedDecision,
        decisionNotes,
        checker.id,
        checker.name || checker.email,
        checker.role,
        id,
      ]
    );

    // Execute side-effect across workflow states
    if (reqRow.request_type === REQUEST_TYPES.LOAN_APPROVAL && reqRow.entity_id) {
      if (normalizedDecision === 'APPROVED') {
        await safeQuery(
          `UPDATE loan_applications
           SET status = 'APPROVED', approved_at = NOW(), approved_by = ?, decision_notes = COALESCE(?, decision_notes)
           WHERE id = ? AND status IN ('SUBMITTED', 'VERIFIED', 'DEFERRED')`,
          [checker.id, decisionNotes || null, reqRow.entity_id]
        );
      } else if (normalizedDecision === 'REJECTED') {
        await safeQuery(
          `UPDATE loan_applications
           SET status = 'REJECTED', approved_by = ?, decision_notes = ?, rejected_reason = ?
           WHERE id = ? AND status IN ('DRAFT', 'SUBMITTED', 'VERIFIED', 'DEFERRED', 'RETURNED', 'APPROVED')`,
          [checker.id, decisionNotes || null, decisionNotes || null, reqRow.entity_id]
        );
      } else if (normalizedDecision === 'RETURNED') {
        await safeQuery(
          `UPDATE loan_applications
           SET status = 'RETURNED', decision_notes = ?
           WHERE id = ? AND status IN ('SUBMITTED', 'VERIFIED', 'DEFERRED')`,
          [decisionNotes || 'Returned for clarification / document update.', reqRow.entity_id]
        );
      }
    } else if (normalizedDecision === 'APPROVED') {
      await this._executeApprovedAction(reqRow, checker);
    }

    const updated = await safeQuery(`SELECT * FROM approval_requests WHERE id = ? LIMIT 1`, [id]);
    return updated[0];
  }

  async _executeApprovedAction(reqRow, checker) {
    let meta = {};
    try {
      meta = typeof reqRow.metadata === 'string' ? JSON.parse(reqRow.metadata) : (reqRow.metadata || {});
    } catch {
      meta = {};
    }

    if (reqRow.request_type === REQUEST_TYPES.LOAN_RESTRUCTURE && reqRow.entity_id) {
      const termMonths = parseInt(meta.newTermMonths, 10);
      const interestRate = meta.newInterestRate !== undefined ? parseFloat(meta.newInterestRate) : null;
      if (termMonths > 0) {
        await safeQuery(
          `UPDATE loans SET duration_months = ?, interest_rate = COALESCE(?, interest_rate), status = 'RESTRUCTURED', updated_at = NOW() WHERE id = ?`,
          [termMonths, interestRate, reqRow.entity_id]
        );
        await safeQuery(
          `UPDATE loans SET termMonths = ?, interestRate = COALESCE(?, interestRate), status = 'restructured', isRestructured = 1, updatedAt = NOW() WHERE id = ?`,
          [termMonths, interestRate, reqRow.entity_id]
        );
      }
    }

    if (reqRow.request_type === REQUEST_TYPES.PERIOD_CLOSE && reqRow.entity_id) {
      await safeQuery(
        `UPDATE financial_periods SET status = 'CLOSED', closed_by = ?, closed_at = NOW(), closing_notes = COALESCE(?, closing_notes) WHERE id = ?`,
        [checker.id, reqRow.decision_notes || reqRow.reason, reqRow.entity_id]
      );
    }
  }
}

export default new ApprovalService();

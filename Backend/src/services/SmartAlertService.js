import { getDbSchema, safeQuery, resolveOrganizationId } from '../utils/schemaHelper.js';

// Smart Alerts & Risk Detection Service (backed by live database queries)
export class SmartAlertService {
  static resolvedMap = new Map();

  static async getAlerts({ severity, status, organizationId = null } = {}) {
    const schema = await getDbSchema();
    const orgId = await resolveOrganizationId(organizationId);
    const list = [];

    if (schema.isSnakeCase && orgId) {
      const [overdueLoans, pendingHighWithdrawals, dormantMembers] = await Promise.all([
        safeQuery(
          `SELECT l.id, l.loan_number, l.balance_amount, l.member_id,
                  CONCAT(m.first_name, ' ', m.last_name) AS memberName,
                  MIN(ls.due_date) AS oldestDue
           FROM loan_schedules ls
           INNER JOIN loans l ON l.id = ls.loan_id
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ?
             AND UPPER(l.status) IN ('ACTIVE', 'DISBURSED', 'DEFAULTED', 'RESTRUCTURED')
             AND UPPER(ls.status) IN ('PENDING', 'PARTIAL', 'OVERDUE')
             AND ls.due_date < CURDATE()
           GROUP BY l.id, l.loan_number, l.balance_amount, l.member_id, m.first_name, m.last_name
           ORDER BY oldestDue ASC
           LIMIT 20`,
          [orgId]
        ),
        safeQuery(
          `SELECT ar.id, ar.reference_no, ar.amount, ar.title, ar.reason, ar.created_at
           FROM approval_requests ar
           WHERE ar.organization_id = ? AND ar.decision = 'PENDING'
             AND ar.request_type IN ('HIGH_VALUE_WITHDRAWAL', 'TRANSACTION_REVERSAL')
           ORDER BY ar.created_at DESC
           LIMIT 20`,
          [orgId]
        ),
        safeQuery(
          `SELECT m.id, m.member_number, CONCAT(m.first_name, ' ', m.last_name) AS memberName, m.updated_at
           FROM members m
           WHERE m.organization_id = ? AND UPPER(m.status) = 'DORMANT'
           ORDER BY m.updated_at DESC
           LIMIT 15`,
          [orgId]
        ),
      ]);

      overdueLoans.forEach((row) => {
        const id = `alt_loan_${row.id}`;
        const resolution = this.resolvedMap.get(id);
        list.push({
          id,
          memberId: row.member_id,
          memberName: row.memberName,
          type: 'OVERDUE_INSTALLMENT',
          severity: 'CRITICAL',
          title: `Overdue installments on Loan ${row.loan_number}`,
          details: `Outstanding balance KES ${Number(row.balance_amount || 0).toLocaleString()} (due since ${new Date(row.oldestDue).toISOString().split('T')[0]}).`,
          createdAt: row.oldestDue,
          status: resolution ? 'RESOLVED' : 'UNRESOLVED',
          resolutionNote: resolution?.note || null,
          resolvedAt: resolution?.resolvedAt || null,
          suggestedAction: 'Follow up with member and review guarantor coverage.',
        });
      });

      pendingHighWithdrawals.forEach((row) => {
        const id = `alt_appr_${row.id}`;
        const resolution = this.resolvedMap.get(id);
        list.push({
          id,
          memberId: null,
          memberName: null,
          type: 'LARGE_WITHDRAWAL',
          severity: 'WARNING',
          title: row.title || `Pending authorization (${row.reference_no})`,
          details: `KES ${Number(row.amount || 0).toLocaleString()} awaiting checker approval. ${row.reason || ''}`.trim(),
          createdAt: row.created_at,
          status: resolution ? 'RESOLVED' : 'UNDER_REVIEW',
          resolutionNote: resolution?.note || null,
          resolvedAt: resolution?.resolvedAt || null,
          suggestedAction: 'Review and authorize in Manager Approvals Desk.',
        });
      });

      dormantMembers.forEach((row) => {
        const id = `alt_dormant_${row.id}`;
        const resolution = this.resolvedMap.get(id);
        list.push({
          id,
          memberId: row.id,
          memberName: row.memberName,
          type: 'DORMANT_ACCOUNT',
          severity: 'INFO',
          title: `Dormant member profile (${row.member_number})`,
          details: `Member ${row.memberName} is marked DORMANT and may require re-activation outreach.`,
          createdAt: row.updated_at,
          status: resolution ? 'RESOLVED' : 'UNRESOLVED',
          resolutionNote: resolution?.note || null,
          resolvedAt: resolution?.resolvedAt || null,
          suggestedAction: 'Contact member regarding account reactivation.',
        });
      });
    }

    let filtered = list;
    if (severity) filtered = filtered.filter((a) => a.severity === severity);
    if (status) filtered = filtered.filter((a) => a.status === status);
    return filtered;
  }

  static resolveAlert(alertId, resolutionNote) {
    const resolvedAt = new Date().toISOString();
    this.resolvedMap.set(alertId, { note: resolutionNote, resolvedAt });
    return {
      id: alertId,
      status: 'RESOLVED',
      resolutionNote,
      resolvedAt,
    };
  }
}

export default SmartAlertService;

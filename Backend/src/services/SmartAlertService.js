import { sequelize } from '../models/index.js';
import { getDbSchema, safeQuery, resolveOrganizationId } from '../utils/schemaHelper.js';

const RESOLUTION_PREFIX = 'smart_alert_resolution:';

// Smart Alerts & Risk Detection Service (backed by live database queries)
export class SmartAlertService {
  static resolvedMap = new Map();

  static async _loadResolutions(orgId) {
    const map = new Map();
    if (!orgId) return map;
    const prefixKey = `${RESOLUTION_PREFIX}${orgId}:`;
    for (const [k, v] of this.resolvedMap.entries()) {
      if (k.startsWith(prefixKey)) {
        map.set(k.slice(prefixKey.length), v);
      }
    }
    const rows = await safeQuery(
      `SELECT setting_key, setting_value FROM organization_settings WHERE organization_id = ? AND setting_key LIKE ?`,
      [orgId, `${RESOLUTION_PREFIX}%`]
    );
    for (const row of rows) {
      const alertId = row.setting_key.slice(RESOLUTION_PREFIX.length);
      try {
        map.set(alertId, JSON.parse(row.setting_value));
      } catch {
        map.set(alertId, { note: row.setting_value, resolvedAt: null });
      }
    }
    return map;
  }

  static async getAlerts({ severity, status, organizationId = null } = {}) {
    const schema = await getDbSchema();
    const orgId = await resolveOrganizationId(organizationId);
    const list = [];

    if (schema.isSnakeCase && orgId) {
      const [resolutions, overdueLoans, pendingHighWithdrawals, dormantMembers] = await Promise.all([
        this._loadResolutions(orgId),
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
        const resolution = resolutions.get(id);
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
        const resolution = resolutions.get(id);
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
        const resolution = resolutions.get(id);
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

  static async resolveAlert(alertId, resolutionNote, organizationId = null) {
    const resolvedAt = new Date().toISOString();
    const orgId = await resolveOrganizationId(organizationId);
    const payload = { note: resolutionNote || 'Reviewed and resolved', resolvedAt };

    if (orgId) {
      this.resolvedMap.set(`${RESOLUTION_PREFIX}${orgId}:${alertId}`, payload);
      const schema = await getDbSchema();
      if (schema.isSnakeCase && schema.tables.has('organization_settings')) {
        const key = `${RESOLUTION_PREFIX}${alertId}`.slice(0, 100);
        const [ex] = await safeQuery(
          `SELECT id FROM organization_settings WHERE organization_id = ? AND setting_key = ? LIMIT 1`,
          [orgId, key]
        );
        if (ex) {
          await sequelize.query(
            `UPDATE organization_settings SET setting_value = ?, updated_at = NOW() WHERE id = ?`,
            { replacements: [JSON.stringify(payload), ex.id] }
          );
        } else {
          await sequelize.query(
            `INSERT INTO organization_settings (id, organization_id, setting_key, setting_value, data_type, updated_at)
             VALUES (UUID(), ?, ?, ?, 'json', NOW())`,
            { replacements: [orgId, key, JSON.stringify(payload)] }
          );
        }
      }
    }

    return {
      id: alertId,
      status: 'RESOLVED',
      resolutionNote: payload.note,
      resolvedAt,
    };
  }
}

export default SmartAlertService;

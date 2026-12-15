import { getDbSchema, safeQuery, resolveOrganizationId } from '../utils/schemaHelper.js';

// Fraud Detection & Anomaly Monitoring Engine (backed by live audit and member data)
export class FraudDetectionEngine {
  static async getFraudFlags(organizationId = null) {
    const schema = await getDbSchema();
    const orgId = await resolveOrganizationId(organizationId);
    const flags = [];

    if (schema.isSnakeCase && orgId) {
      const [auditEvents, dupNationalIds, dupPhones] = await Promise.all([
        schema.tables.has('audit_logs')
          ? safeQuery(
              `SELECT al.id, al.action, al.entity_name, al.entity_id, al.new_values, al.ip_address, al.created_at,
                      u.email AS userEmail
               FROM audit_logs al
               INNER JOIN users u ON u.id = al.user_id
               WHERE u.organization_id = ?
                 AND al.action IN ('access_denied', 'login_failed', 'SELF_APPROVAL_BLOCKED', 'TRANSACTION_REVERSED')
               ORDER BY al.created_at DESC
               LIMIT 25`,
              [orgId]
            )
          : [],
        safeQuery(
          `SELECT id_number AS national_id, COUNT(*) AS cnt, GROUP_CONCAT(member_number SEPARATOR ', ') AS members
           FROM members
           WHERE organization_id = ? AND id_number IS NOT NULL AND id_number <> ''
           GROUP BY id_number
           HAVING COUNT(*) > 1
           LIMIT 10`,
          [orgId]
        ),
        safeQuery(
          `SELECT mc.contact_value AS phone, COUNT(DISTINCT mc.member_id) AS cnt, GROUP_CONCAT(DISTINCT m.member_number SEPARATOR ', ') AS members
           FROM member_contacts mc
           INNER JOIN members m ON m.id = mc.member_id
           WHERE m.organization_id = ? AND mc.contact_type = 'PRIMARY_PHONE' AND mc.contact_value IS NOT NULL AND mc.contact_value <> ''
           GROUP BY mc.contact_value
           HAVING COUNT(DISTINCT mc.member_id) > 1
           LIMIT 10`,
          [orgId]
        ),
      ]);

      auditEvents.forEach((evt) => {
        const isCritical = evt.action === 'SELF_APPROVAL_BLOCKED' || evt.action === 'access_denied';
        flags.push({
          id: evt.id,
          ruleName:
            evt.action === 'access_denied'
              ? 'Unauthorized Route Access Blocked'
              : evt.action === 'login_failed'
              ? 'Failed Authentication Attempt'
              : evt.action === 'SELF_APPROVAL_BLOCKED'
              ? 'Same User Self-Approval Violation'
              : 'Transaction Reversal Event',
          riskScore: isCritical ? 'HIGH' : 'MEDIUM',
          entityType: evt.entity_name || 'SYSTEM',
          entityId: evt.entity_id || evt.entity_name,
          triggeredBy: evt.userEmail || 'system',
          details:
            typeof evt.new_values === 'object' && evt.new_values !== null
              ? JSON.stringify(evt.new_values)
              : String(evt.new_values || evt.entity_name || evt.action),
          status: evt.action === 'access_denied' || evt.action === 'SELF_APPROVAL_BLOCKED' ? 'BLOCKED' : 'LOGGED',
          timestamp: evt.created_at,
        });
      });

      dupNationalIds.forEach((dup) => {
        flags.push({
          id: `dup_nid_${dup.national_id}`,
          ruleName: 'Duplicate National ID Detected',
          riskScore: 'HIGH',
          entityType: 'MEMBER_REGISTRATION',
          entityId: dup.national_id,
          triggeredBy: 'kyc_integrity_check',
          details: `National ID ${dup.national_id} is shared by ${dup.cnt} member profiles (${dup.members}).`,
          status: 'FLAGGED',
          timestamp: new Date().toISOString(),
        });
      });

      dupPhones.forEach((dup) => {
        flags.push({
          id: `dup_phone_${dup.phone}`,
          ruleName: 'Multiple Accounts Using Single Phone Number',
          riskScore: 'MEDIUM',
          entityType: 'ACCOUNT_ALERT',
          entityId: dup.phone,
          triggeredBy: 'kyc_integrity_check',
          details: `Phone number ${dup.phone} appears across ${dup.cnt} member profiles (${dup.members}).`,
          status: 'FLAGGED',
          timestamp: new Date().toISOString(),
        });
      });
    }

    return flags;
  }

  static evaluateTransaction(tx) {
    const flags = [];

    if (tx.initiatorId && tx.approverId && tx.initiatorId === tx.approverId) {
      flags.push({
        rule: 'Same User Self-Approval Violation',
        risk: 'CRITICAL',
        msg: 'User cannot approve their own financial transaction.',
      });
    }

    const hour = new Date().getHours();
    if (hour < 5 || hour > 22) {
      flags.push({
        rule: 'Transaction Outside Business Hours',
        risk: 'MEDIUM',
        msg: 'Transaction attempted outside standard business hours (05:00 - 22:00).',
      });
    }

    if (tx.amount > 500000 && !tx.hasMfaVerified) {
      flags.push({
        rule: 'Unverified High Value Transaction',
        risk: 'HIGH',
        msg: 'Transactions above KES 500,000 require secondary MFA authorization.',
      });
    }

    return flags;
  }
}

export default FraudDetectionEngine;

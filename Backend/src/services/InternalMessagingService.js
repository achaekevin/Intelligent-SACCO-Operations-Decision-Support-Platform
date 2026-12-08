import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { getDbSchema, safeQuery, ensureGovernanceTables, resolveOrganizationId } from '../utils/schemaHelper.js';
import { sanitizePlainText } from '../utils/security.js';

export class InternalMessagingService {
  static messages = [];

  static async getMessagesForEntity(entityType, entityId, organizationId = null) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) {
      return this.messages.filter(
        (m) =>
          m.entityType === entityType &&
          m.entityId === String(entityId) &&
          (!organizationId || String(m.organizationId) === String(organizationId))
      );
    }

    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const rows = await safeQuery(
      `SELECT id, organization_id AS organizationId, entity_type AS entityType, entity_id AS entityId,
              sender_role AS senderRole, sender_name AS senderName, recipient_role AS recipientRole,
              message_text AS text, created_at AS timestamp
       FROM internal_messages
       WHERE organization_id = ? AND entity_type = ? AND entity_id = ?
       ORDER BY created_at ASC LIMIT 200`,
      [orgId, entityType, String(entityId)]
    );
    return rows;
  }

  static async sendMessage({ entityType, entityId, senderId = null, senderRole, senderName, recipientRole, text, organizationId = null }) {
    const cleanName = sanitizePlainText(senderName || 'System User');
    const cleanText = sanitizePlainText(text);
    const schema = await getDbSchema();

    if (!schema.isSnakeCase) {
      const newMsg = {
        id: `msg_${Date.now()}`,
        organizationId: organizationId || null,
        entityType,
        entityId: String(entityId),
        senderRole,
        senderName: cleanName,
        recipientRole: recipientRole || 'ALL',
        text: cleanText,
        timestamp: new Date().toISOString(),
      };
      this.messages.push(newMsg);
      return newMsg;
    }

    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const id = crypto.randomUUID();
    await sequelize.query(
      `INSERT INTO internal_messages (id, organization_id, entity_type, entity_id, sender_id, sender_role, sender_name, recipient_role, message_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      {
        replacements: [id, orgId, entityType, String(entityId), senderId, senderRole || 'STAFF', cleanName, recipientRole || 'ALL', cleanText],
      }
    );

    return {
      id,
      organizationId: orgId,
      entityType,
      entityId: String(entityId),
      senderRole: senderRole || 'STAFF',
      senderName: cleanName,
      recipientRole: recipientRole || 'ALL',
      text: cleanText,
      timestamp: new Date().toISOString(),
    };
  }
}

export default InternalMessagingService;

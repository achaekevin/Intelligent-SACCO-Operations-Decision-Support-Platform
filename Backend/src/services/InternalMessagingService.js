import { sanitizePlainText } from '../utils/security.js';

// Internal Messaging & Contextual Chat Service (starts empty; stores real user messages only)
export class InternalMessagingService {
  static messages = [];

  static getMessagesForEntity(entityType, entityId, organizationId = null) {
    return this.messages.filter(
      (m) =>
        m.entityType === entityType &&
        m.entityId === String(entityId) &&
        (!organizationId || String(m.organizationId) === String(organizationId))
    );
  }

  static sendMessage({ entityType, entityId, senderRole, senderName, recipientRole, text, organizationId = null }) {
    const newMsg = {
      id: `msg_${Date.now()}`,
      organizationId: organizationId || null,
      entityType,
      entityId: String(entityId),
      senderRole,
      senderName: sanitizePlainText(senderName || 'System User'),
      recipientRole: recipientRole || 'ALL',
      text: sanitizePlainText(text),
      timestamp: new Date().toISOString(),
    };
    this.messages.push(newMsg);
    return newMsg;
  }
}

export default InternalMessagingService;

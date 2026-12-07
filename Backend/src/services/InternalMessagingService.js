// Internal Messaging & Contextual Chat Service (starts empty; stores real user messages only)
export class InternalMessagingService {
  static messages = [];

  static getMessagesForEntity(entityType, entityId) {
    return this.messages.filter((m) => m.entityType === entityType && m.entityId === String(entityId));
  }

  static sendMessage({ entityType, entityId, senderRole, senderName, recipientRole, text }) {
    const newMsg = {
      id: `msg_${Date.now()}`,
      entityType,
      entityId: String(entityId),
      senderRole,
      senderName: senderName || 'System User',
      recipientRole: recipientRole || 'ALL',
      text,
      timestamp: new Date().toISOString(),
    };
    this.messages.push(newMsg);
    return newMsg;
  }
}

export default InternalMessagingService;

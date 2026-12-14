import crypto from 'crypto';
import { sequelize, Notification, Member, User } from '../models/index.js';
import emailService from './emailService.js';
import smsService from './smsService.js';
import { getDbSchema, safeQuery, safeScalar } from '../utils/schemaHelper.js';
import logger from '../utils/logger.js';
import { Op } from 'sequelize';

class NotificationService {
  /**
   * Create and send notification through specified channels
   * @param {Object} data - Notification data
   * @param {string} data.organizationId - Organization ID
   * @param {string} data.userId - User ID (optional)
   * @param {string} data.memberId - Member ID (optional)
   * @param {string} data.type - Notification type (transaction, loan, member, system)
   * @param {string} data.title - Notification title
   * @param {string} data.message - Notification message
   * @param {Array<string>} data.channels - Delivery channels ['in_app', 'email', 'sms']
   * @param {Object} data.metadata - Additional metadata
   */
  async _resolveSnakeRecipient(userId, memberId) {
    let targetUserId = userId || null;
    let email = null;
    let phone = null;

    if (memberId) {
      const [m] = await safeQuery(`SELECT id, user_id FROM members WHERE id = ? LIMIT 1`, [memberId]);
      if (m?.user_id && !targetUserId) targetUserId = m.user_id;
      const contacts = await safeQuery(
        `SELECT contact_type, contact_value FROM member_contacts WHERE member_id = ?`,
        [memberId]
      );
      for (const c of contacts) {
        if (!phone && c.contact_type === 'PRIMARY_PHONE') phone = c.contact_value;
        if (!email && c.contact_type === 'EMAIL') email = c.contact_value;
      }
    }

    if (targetUserId) {
      const [u] = await safeQuery(`SELECT id, email, phone FROM users WHERE id = ? LIMIT 1`, [targetUserId]);
      if (u) {
        if (!email) email = u.email || null;
        if (!phone) phone = u.phone || null;
      }
    }

    return { userId: targetUserId, email, phone };
  }

  async create(data) {
    const {
      organizationId,
      userId,
      memberId,
      type,
      title,
      message,
      channels = ['in_app'],
      metadata = {},
      deduplicateDaily = false,
      recipientEmail = null,
      recipientPhone = null,
    } = data;

    const results = { in_app: null, email: null, sms: null, skippedDuplicate: false };
    const schema = await getDbSchema();

    let user = null;
    let member = null;
    let snakeTarget = { userId: userId || null, email: recipientEmail || null, phone: recipientPhone || null };

    if (schema.isSnakeCase) {
      const resolved = await this._resolveSnakeRecipient(userId, memberId);
      snakeTarget = {
        userId: resolved.userId || userId || null,
        email: recipientEmail || resolved.email,
        phone: recipientPhone || resolved.phone,
      };
    } else {
      if (userId) user = await User.findByPk(userId);
      if (memberId) member = await Member.findByPk(memberId);
    }

    if (schema.isSnakeCase && deduplicateDaily && snakeTarget.userId && title) {
      const existingDup = await safeScalar(
        `SELECT COUNT(*) AS val FROM notifications
         WHERE user_id = ? AND title = ? AND DATE(created_at) = CURDATE()`,
        [snakeTarget.userId, title]
      );
      if (Number(existingDup) > 0) {
        results.skippedDuplicate = true;
        return results;
      }
    } else if (!schema.isSnakeCase && deduplicateDaily && userId && title) {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const existingCount = await Notification.count({
        where: { organizationId, userId, title, createdAt: { [Op.gte]: todayStart } },
      }).catch(() => 0);
      if (existingCount > 0) {
        results.skippedDuplicate = true;
        return results;
      }
    }

    if (channels.includes('in_app')) {
      try {
        if (schema.isSnakeCase) {
          if (snakeTarget.userId) {
            const notifId = crypto.randomUUID();
            const upperType = ['INFO', 'WARNING', 'ALERT', 'SUCCESS'].includes(String(type).toUpperCase())
              ? String(type).toUpperCase()
              : 'INFO';
            await sequelize.query(
              `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at) VALUES (?, ?, ?, ?, ?, 0, NOW())`,
              { replacements: [notifId, snakeTarget.userId, title, message, upperType] }
            );
            results.in_app = { success: true, data: { id: notifId, userId: snakeTarget.userId, title, message } };
          } else {
            results.in_app = { success: false, error: 'No target user account linked' };
          }
        } else {
          const notification = await Notification.create({
            organizationId,
            userId: userId || (member?.userAccount?.id),
            memberId,
            type,
            title,
            message,
            channel: 'in_app',
            metadata,
          });
          results.in_app = { success: true, data: notification };
          logger.info(`In-app notification created: ${notification.id}`);
        }
      } catch (error) {
        results.in_app = { success: false, error: error.message };
        logger.error('In-app notification failed:', error);
      }
    }

    if (channels.includes('email')) {
      const email = schema.isSnakeCase ? snakeTarget.email : (recipientEmail || user?.email || member?.email);
      if (email) {
        const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
        const htmlBody = this._formatEmailHtml(title, message, metadata);
        try {
          if (!smtpConfigured) {
            throw new Error('SMTP mail server credentials are not configured');
          }
          await emailService.send({ to: email, subject: title, html: htmlBody });

          if (schema.isSnakeCase) {
            await sequelize.query(
              `INSERT INTO email_logs (id, recipient, subject, body, status, error_message, created_at)
               VALUES (UUID(), ?, ?, ?, 'SENT', NULL, NOW())`,
              { replacements: [email, title, message] }
            );
          } else {
            await Notification.create({
              organizationId,
              userId,
              memberId,
              type,
              title,
              message,
              channel: 'email',
              isRead: true,
              readAt: new Date(),
              metadata: { ...metadata, email },
            });
          }

          results.email = { success: true, status: 'SENT', email };
        } catch (error) {
          if (schema.isSnakeCase && schema.tables.has('email_logs')) {
            await safeQuery(
              `INSERT INTO email_logs (id, recipient, subject, body, status, error_message, created_at)
               VALUES (UUID(), ?, ?, ?, 'FAILED', ?, NOW())`,
              [email, title, message, String(error.message || 'Send failed').slice(0, 500)]
            );
          }
          results.email = { success: false, status: 'FAILED', error: error.message };
          logger.warn(`Email notification failed for ${email}: ${error.message}`);
        }
      } else {
        results.email = { success: false, status: 'SKIPPED', error: 'No email address found' };
      }
    }

    if (channels.includes('sms')) {
      const phone = schema.isSnakeCase ? snakeTarget.phone : (recipientPhone || member?.phone || user?.phone);
      if (phone) {
        const smsText = `${title}: ${message}`;
        try {
          const smsRes = await smsService.send({ to: phone, message: smsText });
          const delivered = Boolean(smsRes?.success);
          if (!delivered) {
            throw new Error(smsRes?.message || 'SMS gateway did not confirm delivery');
          }
          if (schema.isSnakeCase && schema.tables.has('sms_logs')) {
            await safeQuery(
              `INSERT INTO sms_logs (id, phone_number, message, status, gateway_response, created_at)
               VALUES (UUID(), ?, ?, 'SENT', ?, NOW())`,
              [phone, smsText, JSON.stringify(smsRes || {})]
            );
          } else {
            await Notification.create({
              organizationId,
              userId,
              memberId,
              type,
              title,
              message,
              channel: 'sms',
              isRead: true,
              readAt: new Date(),
              metadata: { ...metadata, phone },
            });
          }
          results.sms = { success: true, status: 'SENT', phone };
        } catch (error) {
          if (schema.isSnakeCase && schema.tables.has('sms_logs')) {
            await safeQuery(
              `INSERT INTO sms_logs (id, phone_number, message, status, gateway_response, created_at)
               VALUES (UUID(), ?, ?, 'FAILED', ?, NOW())`,
              [phone, smsText, JSON.stringify({ error: error.message })]
            );
          }
          results.sms = { success: false, status: 'FAILED', error: error.message };
          logger.warn(`SMS notification not delivered for ${phone}: ${error.message}`);
        }
      } else {
        results.sms = { success: false, status: 'SKIPPED', error: 'No phone number found' };
      }
    }

    return results;
  }

  /**
   * Send notification to multiple users
   */
  async broadcast(data) {
    const { organizationId, userIds, memberIds, type, title, message, channels, metadata } = data;

    const promises = [];

    if (userIds && userIds.length > 0) {
      userIds.forEach((userId) => {
        promises.push(
          this.create({ organizationId, userId, type, title, message, channels, metadata })
        );
      });
    }

    if (memberIds && memberIds.length > 0) {
      memberIds.forEach((memberId) => {
        promises.push(
          this.create({ organizationId, memberId, type, title, message, channels, metadata })
        );
      });
    }

    const results = await Promise.allSettled(promises);
    return {
      total: results.length,
      successful: results.filter((r) => r.status === 'fulfilled').length,
      failed: results.filter((r) => r.status === 'rejected').length,
      results,
    };
  }

  /**
   * Notification templates
   */
  async sendTransactionNotification(transaction, member) {
    return this.create({
      organizationId: transaction.organizationId,
      memberId: member.id,
      type: 'transaction',
      title: 'Transaction Alert',
      message: `Your ${transaction.type} of KES ${parseFloat(transaction.amount).toLocaleString()} was successful. Reference: ${transaction.reference}`,
      channels: ['in_app', 'email', 'sms'],
      metadata: {
        transactionId: transaction.id,
        reference: transaction.reference,
        amount: transaction.amount,
        type: transaction.type,
      },
    });
  }

  async sendLoanApprovalNotification(loan, member) {
    return this.create({
      organizationId: loan.organizationId,
      memberId: member.id,
      type: 'loan',
      title: 'Loan Approved',
      message: `Congratulations! Your loan application ${loan.loanNumber} for KES ${parseFloat(loan.principalAmount).toLocaleString()} has been approved.`,
      channels: ['in_app', 'email', 'sms'],
      metadata: {
        loanId: loan.id,
        loanNumber: loan.loanNumber,
        amount: loan.principalAmount,
      },
    });
  }

  async sendLoanRejectionNotification(loan, member, reason) {
    return this.create({
      organizationId: loan.organizationId,
      memberId: member.id,
      type: 'loan',
      title: 'Loan Application Update',
      message: `Your loan application ${loan.loanNumber} was not approved. Reason: ${reason}`,
      channels: ['in_app', 'email'],
      metadata: {
        loanId: loan.id,
        loanNumber: loan.loanNumber,
        reason,
      },
    });
  }

  async sendLoanDisbursementNotification(loan, member) {
    return this.create({
      organizationId: loan.organizationId,
      memberId: member.id,
      type: 'loan',
      title: 'Loan Disbursed',
      message: `Your loan ${loan.loanNumber} of KES ${parseFloat(loan.principalAmount).toLocaleString()} has been disbursed via ${loan.disbursementMethod}.`,
      channels: ['in_app', 'email', 'sms'],
      metadata: {
        loanId: loan.id,
        loanNumber: loan.loanNumber,
        amount: loan.principalAmount,
        method: loan.disbursementMethod,
      },
    });
  }

  async sendLoanRepaymentReminderNotification(loan, member, installment) {
    return this.create({
      organizationId: loan.organizationId,
      memberId: member.id,
      type: 'loan',
      title: 'Loan Repayment Reminder',
      message: `Your loan ${loan.loanNumber} repayment of KES ${parseFloat(installment.dueAmount).toLocaleString()} is due on ${installment.dueDate}.`,
      channels: ['in_app', 'sms'],
      metadata: {
        loanId: loan.id,
        loanNumber: loan.loanNumber,
        dueAmount: installment.dueAmount,
        dueDate: installment.dueDate,
      },
    });
  }

  async sendMemberActivationNotification(member) {
    return this.create({
      organizationId: member.organizationId,
      memberId: member.id,
      type: 'member',
      title: 'Account Activated',
      message: `Welcome to Imara SACCO! Your member account ${member.memberNumber} has been activated. You can now access all services.`,
      channels: ['in_app', 'email', 'sms'],
      metadata: {
        memberId: member.id,
        memberNumber: member.memberNumber,
      },
    });
  }

  async sendSystemNotification(organizationId, title, message, userIds = [], memberIds = []) {
    if (userIds.length === 0 && memberIds.length === 0) {
      const schema = await getDbSchema();
      if (schema.isSnakeCase) {
        const users = await safeQuery(`SELECT id FROM users WHERE organization_id = ? AND status = 'ACTIVE'`, [organizationId]);
        userIds = users.map((u) => u.id);
      } else {
        const users = await User.findAll({ where: { organizationId, status: 'active' } });
        userIds = users.map((u) => u.id);
      }
    }

    return this.broadcast({
      organizationId,
      userIds,
      memberIds,
      type: 'system',
      title,
      message,
      channels: ['in_app'],
      metadata: {},
    });
  }

  /**
   * Get user notifications with pagination
   */
  async getUserNotifications(userId, organizationId, options = {}) {
    const { page = 1, limit = 20, isRead } = options;
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const p = Math.max(1, parseInt(page, 10) || 1);
      const l = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
      const params = [userId];
      let extra = '';
      if (isRead !== undefined) {
        extra += ' AND is_read = ?';
        params.push(isRead === true || isRead === 'true' ? 1 : 0);
      }
      const total = await safeScalar(`SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? ${extra}`, params);
      const rows = await safeQuery(
        `SELECT id, user_id AS userId, title, message, type, is_read AS isRead, created_at AS createdAt
         FROM notifications WHERE user_id = ? ${extra} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        [...params, l, (p - 1) * l]
      );
      return {
        notifications: rows.map((r) => ({ ...r, isRead: Boolean(r.isRead), type: String(r.type || 'INFO').toLowerCase() })),
        total,
        page: p,
        limit: l,
        unreadCount: await this.getUnreadCount(userId, organizationId),
      };
    }

    const where = { userId, organizationId };
    if (isRead !== undefined) where.isRead = isRead;

    const { count, rows } = await Notification.findAndCountAll({
      where,
      limit,
      offset: (page - 1) * limit,
      order: [['createdAt', 'DESC']],
    });

    return {
      notifications: rows,
      total: count,
      page,
      limit,
      unreadCount: await this.getUnreadCount(userId, organizationId),
    };
  }

  /**
   * Get unread notification count
   */
  async getUnreadCount(userId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return safeScalar(`SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND is_read = 0`, [userId]);
    }
    return Notification.count({
      where: { userId, organizationId, isRead: false },
    });
  }

  /**
   * Mark notification as read
   */
  async markAsRead(notificationId, userId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      await sequelize.query(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`, {
        replacements: [notificationId, userId],
      });
      return { id: notificationId, isRead: true };
    }
    const notification = await Notification.findOne({
      where: { id: notificationId, userId, organizationId },
    });

    if (!notification) {
      throw new Error('Notification not found');
    }

    await notification.update({ isRead: true, readAt: new Date() });
    return notification;
  }

  /**
   * Mark all notifications as read
   */
  async markAllAsRead(userId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      await sequelize.query(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`, {
        replacements: [userId],
      });
      return;
    }
    await Notification.update(
      { isRead: true, readAt: new Date() },
      { where: { userId, organizationId, isRead: false } }
    );
  }

  async getStats(userId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const total = Number(await safeScalar(`SELECT COUNT(*) AS val FROM notifications WHERE user_id = ?`, [userId]));
      const unread = Number(await safeScalar(`SELECT COUNT(*) AS val FROM notifications WHERE user_id = ? AND is_read = 0`, [userId]));
      const typeRows = await safeQuery(`SELECT type, COUNT(*) AS cnt FROM notifications WHERE user_id = ? GROUP BY type`, [userId]);
      const byType = {};
      for (const r of typeRows) byType[String(r.type || 'info').toLowerCase()] = Number(r.cnt || 0);
      return {
        total,
        unread,
        read: Math.max(0, total - unread),
        byType,
        byChannel: { in_app: total },
      };
    }

    const [total, unread, byTypeRows, byChannelRows] = await Promise.all([
      Notification.count({ where: { userId, organizationId } }),
      Notification.count({ where: { userId, organizationId, isRead: false } }),
      Notification.findAll({
        where: { userId, organizationId },
        attributes: ['type', [Notification.sequelize.fn('COUNT', Notification.sequelize.col('id')), 'count']],
        group: ['type'],
      }),
      Notification.findAll({
        where: { userId, organizationId },
        attributes: ['channel', [Notification.sequelize.fn('COUNT', Notification.sequelize.col('id')), 'count']],
        group: ['channel'],
      }),
    ]);

    return {
      total,
      unread,
      read: total - unread,
      byType: byTypeRows.reduce((acc, item) => {
        acc[item.type] = parseInt(item.get('count'), 10);
        return acc;
      }, {}),
      byChannel: byChannelRows.reduce((acc, item) => {
        acc[item.channel] = parseInt(item.get('count'), 10);
        return acc;
      }, {}),
    };
  }

  async listDeliveryLogs({ channel = 'all', status = '', limit = 50 } = {}) {
    const schema = await getDbSchema();
    const maxRows = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    if (!schema.isSnakeCase) return [];

    const items = [];
    if (channel === 'all' || channel === 'email') {
      const extra = status ? `WHERE status = ?` : '';
      const params = status ? [status.toUpperCase(), maxRows] : [maxRows];
      const rows = await safeQuery(
        `SELECT id, 'email' AS channel, recipient, subject AS title, error_message AS errorMessage, status, created_at AS createdAt
         FROM email_logs ${extra} ORDER BY created_at DESC LIMIT ?`,
        params
      );
      items.push(...rows);
    }
    if (channel === 'all' || channel === 'sms') {
      const extra = status ? `WHERE status = ?` : '';
      const params = status ? [status.toUpperCase(), maxRows] : [maxRows];
      const rows = await safeQuery(
        `SELECT id, 'sms' AS channel, phone_number AS recipient, LEFT(message, 120) AS title, gateway_response AS errorMessage, status, created_at AS createdAt
         FROM sms_logs ${extra} ORDER BY created_at DESC LIMIT ?`,
        params
      );
      items.push(...rows);
    }
    return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, maxRows);
  }

  async retryDeliveryLog(id, channel = 'email') {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) return { retried: false };
    if (channel === 'sms') {
      const [row] = await safeQuery(`SELECT * FROM sms_logs WHERE id = ? LIMIT 1`, [id]);
      if (!row) throw new Error('SMS log entry not found.');
      const res = await smsService.send({ to: row.phone_number, message: row.message }).catch((e) => ({ success: false, message: e.message }));
      const nextStatus = res?.success ? 'SENT' : 'FAILED';
      await safeQuery(`UPDATE sms_logs SET status = ?, gateway_response = ? WHERE id = ?`, [nextStatus, JSON.stringify(res || {}), id]);
      return { id, channel: 'sms', status: nextStatus, result: res };
    }
    const [row] = await safeQuery(`SELECT * FROM email_logs WHERE id = ? LIMIT 1`, [id]);
    if (!row) throw new Error('Email log entry not found.');
    try {
      if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
        throw new Error('SMTP mail server credentials are not configured');
      }
      await emailService.send({ to: row.recipient, subject: row.subject, html: this._formatEmailHtml(row.subject, row.body) });
      await safeQuery(`UPDATE email_logs SET status = 'SENT', error_message = NULL WHERE id = ?`, [id]);
      return { id, channel: 'email', status: 'SENT' };
    } catch (err) {
      await safeQuery(`UPDATE email_logs SET status = 'FAILED', error_message = ? WHERE id = ?`, [String(err.message).slice(0, 500), id]);
      return { id, channel: 'email', status: 'FAILED', error: err.message };
    }
  }

  /**
   * Delete notification
   */
  async deleteNotification(notificationId, userId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      await sequelize.query(`DELETE FROM notifications WHERE id = ? AND user_id = ?`, {
        replacements: [notificationId, userId],
      });
      return;
    }
    const result = await Notification.destroy({
      where: { id: notificationId, userId, organizationId },
    });

    if (result === 0) {
      throw new Error('Notification not found');
    }
  }

  /**
   * Format email HTML
   */
  _formatEmailHtml(title, message, metadata = {}) {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f3f4f6;">
          <table role="presentation" style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 40px 0;">
                <table role="presentation" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                  <!-- Header -->
                  <tr>
                    <td style="padding: 32px 32px 24px; background: linear-gradient(135deg, #16a34a 0%, #15803d 100%); border-radius: 8px 8px 0 0;">
                      <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: bold;">
                        Imara SACCO
                      </h1>
                    </td>
                  </tr>
                  
                  <!-- Content -->
                  <tr>
                    <td style="padding: 32px;">
                      <h2 style="margin: 0 0 16px; color: #111827; font-size: 20px; font-weight: 600;">
                        ${title}
                      </h2>
                      <p style="margin: 0 0 24px; color: #374151; font-size: 16px; line-height: 1.5;">
                        ${message}
                      </p>
                      
                      ${Object.keys(metadata).length > 0 ? `
                        <table style="width: 100%; border-collapse: collapse; margin-top: 24px;">
                          ${Object.entries(metadata).map(([key, value]) => `
                            <tr>
                              <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; color: #6b7280; font-size: 14px;">
                                ${key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}
                              </td>
                              <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; color: #111827; font-size: 14px; font-weight: 500;">
                                ${value}
                              </td>
                            </tr>
                          `).join('')}
                        </table>
                      ` : ''}
                    </td>
                  </tr>
                  
                  <!-- Footer -->
                  <tr>
                    <td style="padding: 24px 32px; background-color: #f9fafb; border-radius: 0 0 8px 8px; text-align: center;">
                      <p style="margin: 0; color: #6b7280; font-size: 12px;">
                        This is an automated notification from Imara SACCO Management System
                      </p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </body>
      </html>
    `;
  }
}

export default new NotificationService();

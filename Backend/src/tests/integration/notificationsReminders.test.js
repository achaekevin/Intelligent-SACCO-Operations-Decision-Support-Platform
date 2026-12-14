import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import notificationService from '../../services/notificationService.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { sequelize } from '../../models/index.js';

const makeToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: `${user.first_name} ${user.last_name}`,
      role: user.role,
      organizationId: user.organization_id,
      branchId: user.branch_id,
      permissions: [],
    },
    getJwtAccessSecret(),
    { expiresIn: '30m' }
  );

describe('Automated Notifications and Reminders (Feature 6)', () => {
  const app = createApp();
  let orgId;
  let branchId;
  const createdUserIds = [];
  let adminToken;
  let memberUser;
  let memberToken;
  let otherMemberToken;
  let testEmail;
  let testPhone;

  beforeAll(async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    orgId = orgs[0].id;
    const [branches] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    branchId = branches[0].id;

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const insertUser = async (role, userType, tag) => {
      const id = crypto.randomUUID();
      const email = `ntf-${tag}-${suffix}@sacco.co.ke`;
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'hashed-pw', ?, 'Notify', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id,
            orgId,
            branchId,
            `ntf_${tag}_${suffix}`.slice(0, 48),
            email,
            tag.toUpperCase(),
            `078${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userType,
            role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: tag.toUpperCase(), last_name: 'Notify', role, organization_id: orgId, branch_id: branchId };
    };

    const adm = await insertUser('sacco_admin', 'ADMIN', 'admin');
    memberUser = await insertUser('member', 'MEMBER', 'mem');
    const otherMem = await insertUser('member', 'MEMBER', 'other');
    testEmail = memberUser.email;
    testPhone = `+254799${suffix.slice(-6)}`;

    adminToken = makeToken(adm);
    memberToken = makeToken(memberUser);
    otherMemberToken = makeToken(otherMem);
  }, 45000);

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        const ph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM notifications WHERE user_id IN (${ph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM users WHERE id IN (${ph})`, { replacements: createdUserIds });
      }
      if (testEmail) {
        await sequelize.query(`DELETE FROM email_logs WHERE recipient = ?`, { replacements: [testEmail] });
      }
      if (testPhone) {
        await sequelize.query(`DELETE FROM sms_logs WHERE phone_number = ?`, { replacements: [testPhone] });
      }
    } catch {
      // ignore cleanup warnings
    }
  }, 45000);

  it('creates in-app notifications, prevents daily duplicate reminders, honestly logs failed external deliveries, and supports retry API', async () => {
    const title = `Installment Due: LN-NTF-${Date.now().toString().slice(-4)}`;

    // 1. Dispatch multi-channel reminder
    const first = await notificationService.create({
      organizationId: orgId,
      userId: memberUser.id,
      type: 'WARNING',
      title,
      message: 'Installment of KES 2,500 due tomorrow.',
      channels: ['in_app', 'email', 'sms'],
      deduplicateDaily: true,
      recipientEmail: testEmail,
      recipientPhone: testPhone,
    });
    expect(first.in_app.success).toBe(true);
    expect(first.skippedDuplicate).toBe(false);
    // Without external SMTP/SMS gateway active, delivery must accurately record FAILED (never fake SENT)
    if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
      expect(first.email.status).toBe('FAILED');
    }
    if (process.env.SMS_ENABLED !== 'true') {
      expect(first.sms.status).toBe('FAILED');
    }

    // 2. Duplicate daily reminder prevention
    const second = await notificationService.create({
      organizationId: orgId,
      userId: memberUser.id,
      type: 'WARNING',
      title,
      message: 'Duplicate same-day reminder attempt.',
      channels: ['in_app'],
      deduplicateDaily: true,
    });
    expect(second.skippedDuplicate).toBe(true);

    // 3. Recipient isolation: member reads own notifications, stats, marks read; other member does not see it
    const myList = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(myList.status).toBe(200);
    expect(myList.body.data.some((n) => n.title === title)).toBe(true);

    const otherList = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${otherMemberToken}`);
    expect(otherList.status).toBe(200);
    expect(otherList.body.data.some((n) => n.title === title)).toBe(false);

    const statsRes = await request(app)
      .get('/api/v1/notifications/stats')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.total).toBeGreaterThanOrEqual(1);

    const notifId = myList.body.data.find((n) => n.title === title).id;
    const markRes = await request(app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(markRes.status).toBe(200);

    // 4. Admin delivery logs & retry mechanism
    const memDeniedLogs = await request(app)
      .get('/api/v1/notifications/delivery-logs')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memDeniedLogs.status).toBe(403);

    const dlLogs = await request(app)
      .get('/api/v1/notifications/delivery-logs?limit=50')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dlLogs.status).toBe(200);
    const failedEmailLog = dlLogs.body.data.find((l) => l.channel === 'email' && l.recipient === testEmail);
    expect(failedEmailLog).toBeDefined();
    expect(failedEmailLog.status).toBe('FAILED');

    const retryRes = await request(app)
      .post(`/api/v1/notifications/delivery-logs/${failedEmailLog.id}/retry`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ channel: 'email' });
    expect(retryRes.status).toBe(200);
  }, 120000);
});

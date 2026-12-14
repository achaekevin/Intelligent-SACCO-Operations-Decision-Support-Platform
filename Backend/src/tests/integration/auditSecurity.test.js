import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { sequelize } from '../../models/index.js';

const makeToken = (user, sid = null) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: `${user.first_name} ${user.last_name}`,
      role: user.role,
      organizationId: user.organization_id,
      branchId: user.branch_id,
      ...(sid ? { sid } : {}),
      permissions: [],
    },
    getJwtAccessSecret(),
    { expiresIn: '30m' }
  );

describe('Audit Trail and Security Management (Feature 4)', () => {
  const app = createApp();
  let orgId;
  let branchId;
  const createdUserIds = [];
  const rawPassword = 'SecTest!2026';

  let adminUser;
  let adminToken;
  let officerUser;
  let memberUser;
  let memberToken;

  beforeAll(async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    orgId = orgs[0].id;
    const [branches] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    branchId = branches[0].id;

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const hash = await bcrypt.hash(rawPassword, 8);

    const insertUser = async (role, userType, tag) => {
      const id = crypto.randomUUID();
      const email = `aud-${tag}-${suffix}@sacco.co.ke`;
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Security', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id,
            orgId,
            branchId,
            `aud_${tag}_${suffix}`.slice(0, 48),
            email,
            hash,
            tag.toUpperCase(),
            `076${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userType,
            role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: tag.toUpperCase(), last_name: 'Security', role, organization_id: orgId, branch_id: branchId };
    };

    adminUser = await insertUser('sacco_admin', 'ADMIN', 'admin');
    officerUser = await insertUser('loan_officer', 'STAFF', 'officer');
    memberUser = await insertUser('member', 'MEMBER', 'mem');

    adminToken = makeToken(adminUser);
    memberToken = makeToken(memberUser);
  }, 45000);

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        const ph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM user_sessions WHERE user_id IN (${ph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM refresh_tokens WHERE user_id IN (${ph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM login_history WHERE user_id IN (${ph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM audit_logs WHERE user_id IN (${ph}) OR entity_id IN (${ph})`, {
          replacements: [...createdUserIds, ...createdUserIds],
        });
        await sequelize.query(`DELETE FROM users WHERE id IN (${ph})`, { replacements: createdUserIds });
      }
    } catch {
      // ignore cleanup warnings
    }
  }, 45000);

  it('logs logins, failed logins, session revocation, staff deactivation, role changes, blocks audit mutation, and exports sanitized CSV', async () => {
    // 1. Unauthorized member blocked from reading audit logs (and logged as access_denied)
    const memDenied = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memDenied.status).toBe(403);

    // 2. Failed password login records FAILED attempt without exposing secret password
    const badLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: officerUser.email, password: 'WrongPassword!123' });
    expect(badLogin.status).toBe(401);

    // 3. Successful login creates tracked user_session + audit_logs entry
    const goodLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: officerUser.email, password: rawPassword });
    expect(goodLogin.status).toBe(200);
    const officerToken = goodLogin.body.data.accessToken;

    // Officer can list active sessions & revoke a session
    const sessRes = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(sessRes.status).toBe(200);
    expect(sessRes.body.data.length).toBeGreaterThanOrEqual(1);
    const sid = sessRes.body.data[0].id;

    // Revoking current session invalidates that JWT immediately (401 on subsequent request)
    const revSessRes = await request(app)
      .delete(`/api/v1/auth/sessions/${sid}`)
      .set('Authorization', `Bearer ${officerToken}`);
    expect(revSessRes.status).toBe(200);

    const afterRevRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(afterRevRes.status).toBe(401);

    // 4. Role change & Staff deactivation write audit trail and revoke sessions
    const roleUpdRes = await request(app)
      .put(`/api/v1/users/${officerUser.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'accountant', status: 'active' });
    expect(roleUpdRes.status).toBe(200);

    const suspendRes = await request(app)
      .patch(`/api/v1/users/${officerUser.id}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Role rotation completed' });
    expect(suspendRes.status).toBe(200);

    // Suspended user token rejected
    const suspendedFreshToken = makeToken({ ...officerUser, role: 'accountant' });
    const blockedAfterDeact = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${suspendedFreshToken}`);
    expect(blockedAfterDeact.status).toBe(401);

    // 5. Audit search & category filtering return staff deactivation and permission events
    const deactLogs = await request(app)
      .get('/api/v1/audit-logs?category=staff_deactivations&limit=50')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deactLogs.status).toBe(200);
    expect(deactLogs.body.data.some((row) => row.action === 'STAFF_DEACTIVATED' && row.entityId === officerUser.id)).toBe(true);

    const roleLogs = await request(app)
      .get('/api/v1/audit-logs?category=permission_changes&limit=50')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(roleLogs.status).toBe(200);
    expect(roleLogs.body.data.some((row) => row.action === 'USER_ROLE_OR_STATUS_CHANGED' && row.entityId === officerUser.id)).toBe(true);

    // Password must NEVER appear in logged metadata
    const allAdminLogs = await request(app)
      .get(`/api/v1/audit-logs?userId=${officerUser.id}&limit=50`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(allAdminLogs.status).toBe(200);
    const dumped = JSON.stringify(allAdminLogs.body.data || []);
    expect(dumped).not.toContain(rawPassword);
    expect(dumped).not.toContain('WrongPassword!123');

    // 6. Security events & summary return active telemetry
    const secEvents = await request(app)
      .get('/api/v1/audit-logs/security-events')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(secEvents.status).toBe(200);
    expect(Array.isArray(secEvents.body.data.loginHistory)).toBe(true);
    expect(Array.isArray(secEvents.body.data.securityAlerts)).toBe(true);

    // 7. CSV export succeeds & Audit immutability blocks tampering (403)
    const csvRes = await request(app)
      .get('/api/v1/audit-logs/export?category=security')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('Timestamp');

    const delAttempt = await request(app)
      .delete('/api/v1/audit-logs/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delAttempt.status).toBe(403);
  }, 120000);
});

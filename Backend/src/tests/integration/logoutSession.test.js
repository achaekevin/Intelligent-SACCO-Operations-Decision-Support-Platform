import { describe, it, expect, afterAll } from '@jest/globals';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { sequelize } from '../../models/index.js';

describe('Session Expiration on Logout', () => {
  const app = createApp();
  const createdUserIds = [];

  afterAll(async () => {
    if (createdUserIds.length) {
      await sequelize.query('DELETE FROM revoked_tokens WHERE user_id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
      await sequelize.query('DELETE FROM user_sessions WHERE user_id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
      await sequelize.query('DELETE FROM refresh_tokens WHERE user_id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
      await sequelize.query('DELETE FROM login_history WHERE user_id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
      await sequelize.query('DELETE FROM audit_logs WHERE user_id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
      await sequelize.query('DELETE FROM users WHERE id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
    }
    try {
      await sequelize.close();
    } catch {}
  });

  it('immediately expires access token, user_session, and refresh token upon logout', async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    expect(orgs.length).toBeGreaterThan(0);
    const orgId = orgs[0].id;

    const [branches] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    const branchId = branches[0]?.id || null;

    const userId = crypto.randomUUID();
    const email = `logout-test-${Date.now()}@sacco.co.ke`;
    const password = 'LogoutTest@2026!';
    const passwordHash = await bcrypt.hash(password, 10);

    await sequelize.query(
      `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Session', 'Tester', '+254712111222', 'STAFF', 'loan_officer', 'ACTIVE', NOW(), NOW())`,
      { replacements: [userId, orgId, branchId, email, email, passwordHash] }
    );
    createdUserIds.push(userId);

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
    expect(loginRes.status).toBe(200);

    const { accessToken, refreshToken } = loginRes.body.data;
    expect(accessToken).toBeTruthy();

    const decoded = jwt.decode(accessToken);
    expect(decoded?.sid).toBeTruthy();

    const [activeSessions] = await sequelize.query(
      'SELECT is_active FROM user_sessions WHERE id = ? LIMIT 1',
      { replacements: [decoded.sid] }
    );
    expect(activeSessions[0]?.is_active).toBe(1);

    const meBefore = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meBefore.status).toBe(200);

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(logoutRes.status).toBe(200);

    const meAfter = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meAfter.status).toBe(401);

    const refreshAfter = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ userId, refreshToken });
    expect(refreshAfter.status).toBe(401);

    const [revokedSessions] = await sequelize.query(
      'SELECT is_active FROM user_sessions WHERE id = ? LIMIT 1',
      { replacements: [decoded.sid] }
    );
    expect(revokedSessions[0]?.is_active).toBe(0);

    const tokenHash = crypto.createHash('sha256').update(accessToken).digest('hex');
    const [revokedTokens] = await sequelize.query(
      'SELECT token_hash FROM revoked_tokens WHERE token_hash = ? LIMIT 1',
      { replacements: [tokenHash] }
    );
    expect(revokedTokens.length).toBe(1);
  });
});

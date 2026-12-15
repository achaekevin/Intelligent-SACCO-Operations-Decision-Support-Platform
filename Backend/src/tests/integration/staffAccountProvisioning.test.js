import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { sequelize } from '../../models/index.js';
import { getJwtAccessSecret } from '../../utils/security.js';

const signToken = (user) =>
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

describe('Admin Staff Provisioning, Login & Role Dashboard Access', () => {
  const app = createApp();
  const suffix = `${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
  const createdUserIds = [];

  let orgId;
  let branchId;
  let adminUser;
  let adminToken;

  beforeAll(async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations ORDER BY created_at ASC LIMIT 1');
    orgId = orgs[0].id;
    const [branches] = await sequelize.query(
      'SELECT id FROM branches WHERE organization_id = ? ORDER BY created_at ASC LIMIT 1',
      { replacements: [orgId] }
    );
    branchId = branches[0]?.id || null;

    const id = crypto.randomUUID();
    const email = `staff-prov-adm-${suffix}@sacco.co.ke`;
    await sequelize.query(
      `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'hashed-pw', 'Prov', 'Admin', '+254700112233', 'ADMIN', 'sacco_admin', 'ACTIVE', NOW(), NOW())`,
      { replacements: [id, orgId, branchId, email, email] }
    );
    createdUserIds.push(id);
    adminUser = {
      id,
      email,
      first_name: 'Prov',
      last_name: 'Admin',
      role: 'sacco_admin',
      organization_id: orgId,
      branch_id: branchId,
    };
    adminToken = signToken(adminUser);
  }, 45000);

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM error_diagnostics WHERE user_id IN (${uph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM login_history WHERE user_id IN (${uph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM user_sessions WHERE user_id IN (${uph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM refresh_tokens WHERE user_id IN (${uph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(
          `DELETE FROM audit_logs WHERE user_id IN (${uph}) OR entity_id IN (${uph})`,
          { replacements: [...createdUserIds, ...createdUserIds] }
        ).catch(() => {});
        await sequelize.query(`DELETE FROM users WHERE id IN (${uph})`, { replacements: createdUserIds }).catch(() => {});
      }
    } finally {
      await sequelize.close();
    }
  }, 45000);

  it('creates staff accounts for all configured roles (with custom and auto-generated passwords) and verifies login + role dashboard access', async () => {
    const roleCases = [
      {
        role: 'manager',
        password: null,
        dashboardEndpoint: '/api/v1/dashboard/branch-manager/stats',
        extraAllowedEndpoint: '/api/v1/operations/manager-overview',
        forbiddenEndpoint: '/api/v1/dashboard/admin/stats',
      },
      {
        role: 'accountant',
        password: 'AcctUser2026!',
        dashboardEndpoint: '/api/v1/dashboard/accountant/stats',
        extraAllowedEndpoint: '/api/v1/accounting/accounts',
        forbiddenEndpoint: '/api/v1/dashboard/branch-manager/stats',
      },
      {
        role: 'loan_officer',
        password: null,
        dashboardEndpoint: '/api/v1/dashboard/loan-officer/stats',
        extraAllowedEndpoint: '/api/v1/loans',
        forbiddenEndpoint: '/api/v1/dashboard/accountant/stats',
      },
      {
        role: 'sacco_admin',
        password: 'AdminUser2026!',
        dashboardEndpoint: '/api/v1/dashboard/admin/stats',
        extraAllowedEndpoint: '/api/v1/users',
        forbiddenEndpoint: null,
      },
    ];

    for (let i = 0; i < roleCases.length; i += 1) {
      const rc = roleCases[i];
      const staffEmailRaw = `  Staff.${rc.role}.${suffix}@sacco.co.ke `;
      const staffEmail = staffEmailRaw.trim().toLowerCase();
      const createPayload = {
        firstName: `First${i}`,
        lastName: `Last${i}`,
        email: staffEmailRaw,
        phone: `+25471100010${i}`,
        role: rc.role,
        branchId,
        ...(rc.password ? { password: rc.password } : {}),
      };

      const createRes = await request(app)
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(createPayload);

      expect(createRes.status).toBe(201);
      const created = createRes.body?.data;
      expect(created?.id).toBeTruthy();
      expect(created?.role).toBe(rc.role);
      expect(created?.email).toBe(staffEmail);
      createdUserIds.push(created.id);

      const loginPassword = rc.password || created.temporaryPassword;
      expect(loginPassword).toBeTruthy();

      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: staffEmail, password: loginPassword });

      expect(loginRes.status).toBe(200);
      const loginData = loginRes.body?.data;
      expect(loginData?.accessToken).toBeTruthy();
      expect(loginData?.user?.role).toBe(rc.role);
      expect(loginData?.user?.email).toBe(staffEmail);

      const staffToken = loginData.accessToken;

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body?.data?.role).toBe(rc.role);

      const dashRes = await request(app)
        .get(rc.dashboardEndpoint)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(dashRes.status).toBe(200);
      expect(dashRes.body?.success).toBe(true);

      const extraRes = await request(app)
        .get(rc.extraAllowedEndpoint)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(extraRes.status).toBe(200);

      if (rc.forbiddenEndpoint) {
        const denyRes = await request(app)
          .get(rc.forbiddenEndpoint)
          .set('Authorization', `Bearer ${staffToken}`);
        expect(denyRes.status).toBe(403);
      }
    }
  }, 90000);
});

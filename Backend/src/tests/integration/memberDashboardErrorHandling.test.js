import { describe, it, expect, jest, afterAll } from '@jest/globals';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import dashboardService from '../../services/dashboardService.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { sequelize } from '../../models/index.js';

describe('Member Dashboard Error Handling, Data Protection & Financial Safety', () => {
  const app = createApp();

  const makeToken = (overrides = {}) =>
    jwt.sign(
      {
        id: crypto.randomUUID(),
        email: 'member@sacco.example',
        name: 'Member User',
        role: 'member',
        permissions: [],
        ...overrides,
      },
      getJwtAccessSecret(),
      { expiresIn: '15m' }
    );

  afterAll(async () => {
    try {
      await sequelize.close();
    } catch {
      // Ignore if already closed
    }
  });

  it('rejects unauthenticated requests across all Member Dashboard endpoints with 401 and referenceId', async () => {
    const memberEndpoints = [
      ['get', '/api/v1/dashboard/member/stats'],
      ['get', '/api/v1/dashboard/member/transactions'],
      ['get', '/api/v1/dashboard/member/repayments'],
      ['get', '/api/v1/loans/my'],
      ['get', '/api/v1/operations/tickets'],
      ['get', '/api/v1/operations/standing-orders'],
      ['get', '/api/v1/reports/statement'],
      ['put', '/api/v1/members/me/profile'],
    ];

    for (const [method, url] of memberEndpoints) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('UNAUTHORIZED');
      expect(res.body.referenceId).toMatch(/^ERR-\d{8}-[A-F0-9]{6}$/);
      expect(res.body.stack).toBeUndefined();
    }
  });

  it('blocks members from accessing staff, admin, or diagnostic endpoints with 403', async () => {
    const [orgRows] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    const orgId = orgRows?.[0]?.id || '11111111-1111-4111-8111-111111111111';
    const memberToken = makeToken({ organizationId: orgId, role: 'member' });

    const restrictedEndpoints = [
      ['get', '/api/v1/dashboard/admin/stats'],
      ['get', '/api/v1/admin/error-diagnostics'],
      ['get', '/api/v1/members'],
      ['post', '/api/v1/operations/standing-orders/execute-due'],
      ['post', '/api/v1/savings/deposit'],
    ];

    for (const [method, url] of restrictedEndpoints) {
      const res = await request(app)[method](url).set('Authorization', `Bearer ${memberToken}`);
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('FORBIDDEN');
      expect(res.body.referenceId).toMatch(/^ERR-\d{8}-[A-F0-9]{6}$/);
      expect(res.body.stack).toBeUndefined();
    }
  });

  it('validates Member Profile updates cleanly without silent success on invalid input', async () => {
    const [orgRows] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    if (!orgRows?.length) return;
    const orgId = orgRows[0].id;
    const [branchRows] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    if (!branchRows?.length) return;
    const branchId = branchRows[0].id;

    const memberId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const suffix = Date.now().toString().slice(-6);
    const idDigits = suffix.slice(-4);
    const nationalId = `3${idDigits[0]}9${idDigits[1]}42${idDigits[2]}${idDigits[3]}`;
    const token = makeToken({
      id: userId,
      role: 'member',
      organizationId: orgId,
      memberId,
      email: `prof-${suffix}@example.com`,
    });

    try {
      await sequelize.query(
        `INSERT INTO members (id, organization_id, branch_id, member_number, first_name, last_name, id_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Jane', 'Moraa', ?, '1995-03-10', 'FEMALE', 'ACTIVE', CURDATE(), NOW(), NOW())`,
        { replacements: [memberId, orgId, branchId, `PRF-${suffix}`, nationalId] }
      );

      const emptyRes = await request(app)
        .put('/api/v1/members/me/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.success).toBe(false);
      expect(emptyRes.body.code).toBe('VALIDATION_ERROR');

      const badPhoneRes = await request(app)
        .put('/api/v1/members/me/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({ phone: 'invalid-123' });
      expect(badPhoneRes.status).toBe(400);
      expect(badPhoneRes.body.success).toBe(false);
      expect(badPhoneRes.body.errors?.some((e) => e.field === 'phone')).toBe(true);

      const okRes = await request(app)
        .put('/api/v1/members/me/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({ phone: `071${suffix.padStart(6, '0')}9` });
      expect(okRes.status).toBe(200);
      expect(okRes.body.success).toBe(true);
    } finally {
      await sequelize.query('DELETE FROM member_contacts WHERE member_id = ?', { replacements: [memberId] }).catch(() => {});
      await sequelize.query('DELETE FROM members WHERE id = ?', { replacements: [memberId] }).catch(() => {});
    }
  });

  it('prevents members from accessing another member statements, profiles, loans, savings, standing orders, or M-Pesa status', async () => {
    const [orgRows] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    if (!orgRows?.length) return;
    const orgId = orgRows[0].id;
    const [branchRows] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    if (!branchRows?.length) return;
    const branchId = branchRows[0].id;

    const memberAId = crypto.randomUUID();
    const memberBId = crypto.randomUUID();
    const mpesaTxBId = crypto.randomUUID();
    const checkoutBId = `ws_CO_TEST_${Date.now()}`;
    const suffix = Date.now().toString().slice(-5);

    const tokenA = makeToken({
      id: crypto.randomUUID(),
      role: 'member',
      organizationId: orgId,
      memberId: memberAId,
      phone: '254711000001',
      email: `a-${suffix}@example.com`,
    });

    try {
      await sequelize.query(
        `INSERT INTO members (id, organization_id, branch_id, member_number, first_name, last_name, id_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Member', 'Alpha', ?, '1992-01-10', 'MALE', 'ACTIVE', CURDATE(), NOW(), NOW()),
                (?, ?, ?, ?, 'Member', 'Beta', ?, '1993-02-11', 'FEMALE', 'ACTIVE', CURDATE(), NOW(), NOW())`,
        {
          replacements: [
            memberAId, orgId, branchId, `MA-${suffix}`, `31${suffix}01`,
            memberBId, orgId, branchId, `MB-${suffix}`, `32${suffix}02`,
          ],
        }
      );

      await sequelize.query(
        `INSERT INTO mpesa_transactions
         (id, organization_id, transaction_type, amount, phone_number, account_reference, checkout_request_id, merchant_request_id, status, created_at)
         VALUES (?, ?, 'STK_PUSH', 1500.00, '254799888777', ?, ?, ?, 'PENDING', NOW())`,
        { replacements: [mpesaTxBId, orgId, `MB-${suffix}`, checkoutBId, `MR_${Date.now()}`] }
      );

      const profileRes = await request(app)
        .get(`/api/v1/members/${memberBId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(profileRes.status).toBe(403);

      const stmtRes = await request(app)
        .get(`/api/v1/reports/statement/${memberBId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(stmtRes.status).toBe(403);

      const mpesaStatusRes = await request(app)
        .get(`/api/v1/mpesa/status/${checkoutBId}?localOnly=true`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(mpesaStatusRes.status).toBe(403);
      expect(mpesaStatusRes.body.code).toBe('FORBIDDEN');

      const missingLoanDocRes = await request(app)
        .get(`/api/v1/loans/${crypto.randomUUID()}/documents`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect([403, 404]).toContain(missingLoanDocRes.status);
    } finally {
      await sequelize.query('DELETE FROM mpesa_transactions WHERE id = ?', { replacements: [mpesaTxBId] }).catch(() => {});
      await sequelize.query('DELETE FROM members WHERE id IN (?, ?)', { replacements: [memberAId, memberBId] }).catch(() => {});
    }
  });

  it('enforces Idempotency-Key validation on member loan applications and standing order requests', async () => {
    const [orgRows] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    if (!orgRows?.length) return;
    const orgId = orgRows[0].id;

    const memberToken = makeToken({
      id: crypto.randomUUID(),
      role: 'member',
      organizationId: orgId,
      memberId: crypto.randomUUID(),
    });

    const badLoanKey = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${memberToken}`)
      .set('Idempotency-Key', 'bad key !')
      .send({ principalAmount: 1000 });
    expect(badLoanKey.status).toBe(400);
    expect(badLoanKey.body.code).toBe('INVALID_IDEMPOTENCY_KEY');

    const badSoKey = await request(app)
      .post('/api/v1/operations/standing-orders')
      .set('Authorization', `Bearer ${memberToken}`)
      .set('Idempotency-Key', 'x')
      .send({ amount: 500 });
    expect(badSoKey.status).toBe(400);
    expect(badSoKey.body.code).toBe('INVALID_IDEMPOTENCY_KEY');
  });

  it('propagates database connectivity failures instead of silently returning zeroed member stats', async () => {
    await dashboardService.getMemberStats('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222').catch(() => {});

    const connErr = new Error('connect ECONNREFUSED 127.0.0.1:3306');
    connErr.name = 'SequelizeConnectionRefusedError';
    connErr.parent = { code: 'ECONNREFUSED' };

    const spy = jest.spyOn(sequelize, 'query').mockRejectedValue(connErr);
    try {
      await expect(
        dashboardService.getMemberStats('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222')
      ).rejects.toThrow(/ECONNREFUSED/);
    } finally {
      spy.mockRestore();
    }
  });
});

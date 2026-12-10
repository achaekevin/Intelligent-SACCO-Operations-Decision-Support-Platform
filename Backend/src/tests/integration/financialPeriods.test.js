import { describe, it, expect, afterAll } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { sequelize } from '../../models/index.js';

describe('Financial Periods Management API', () => {
  const app = createApp();
  const orgB = '22222222-2222-4222-8222-222222222222';

  const makeToken = (overrides = {}) =>
    jwt.sign(
      {
        id: '33333333-3333-4333-8333-333333333333',
        email: 'admin@org.example',
        name: 'SACCO Admin',
        role: 'sacco_admin',
        organizationId: orgB,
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

  it('allows creating, editing, and deleting an open financial period while blocking invalid dates, non-permitted roles, and closed periods', async () => {
    const [orgRows] = await sequelize.query(`SELECT id FROM organizations LIMIT 1`);
    if (!orgRows?.length) return;
    const realOrgId = orgRows[0].id;
    const adminToken = makeToken({ role: 'sacco_admin', organizationId: realOrgId });
    const memberToken = makeToken({ role: 'member', organizationId: realOrgId });
    const otherOrgAdminToken = makeToken({ role: 'sacco_admin', organizationId: orgB });
    let createdPeriodId = null;
    let closedPeriodId = null;

    try {
      const badDateRes = await request(app)
        .post('/api/v1/accounting/periods')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ periodName: 'Invalid Range', startDate: '2029-06-01', endDate: '2029-01-01' });
      expect(badDateRes.status).toBe(400);

      const createRes = await request(app)
        .post('/api/v1/accounting/periods')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ periodName: 'Test Q1 2029', startDate: '2029-01-01', endDate: '2029-03-31' });
      expect(createRes.status).toBe(201);
      createdPeriodId = createRes.body.data.id;

      const memberEdit = await request(app)
        .put(`/api/v1/accounting/periods/${createdPeriodId}`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ periodName: 'Hacked' });
      expect(memberEdit.status).toBe(403);

      const crossOrgEdit = await request(app)
        .put(`/api/v1/accounting/periods/${createdPeriodId}`)
        .set('Authorization', `Bearer ${otherOrgAdminToken}`)
        .send({ periodName: 'Cross Tenant Edit' });
      expect(crossOrgEdit.status).toBe(404);

      const editRes = await request(app)
        .put(`/api/v1/accounting/periods/${createdPeriodId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ periodName: 'Corrected Q1 2029', startDate: '2029-01-05', endDate: '2029-04-05' });
      expect(editRes.status).toBe(200);
      expect(editRes.body.data.periodName).toBe('Corrected Q1 2029');
      expect(editRes.body.data.startDate).toBe('2029-01-05');
      expect(editRes.body.data.endDate).toBe('2029-04-05');

      const delRes = await request(app)
        .delete(`/api/v1/accounting/periods/${createdPeriodId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(200);
      createdPeriodId = null;

      const closedCreateRes = await request(app)
        .post('/api/v1/accounting/periods')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ periodName: 'Test Closed Lock 2029', startDate: '2029-05-01', endDate: '2029-05-31' });
      expect(closedCreateRes.status).toBe(201);
      closedPeriodId = closedCreateRes.body.data.id;

      const closeRes = await request(app)
        .post(`/api/v1/accounting/periods/${closedPeriodId}/close`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ closingNotes: 'Lock period for test' });
      expect(closeRes.status).toBe(200);

      const editClosedRes = await request(app)
        .put(`/api/v1/accounting/periods/${closedPeriodId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ periodName: 'Should Fail' });
      expect(editClosedRes.status).toBe(400);

      const deleteClosedRes = await request(app)
        .delete(`/api/v1/accounting/periods/${closedPeriodId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteClosedRes.status).toBe(400);
    } finally {
      if (createdPeriodId) {
        await sequelize.query(`DELETE FROM financial_periods WHERE id = ?`, { replacements: [createdPeriodId] }).catch(() => {});
      }
      if (closedPeriodId) {
        await sequelize.query(`DELETE FROM financial_periods WHERE id = ?`, { replacements: [closedPeriodId] }).catch(() => {});
      }
    }
  });
});

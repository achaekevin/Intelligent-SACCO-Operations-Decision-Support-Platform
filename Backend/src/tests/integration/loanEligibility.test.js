import { describe, it, expect, afterAll } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { sequelize } from '../../models/index.js';

describe('Loan Eligibility Assessment API', () => {
  const app = createApp();
  const orgB = '22222222-2222-4222-8222-222222222222';

  const makeToken = (overrides = {}) =>
    jwt.sign(
      {
        id: '33333333-3333-4333-8333-333333333333',
        email: 'staff@org.example',
        name: 'SACCO Staff',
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

  it('evaluates member loan eligibility across permitted staff roles, enforces RBAC and tenant isolation, and handles blank numeric inputs safely', async () => {
    const [orgRows] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    if (!orgRows?.length) return;
    const realOrgId = orgRows[0].id;

    const saccoAdminToken = makeToken({ role: 'sacco_admin', organizationId: realOrgId });
    const clampedMembersRes = await request(app)
      .get('/api/v1/members?limit=200&status=active')
      .set('Authorization', `Bearer ${saccoAdminToken}`);
    expect(clampedMembersRes.status).toBe(200);

    const membersRes = await request(app)
      .get('/api/v1/members?limit=10')
      .set('Authorization', `Bearer ${saccoAdminToken}`);
    expect(membersRes.status).toBe(200);
    const members = membersRes.body?.data || [];
    if (members.length === 0) return;

    const targetMember = members[0];

    const productsRes = await request(app)
      .get('/api/v1/loans/products')
      .set('Authorization', `Bearer ${saccoAdminToken}`);
    expect(productsRes.status).toBe(200);
    const products = productsRes.body?.data || [];

    for (const allowedRole of ['sacco_admin', 'admin', 'manager', 'branch_manager', 'loan_officer', 'credit_officer']) {
      const roleToken = makeToken({ role: allowedRole, organizationId: realOrgId });
      const res = await request(app)
        .post('/api/v1/enterprise/loans/evaluate-eligibility')
        .set('Authorization', `Bearer ${roleToken}`)
        .send({
          memberId: targetMember.id,
          requestedAmount: 100000,
          monthlyIncome: 60000,
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.memberId).toBe(targetMember.id);
      expect(typeof res.body.data.isEligible).toBe('boolean');
      expect(typeof res.body.data.eligibleAmount).toBe('number');
      expect(Array.isArray(res.body.data.reasons)).toBe(true);
    }

    for (const blockedRole of ['member', 'accountant']) {
      const blockedToken = makeToken({ role: blockedRole, organizationId: realOrgId });
      const blockedRes = await request(app)
        .post('/api/v1/enterprise/loans/evaluate-eligibility')
        .set('Authorization', `Bearer ${blockedToken}`)
        .send({ memberId: targetMember.id, requestedAmount: 50000, monthlyIncome: 30000 });
      expect(blockedRes.status).toBe(403);
    }

    const missingMemberRes = await request(app)
      .post('/api/v1/enterprise/loans/evaluate-eligibility')
      .set('Authorization', `Bearer ${saccoAdminToken}`)
      .send({ requestedAmount: 50000, monthlyIncome: 30000 });
    expect(missingMemberRes.status).toBe(400);

    const blankNumericRes = await request(app)
      .post('/api/v1/enterprise/loans/evaluate-eligibility')
      .set('Authorization', `Bearer ${saccoAdminToken}`)
      .send({
        memberId: targetMember.id,
        requestedAmount: '',
        monthlyIncome: null,
      });
    expect(blankNumericRes.status).toBe(200);
    expect(blankNumericRes.body.data.requestedAmount).toBe(0);
    expect(blankNumericRes.body.data.declaredIncome).toBe(0);

    const invalidNumericRes = await request(app)
      .post('/api/v1/enterprise/loans/evaluate-eligibility')
      .set('Authorization', `Bearer ${saccoAdminToken}`)
      .send({
        memberId: targetMember.id,
        requestedAmount: 'not-a-number',
        monthlyIncome: 50000,
      });
    expect(invalidNumericRes.status).toBe(400);

    const crossTenantToken = makeToken({ role: 'sacco_admin', organizationId: orgB });
    const crossTenantRes = await request(app)
      .post('/api/v1/enterprise/loans/evaluate-eligibility')
      .set('Authorization', `Bearer ${crossTenantToken}`)
      .send({
        memberId: targetMember.id,
        requestedAmount: 50000,
        monthlyIncome: 50000,
      });
    expect(crossTenantRes.status).toBe(404);

    if (products.length > 0) {
      const selectedProduct = products.find((p) => Number(p.multiplierOfSavings) > 0) || products[0];
      const productEvalRes = await request(app)
        .post('/api/v1/enterprise/loans/evaluate-eligibility')
        .set('Authorization', `Bearer ${saccoAdminToken}`)
        .send({
          memberId: targetMember.id,
          loanProductId: selectedProduct.id,
          requestedAmount: selectedProduct.minAmount || 20000,
          monthlyIncome: 80000,
        });
      expect(productEvalRes.status).toBe(200);
      expect(productEvalRes.body.data.productName).toBe(selectedProduct.name);
      expect(productEvalRes.body.data.productMultiplier).toBe(Number(selectedProduct.multiplierOfSavings ?? 3));
    }
  }, 60000);
});

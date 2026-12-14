import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';
import createApp from '../../app.js';
import { sequelize } from '../../models/index.js';

describe('Public Landing Product Catalog & Inquiry Endpoints', () => {
  const app = createApp();
  const createdInquiryIds = [];
  const testRunTag = `pubtest-${Date.now()}`;

  afterAll(async () => {
    if (createdInquiryIds.length > 0) {
      await sequelize
        .query('DELETE FROM public_inquiries WHERE id IN (:ids)', {
          replacements: { ids: createdInquiryIds },
        })
        .catch(() => {});
    }
    await sequelize
      .query('DELETE FROM public_inquiries WHERE email LIKE :pattern', {
        replacements: { pattern: `%${testRunTag}%` },
      })
      .catch(() => {});
    try {
      await sequelize.close();
    } catch {
      // ignore close errors
    }
  });

  it('GET /api/v1/public/products returns active products without exposing member PII', async () => {
    const res = await request(app).get('/api/v1/public/products');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const data = res.body.data;
    expect(data).toBeTruthy();
    expect(data.organization).toBeTruthy();
    expect(typeof data.organization.name).toBe('string');
    expect(Array.isArray(data.loanProducts)).toBe(true);
    expect(Array.isArray(data.savingsProducts)).toBe(true);

    for (const product of data.loanProducts) {
      expect(typeof product.name).toBe('string');
      expect(typeof product.interestRate).toBe('number');
      expect(typeof product.minAmount).toBe('number');
      expect(typeof product.maxAmount).toBe('number');
      expect(typeof product.minTermMonths).toBe('number');
      expect(typeof product.maxTermMonths).toBe('number');
      expect(product).not.toHaveProperty('memberId');
      expect(product).not.toHaveProperty('passwordHash');
    }

    for (const sp of data.savingsProducts) {
      expect(typeof sp.name).toBe('string');
      expect(typeof sp.interestRate).toBe('number');
      expect(sp).not.toHaveProperty('memberId');
    }
  });

  it('POST /api/v1/public/inquiries rejects invalid payload', async () => {
    const res = await request(app)
      .post('/api/v1/public/inquiries')
      .send({
        fullName: 'A',
        email: 'invalid-email',
        message: 'short',
      });

    expect([400, 422]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/v1/public/inquiries traps honeypot bots without persisting inquiry', async () => {
    const botEmail = `bot-${testRunTag}@example.com`;
    const res = await request(app)
      .post('/api/v1/public/inquiries')
      .send({
        fullName: 'Automated Spambot',
        email: botEmail,
        category: 'MEMBERSHIP',
        message: 'Spam automated message longer than ten characters.',
        _gotcha: 'http://spam-bot.example',
      });

    expect([200, 202, 400, 403, 422]).toContain(res.status);
    const [rows] = await sequelize
      .query('SELECT id FROM public_inquiries WHERE email = ?', { replacements: [botEmail] })
      .catch(() => [[]]);
    expect(rows.length).toBe(0);
  });

  it('POST /api/v1/public/inquiries persists valid inquiry and returns INQ reference', async () => {
    const visitorEmail = `hr-${testRunTag}@company.co.ke`;
    const res = await request(app)
      .post('/api/v1/public/inquiries')
      .send({
        fullName: 'Wanjiku Kamau',
        email: visitorEmail,
        phone: '+254712345678',
        employerOrChama: 'Nyamira Teachers Co-op Ltd',
        category: 'EMPLOYER_CHECKOFF',
        message: 'We would like information on enrolling 45 staff members into monthly payroll check-off.',
        sourcePage: 'support',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeTruthy();
    expect(res.body.data.inquiryNumber).toMatch(/^INQ-/);
    expect(res.body.data.status).toBe('NEW');
    createdInquiryIds.push(res.body.data.id);

    const [rows] = await sequelize.query(
      'SELECT inquiry_number, full_name, email, category, status FROM public_inquiries WHERE id = ? LIMIT 1',
      { replacements: [res.body.data.id] }
    );
    expect(rows.length).toBe(1);
    expect(rows[0].inquiry_number).toBe(res.body.data.inquiryNumber);
    expect(rows[0].category).toBe('EMPLOYER_CHECKOFF');
    expect(rows[0].status).toBe('NEW');
  });
});

import { describe, it, expect, jest, afterAll } from '@jest/globals';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import requestContext from '../../middlewares/requestContext.js';
import errorHandler from '../../middlewares/errorHandler.js';
import requireIdempotency from '../../middlewares/idempotency.js';
import {
  BadRequestError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  RequestTimeoutError,
  UnprocessableEntityError,
  RateLimitError,
  BadGatewayError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { sanitizeLogMessage } from '../../utils/logger.js';
import { sequelize } from '../../models/index.js';
import mpesaService from '../../services/mpesaService.js';

describe('System-Wide Error Handling, Diagnostics & Financial Protections', () => {
  const app = createApp();
  const orgA = '11111111-1111-4111-8111-111111111111';
  const orgB = '22222222-2222-4222-8222-222222222222';

  const makeToken = (overrides = {}) =>
    jwt.sign(
      {
        id: '33333333-3333-4333-8333-333333333333',
        email: 'admin@org-a.example',
        name: 'Org A Admin',
        role: 'sacco_admin',
        organizationId: orgA,
        permissions: [],
        ...overrides,
      },
      getJwtAccessSecret(),
      { expiresIn: '15m' }
    );

  const buildErrorTestApp = () => {
    const testApp = express();
    testApp.use(requestContext);
    testApp.use(express.json());
    testApp.get('/t/400', (req, res, next) => next(new BadRequestError('Invalid query payload')));
    testApp.get('/t/401', (req, res, next) => next(new UnauthorizedError('Authentication required')));
    testApp.get('/t/403', (req, res, next) => next(new ForbiddenError('Insufficient permission')));
    testApp.get('/t/404', (req, res, next) => next(new NotFoundError('Record not found')));
    testApp.get('/t/408', (req, res, next) => next(new RequestTimeoutError()));
    testApp.get('/t/422', (req, res, next) =>
      next(new UnprocessableEntityError('Business rule validation failed', [{ field: 'amount', message: 'Exceeds daily limit' }]))
    );
    testApp.get('/t/429', (req, res, next) => next(new RateLimitError()));
    testApp.get('/t/502', (req, res, next) => next(new BadGatewayError()));
    testApp.get('/t/503', (req, res, next) => next(new ServiceUnavailableError()));
    testApp.get('/t/db-down', (req, res, next) => {
      const err = new Error('connect ECONNREFUSED 127.0.0.1:3306 SELECT * FROM users WHERE password="secret"');
      err.name = 'SequelizeConnectionRefusedError';
      err.parent = { code: 'ECONNREFUSED' };
      next(err);
    });
    testApp.get('/t/unexpected', (req, res, next) => {
      next(new Error('SELECT * FROM users WHERE password=123 at C:\\secret\\path'));
    });

    let executionCount = 0;
    testApp.post('/t/idempotent-tx', requireIdempotency('test_deposit'), (req, res) => {
      executionCount += 1;
      return res.status(201).json({ success: true, executionCount, amount: req.body.amount });
    });

    testApp.use(errorHandler);
    return testApp;
  };

  afterAll(async () => {
    try {
      await sequelize.close();
    } catch {
      // Ignore if already closed
    }
  });

  describe('Centralized Error Middleware & Safe Serialization', () => {
    const testApp = buildErrorTestApp();

    it.each([
      ['/t/400', 400, 'BAD_REQUEST'],
      ['/t/401', 401, 'UNAUTHORIZED'],
      ['/t/403', 403, 'FORBIDDEN'],
      ['/t/404', 404, 'NOT_FOUND'],
      ['/t/408', 408, 'REQUEST_TIMEOUT'],
      ['/t/422', 422, 'UNPROCESSABLE_ENTITY'],
      ['/t/429', 429, 'TOO_MANY_REQUESTS'],
      ['/t/502', 502, 'BAD_GATEWAY'],
      ['/t/503', 503, 'SERVICE_UNAVAILABLE'],
    ])('returns standardized envelope for %s (%i)', async (url, expectedStatus, expectedCode) => {
      const res = await request(testApp).get(url).set('X-Request-Id', 'REQ-TEST-CASE-01');
      expect(res.status).toBe(expectedStatus);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe(expectedCode);
      expect(res.body.referenceId).toMatch(/^ERR-\d{8}-[A-F0-9]{6}$/);
      expect(res.body.timestamp).toBeTruthy();
      expect(res.headers['x-request-id']).toBe('REQ-TEST-CASE-01');
      expect(res.headers['x-error-reference-id']).toBe(res.body.referenceId);
      expect(res.body.stack).toBeUndefined();
    });

    it('maps database connection failures to 503 and redacts internal SQL/credentials', async () => {
      const res = await request(testApp).get('/t/db-down');
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
      expect(res.body.message).not.toMatch(/SELECT|ECONNREFUSED|3306|password/i);
      expect(res.body.stack).toBeUndefined();
    });

    it('redacts internal server paths and SQL details on unexpected 500 errors', async () => {
      const res = await request(testApp).get('/t/unexpected');
      expect(res.status).toBe(500);
      expect(res.body.code).toBe('INTERNAL_SERVER_ERROR');
      expect(res.body.message).not.toMatch(/SELECT|password|secret/i);
      expect(res.body.stack).toBeUndefined();
    });

    it('returns structured 400 INVALID_JSON when request body is malformed JSON', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"email": "broken');
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('INVALID_JSON');
      expect(res.body.referenceId).toMatch(/^ERR-\d{8}-[A-F0-9]{6}$/);
    });

    it('returns standardized 404 with referenceId on missing API routes', async () => {
      const res = await request(app).get('/api/v1/this-route-does-not-exist');
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('NOT_FOUND');
      expect(res.body.referenceId).toMatch(/^ERR-\d{8}-[A-F0-9]{6}$/);
    });

    it('prevents log injection via carriage return/newline characters', () => {
      const clean = sanitizeLogMessage('POST /login\r\nFAKE_LOG: ADMIN BYPASS\t123');
      expect(clean).not.toContain('\n');
      expect(clean).not.toContain('\r');
      expect(clean).not.toContain('\t');
    });
  });

  describe('Role-Based Error Diagnostics & Tenant Isolation', () => {
    it('blocks non-admin roles (manager, accountant, loan_officer, member) from error diagnostics endpoints', async () => {
      for (const role of ['manager', 'accountant', 'loan_officer', 'member']) {
        const token = makeToken({ role, organizationId: orgA });
        const listRes = await request(app)
          .get('/api/v1/admin/error-diagnostics')
          .set('Authorization', `Bearer ${token}`);
        expect(listRes.status).toBe(403);
        expect(listRes.body.code).toBe('FORBIDDEN');
        expect(listRes.body.referenceId).toBeTruthy();

        const lookupRes = await request(app)
          .get(`/api/v1/admin/error-diagnostics/${listRes.body.referenceId}`)
          .set('Authorization', `Bearer ${token}`);
        expect(lookupRes.status).toBe(403);
      }
    });

    it('lets same-tenant sacco_admin inspect error by referenceId without stack leakage while isolating other tenants', async () => {
      const memberTokenOrgA = makeToken({ id: '44444444-4444-4444-8444-444444444444', role: 'member', organizationId: orgA });
      const adminTokenOrgA = makeToken({ role: 'sacco_admin', organizationId: orgA });
      const adminTokenOrgB = makeToken({ role: 'sacco_admin', organizationId: orgB });

      const forbiddenTrigger = await request(app)
        .get('/api/v1/admin/settings')
        .set('Authorization', `Bearer ${memberTokenOrgA}`);
      expect(forbiddenTrigger.status).toBe(403);
      const refId = forbiddenTrigger.body.referenceId;
      expect(refId).toMatch(/^ERR-\d{8}-[A-F0-9]{6}$/);

      const adminLookupA = await request(app)
        .get(`/api/v1/admin/error-diagnostics/${refId}`)
        .set('Authorization', `Bearer ${adminTokenOrgA}`);
      expect(adminLookupA.status).toBe(200);
      expect(adminLookupA.body.data.referenceId).toBe(refId);
      expect(adminLookupA.body.data.statusCode).toBe(403);
      expect(adminLookupA.body.data.stack).toBeUndefined();
      expect(adminLookupA.body.data.stack_trace).toBeUndefined();

      const adminLookupB = await request(app)
        .get(`/api/v1/admin/error-diagnostics/${refId}`)
        .set('Authorization', `Bearer ${adminTokenOrgB}`);
      expect(adminLookupB.status).toBe(404);
    });
  });

  describe('Financial Idempotency & Unknown Outcome Protection', () => {
    const testApp = buildErrorTestApp();

    it('replays original response on duplicate Idempotency-Key without re-executing handler', async () => {
      const key = `TXN-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`;
      try {
        const first = await request(testApp)
          .post('/t/idempotent-tx')
          .set('Idempotency-Key', key)
          .send({ amount: 5000 });
        expect(first.status).toBe(201);
        expect(first.body.executionCount).toBe(1);

        const second = await request(testApp)
          .post('/t/idempotent-tx')
          .set('Idempotency-Key', key)
          .send({ amount: 5000 });
        expect(second.status).toBe(201);
        expect(second.headers['x-idempotent-replay']).toBe('true');
        expect(second.body.executionCount).toBe(1);

        const mismatch = await request(testApp)
          .post('/t/idempotent-tx')
          .set('Idempotency-Key', key)
          .send({ amount: 9000 });
        expect(mismatch.status).toBe(409);
        expect(mismatch.body.code).toBe('IDEMPOTENCY_KEY_MISMATCH');
      } finally {
        await sequelize.query('DELETE FROM idempotency_keys WHERE idempotency_key IN (?, ?)', {
          replacements: [key, 'TXN-1111222233334444'],
        }).catch(() => {});
      }
    });

    it('rejects malformed Idempotency-Key values cleanly with 400', async () => {
      const res = await request(testApp)
        .post('/t/idempotent-tx')
        .set('Idempotency-Key', 'bad key!')
        .send({ amount: 100 });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_IDEMPOTENCY_KEY');
    });

    it('translates Daraja upstream timeouts into safe 408 timeout error without leaking secrets', () => {
      const translated = mpesaService._translateDarajaError(
        Object.assign(new Error('timeout of 15000ms exceeded'), { code: 'ECONNABORTED', isAxiosError: true }),
        'M-Pesa STK Push request'
      );
      expect(translated.statusCode).toBe(408);
      expect(translated.code).toBe('REQUEST_TIMEOUT');
      expect(translated.message).toMatch(/Verify transaction status/i);
    });
  });
});

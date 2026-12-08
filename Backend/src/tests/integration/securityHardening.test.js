import { describe, it, expect, jest, afterAll } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import {
  getJwtAccessSecret,
  getJwtRefreshSecret,
  sanitizeLogData,
  generateSecureTempPassword,
  sanitizePlainText,
  honeypotGuard,
  detectFileMagicMime,
  verifyUploadedFilesMiddleware,
  resolveContainedPath,
} from '../../utils/security.js';
import { sequelize } from '../../models/index.js';

describe('Security Hardening Verification', () => {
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

  afterAll(async () => {
    try {
      await sequelize.close();
    } catch {
      // Ignore if already closed
    }
  });

  describe('Secrets & Log Sanitization', () => {
    it('throws when JWT secrets are unset outside test mode', () => {
      const prevEnv = process.env.NODE_ENV;
      const prevAccess = process.env.JWT_ACCESS_SECRET;
      const prevRefresh = process.env.JWT_REFRESH_SECRET;
      const prevJwt = process.env.JWT_SECRET;
      try {
        process.env.NODE_ENV = 'production';
        delete process.env.JWT_ACCESS_SECRET;
        delete process.env.JWT_REFRESH_SECRET;
        delete process.env.JWT_SECRET;
        expect(() => getJwtAccessSecret()).toThrow(/FATAL/);
        expect(() => getJwtRefreshSecret()).toThrow(/FATAL/);
      } finally {
        process.env.NODE_ENV = prevEnv;
        if (prevAccess !== undefined) process.env.JWT_ACCESS_SECRET = prevAccess;
        if (prevRefresh !== undefined) process.env.JWT_REFRESH_SECRET = prevRefresh;
        if (prevJwt !== undefined) process.env.JWT_SECRET = prevJwt;
      }
    });

    it('redacts sensitive credential keys recursively from log payloads', () => {
      const sanitized = sanitizeLogData({
        email: 'member@sacco.co.ke',
        password: 'PlainPassword123!',
        nested: {
          currentPassword: 'old',
          pin: '1234',
          apiKey: 'secret-key',
          note: 'safe',
        },
      });
      expect(sanitized.email).toBe('member@sacco.co.ke');
      expect(sanitized.password).toBe('[REDACTED]');
      expect(sanitized.nested.currentPassword).toBe('[REDACTED]');
      expect(sanitized.nested.pin).toBe('[REDACTED]');
      expect(sanitized.nested.apiKey).toBe('[REDACTED]');
      expect(sanitized.nested.note).toBe('safe');
    });

    it('generates cryptographically strong temporary passwords', () => {
      const pwd = generateSecureTempPassword(12);
      expect(pwd).toHaveLength(12);
      expect(/[A-Z]/.test(pwd)).toBe(true);
      expect(/[a-z]/.test(pwd)).toBe(true);
      expect(/[0-9]/.test(pwd)).toBe(true);
      expect(/[@#$!%*?&]/.test(pwd)).toBe(true);
    });
  });

  describe('XSS & Bot Honeypot Protection', () => {
    it('strips dangerous script and event tags from plain text', () => {
      const clean = sanitizePlainText('<script>alert(1)</script><img src=x onerror=alert(2)>Member Note');
      expect(clean).not.toContain('<script>');
      expect(clean).not.toContain('onerror');
      expect(clean).toContain('Member Note');
    });

    it('blocks honeypot submissions containing non-empty trap value and strips empty traps', () => {
      const guard = honeypotGuard(['companyWebsite']);
      const botReq = { originalUrl: '/api/v1/auth/login', ip: '127.0.0.1', body: { email: 'a@b.com', companyWebsite: 'http://bot.example' } };
      const botNext = jest.fn();
      guard(botReq, {}, botNext);
      expect(botNext).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));

      const humanReq = { originalUrl: '/api/v1/auth/login', ip: '127.0.0.1', body: { email: 'a@b.com', companyWebsite: '' } };
      const humanNext = jest.fn();
      guard(humanReq, {}, humanNext);
      expect(humanNext).toHaveBeenCalledWith();
      expect(humanReq.body.companyWebsite).toBeUndefined();
    });
  });

  describe('File Upload Magic-Byte & Path Containment', () => {
    it('accepts authentic PDF header and rejects spoofed HTML disguised as PNG', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sacco-upload-sec-'));
      const pdfFile = path.join(tmpDir, 'valid.pdf');
      const spoofFile = path.join(tmpDir, 'spoof.png');
      fs.writeFileSync(pdfFile, Buffer.from('%PDF-1.4\n%fakebody'));
      fs.writeFileSync(spoofFile, Buffer.from('<html><script>alert(1)</script></html>'));

      try {
        expect(detectFileMagicMime(pdfFile)).toBe('application/pdf');
        expect(detectFileMagicMime(spoofFile)).toBeNull();

        const middleware = verifyUploadedFilesMiddleware(['image/jpeg', 'image/png', 'application/pdf']);
        const okNext = jest.fn();
        middleware({ file: { path: pdfFile, originalname: 'doc.pdf', mimetype: 'application/pdf' } }, {}, okNext);
        expect(okNext).toHaveBeenCalledWith();
        expect(fs.existsSync(pdfFile)).toBe(true);

        const badNext = jest.fn();
        middleware({ file: { path: spoofFile, originalname: 'avatar.png', mimetype: 'image/png' } }, {}, badNext);
        expect(badNext).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
        expect(fs.existsSync(spoofFile)).toBe(false);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('normalizes basenames strictly inside allowed directory', () => {
      const base = path.resolve('/tmp/uploads/loan-documents');
      const resolved = resolveContainedPath(base, '../../etc/passwd');
      expect(resolved).toBe(path.join(base, 'passwd'));
      expect(() => resolveContainedPath(base, '')).toThrow();
    });
  });

  describe('HTTP Security Headers, Access Controls & Tenant Isolation', () => {
    it('sets restrictive security headers and removes unauthenticated /uploads exposure', async () => {
      const res = await request(app).get('/uploads/sensitive-kyc.pdf');
      expect(res.status).toBe(404);
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(res.headers['permissions-policy']).toContain('camera=()');
      expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    });

    it('prevents cross-tenant organization IDOR for sacco_admin', async () => {
      const token = makeToken({ role: 'sacco_admin', organizationId: orgA });

      const getOther = await request(app)
        .get(`/api/v1/organizations/${orgB}`)
        .set('Authorization', `Bearer ${token}`);
      expect(getOther.status).toBe(403);

      const putOther = await request(app)
        .put(`/api/v1/organizations/${orgB}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Hijacked SACCO' });
      expect(putOther.status).toBe(403);

      const patchStatus = await request(app)
        .patch(`/api/v1/organizations/${orgB}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'suspended' });
      expect(patchStatus.status).toBe(403);
    });

    it('disables public SACCO organization self-registration endpoints', async () => {
      const orgReg = await request(app)
        .post('/api/v1/organizations/register')
        .send({ name: 'Rogue SACCO' });
      expect(orgReg.status).toBe(403);

      const authReg = await request(app)
        .post('/api/v1/auth/register')
        .send({ orgName: 'Rogue SACCO' });
      expect(authReg.status).toBe(403);
    });

    it('rejects honeypot bot login attempts cleanly', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'user@example.com', password: 'Password@123', companyWebsite: 'https://spam.example' });
      expect(res.status).toBe(400);
    });

    it('allows reaching public /members/self-register without JWT and validates input via Joi', async () => {
      const res = await request(app)
        .post('/api/v1/members/self-register')
        .send({ firstName: 'A' });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('enforces Joi validation on accounting journal entry creation', async () => {
      const token = makeToken({ role: 'accountant', organizationId: orgA });
      const res = await request(app)
        .post('/api/v1/accounting/journal-entries')
        .set('Authorization', `Bearer ${token}`)
        .send({ lines: [] });
      expect(res.status).toBe(400);
    });
  });
});

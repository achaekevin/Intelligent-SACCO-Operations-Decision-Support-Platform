import { describe, it, expect, jest, afterAll } from '@jest/globals';
import crypto from 'crypto';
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
  generateTotpSecret,
  buildOtpAuthUri,
  verifyTotpCode,
  encryptBackupBuffer,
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
    it('accepts authentic PDF and PNG structures and rejects spoofed HTML disguised as PNG', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sacco-upload-sec-'));
      const pdfFile = path.join(tmpDir, 'valid.pdf');
      const pngFile = path.join(tmpDir, 'valid.png');
      const spoofFile = path.join(tmpDir, 'spoof.png');
      fs.writeFileSync(pdfFile, Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n'));

      const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const ihdrData = Buffer.alloc(13);
      ihdrData.writeUInt32BE(1, 0);
      ihdrData.writeUInt32BE(1, 4);
      ihdrData[8] = 8;
      ihdrData[9] = 2;
      const makeChunk = (type, data) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length, 0);
        return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
      };
      fs.writeFileSync(
        pngFile,
        Buffer.concat([
          pngSig,
          makeChunk('IHDR', ihdrData),
          makeChunk('IDAT', Buffer.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01])),
          makeChunk('IEND', Buffer.alloc(0)),
        ])
      );
      fs.writeFileSync(spoofFile, Buffer.from('<html><script>alert(1)</script></html>'));

      try {
        expect(detectFileMagicMime(pdfFile)).toBe('application/pdf');
        expect(detectFileMagicMime(pngFile)).toBe('image/png');
        expect(detectFileMagicMime(spoofFile)).toBeNull();

        const middleware = verifyUploadedFilesMiddleware(['image/jpeg', 'image/png', 'application/pdf']);
        const okPdfNext = jest.fn();
        middleware({ file: { path: pdfFile, originalname: 'doc.pdf', mimetype: 'application/pdf' } }, {}, okPdfNext);
        expect(okPdfNext).toHaveBeenCalledWith();
        expect(fs.existsSync(pdfFile)).toBe(true);

        const okPngNext = jest.fn();
        middleware({ file: { path: pngFile, originalname: 'id.png', mimetype: 'image/png' } }, {}, okPngNext);
        expect(okPngNext).toHaveBeenCalledWith();
        expect(fs.existsSync(pngFile)).toBe(true);

        const badNext = jest.fn();
        middleware({ file: { path: spoofFile, originalname: 'avatar.png', mimetype: 'image/png' } }, {}, badNext);
        expect(badNext).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
        expect(fs.existsSync(spoofFile)).toBe(false);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('rejects corrupt files, oversized image dimensions, and PDFs with active script content', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sacco-upload-corrupt-'));
      const corruptPdf = path.join(tmpDir, 'corrupt.pdf');
      const scriptedPdf = path.join(tmpDir, 'scripted.pdf');
      const corruptPng = path.join(tmpDir, 'corrupt.png');
      const bombPng = path.join(tmpDir, 'bomb.png');
      const corruptJpg = path.join(tmpDir, 'corrupt.jpg');

      fs.writeFileSync(corruptPdf, Buffer.from('%PDF-1.4\n%fakebody'));
      fs.writeFileSync(
        scriptedPdf,
        Buffer.from('%PDF-1.4\n1 0 obj\n<< /JS (alert(1)) /JavaScript true >>\nendobj\n%%EOF\n')
      );
      fs.writeFileSync(corruptPng, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]));

      const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const bombIhdr = Buffer.alloc(13);
      bombIhdr.writeUInt32BE(50000, 0);
      bombIhdr.writeUInt32BE(50000, 4);
      bombIhdr[8] = 8;
      bombIhdr[9] = 2;
      const makeChunk = (type, data) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length, 0);
        return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
      };
      fs.writeFileSync(
        bombPng,
        Buffer.concat([
          pngSig,
          makeChunk('IHDR', bombIhdr),
          makeChunk('IDAT', Buffer.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01])),
          makeChunk('IEND', Buffer.alloc(0)),
        ])
      );

      fs.writeFileSync(corruptJpg, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]));

      try {
        const middleware = verifyUploadedFilesMiddleware(['image/jpeg', 'image/png', 'application/pdf']);
        const cases = [
          { path: corruptPdf, originalname: 'corrupt.pdf', mimetype: 'application/pdf' },
          { path: scriptedPdf, originalname: 'scripted.pdf', mimetype: 'application/pdf' },
          { path: corruptPng, originalname: 'corrupt.png', mimetype: 'image/png' },
          { path: bombPng, originalname: 'bomb.png', mimetype: 'image/png' },
          { path: corruptJpg, originalname: 'corrupt.jpg', mimetype: 'image/jpeg' },
        ];

        for (const fileCase of cases) {
          const next = jest.fn();
          middleware({ file: fileCase }, {}, next);
          expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
          expect(fs.existsSync(fileCase.path)).toBe(false);
        }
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

  describe('2FA TOTP, Encrypted Backups, SASRA Compliance & Operations Hardening', () => {
    const computeCurrentTotp = (base32Secret) => {
      const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
      let bits = 0;
      let val = 0;
      const bytes = [];
      for (const ch of base32Secret) {
        const idx = alphabet.indexOf(ch);
        if (idx === -1) continue;
        val = (val << 5) | idx;
        bits += 5;
        if (bits >= 8) {
          bytes.push((val >>> (bits - 8)) & 255);
          bits -= 8;
        }
      }
      const step = Math.floor(Date.now() / 1000 / 30);
      const buf = Buffer.alloc(8);
      let c = BigInt(step);
      for (let i = 7; i >= 0; i -= 1) {
        buf[i] = Number(c & 0xffn);
        c >>= 8n;
      }
      const hmac = crypto.createHmac('sha1', Buffer.from(bytes)).update(buf).digest();
      const offset = hmac[hmac.length - 1] & 0x0f;
      const bin =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff);
      return String(bin % 1000000).padStart(6, '0');
    };

    it('generates RFC 6238 TOTP secrets, otpauth URIs, and validates 6-digit tokens', () => {
      const secret = generateTotpSecret();
      expect(secret).toMatch(/^[A-Z2-7]+$/);
      const uri = buildOtpAuthUri({ secret, email: 'admin@imara.co.ke' });
      expect(uri).toContain('otpauth://totp/');
      expect(uri).toContain(secret);

      const validCode = computeCurrentTotp(secret);
      expect(verifyTotpCode(secret, validCode)).toBe(true);
      expect(verifyTotpCode(secret, '000000' === validCode ? '000001' : '000000')).toBe(false);
      expect(verifyTotpCode(secret, '1234')).toBe(false);
    });

    it('encrypts backup buffers with SACCOENC1 header when key is configured', () => {
      const payload = Buffer.from(JSON.stringify({ members: 10 }), 'utf8');
      const unencrypted = encryptBackupBuffer(payload, '');
      expect(unencrypted.encrypted).toBe(false);
      expect(unencrypted.data.equals(payload)).toBe(true);

      const sealed = encryptBackupBuffer(payload, 'SaccoMasterBackupKey#2026');
      expect(sealed.encrypted).toBe(true);
      expect(sealed.data.subarray(0, 9).toString('utf8')).toBe('SACCOENC1');
      expect(sealed.data.equals(payload)).toBe(false);
    });

    it('returns SASRA PAR & Capital Adequacy report JSON and CSV and blocks members', async () => {
      const accountantToken = makeToken({ role: 'accountant', organizationId: orgA });
      const memberToken = makeToken({ role: 'member', organizationId: orgA });

      const forbiddenRes = await request(app)
        .get('/api/v1/reports/sasra')
        .set('Authorization', `Bearer ${memberToken}`);
      expect(forbiddenRes.status).toBe(403);

      const jsonRes = await request(app)
        .get('/api/v1/reports/sasra?format=json')
        .set('Authorization', `Bearer ${accountantToken}`);
      expect(jsonRes.status).toBe(200);
      expect(jsonRes.body.data).toHaveProperty('portfolio');
      expect(jsonRes.body.data).toHaveProperty('liquidity');
      expect(jsonRes.body.data).toHaveProperty('capitalAdequacy');
      expect(Array.isArray(jsonRes.body.data.agingBuckets)).toBe(true);
      expect(jsonRes.body.data.agingBuckets).toHaveLength(5);

      const csvRes = await request(app)
        .get('/api/v1/reports/sasra?format=csv')
        .set('Authorization', `Bearer ${accountantToken}`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
    });

    it('enforces validation and role checks across MFA, Dividends, Check-off, Standing Orders & M-Pesa', async () => {
      const adminToken = makeToken({ role: 'sacco_admin', organizationId: orgA });
      const memberToken = makeToken({ role: 'member', organizationId: orgA });

      const badMfa = await request(app)
        .post('/api/v1/auth/mfa/enable')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ code: '12' });
      expect(badMfa.status).toBe(400);

      const divMemberForbidden = await request(app)
        .post('/api/v1/operations/dividends/declare')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ financialYear: 2025, dividendRate: 10 });
      expect(divMemberForbidden.status).toBe(403);

      const badDividendRate = await request(app)
        .post('/api/v1/operations/dividends/declare')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ financialYear: 2025, dividendRate: 150 });
      expect(badDividendRate.status).toBe(400);

      const emptyCheckoff = await request(app)
        .post('/api/v1/operations/checkoff/batches')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ employerName: 'ACME Corp', payrollMonth: '2026-12', rows: [] });
      expect(emptyCheckoff.status).toBe(400);

      const badStandingOrder = await request(app)
        .post('/api/v1/operations/standing-orders')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ targetType: 'INVALID_TARGET', amount: 500 });
      expect(badStandingOrder.status).toBe(400);

      const badStk = await request(app)
        .post('/api/v1/mpesa/stk-push')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ phone: '123', amount: -5 });
      expect(badStk.status).toBe(400);

      const c2bBadAmount = await request(app)
        .post('/api/v1/mpesa/c2b/validation')
        .send({ TransAmount: 0, BillRefNumber: 'UNKNOWN', MSISDN: '254700000000' });
      expect(c2bBadAmount.status).toBe(200);
      expect(c2bBadAmount.body.ResultCode).toBe('C2B00013');
    });

    it('keeps unknown /api routes returning JSON 404 while serving SPA index for UI routes', async () => {
      const apiMissing = await request(app).get('/api/v1/non-existent-endpoint');
      expect(apiMissing.status).toBe(404);
      expect(apiMissing.body.success).toBe(false);

      const distIndex = path.resolve(process.cwd(), '../Frontend/dist/index.html');
      if (fs.existsSync(distIndex)) {
        const spaRes = await request(app).get('/dashboard');
        expect(spaRes.status).toBe(200);
        expect(spaRes.headers['content-type']).toContain('text/html');
        expect(spaRes.headers['content-security-policy']).toContain('fonts.googleapis.com');
      }
    });

    it('allows sacco_admin to create and permanently delete a user and denies all future access & old JWTs', async () => {
      const [orgRows] = await sequelize.query(`SELECT id FROM organizations LIMIT 1`);
      if (!orgRows?.length) return;
      const realOrgId = orgRows[0].id;
      const adminToken = makeToken({ role: 'sacco_admin', organizationId: realOrgId });
      const tempEmail = `temp-revoked-${Date.now()}@sacco.co.ke`;
      const tempPassword = 'TempUser@2026!';
      let createdUserId = null;

      try {
        // 1. Self-deletion blocked
        const selfDel = await request(app)
          .delete('/api/v1/users/33333333-3333-4333-8333-333333333333')
          .set('Authorization', `Bearer ${adminToken}`);
        expect(selfDel.status).toBe(400);

        // 2. Create user cleanly
        const createRes = await request(app)
          .post('/api/v1/users')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            firstName: 'Temp',
            lastName: 'Staff',
            email: tempEmail,
            phone: '+254712999888',
            role: 'loan_officer',
            password: tempPassword,
          });
        expect(createRes.status).toBe(201);
        createdUserId = createRes.body.data.id;

        // 3. Log in as new user and confirm JWT works
        const loginRes = await request(app)
          .post('/api/v1/auth/login')
          .send({ email: tempEmail, password: tempPassword });
        expect(loginRes.status).toBe(200);
        const { accessToken, refreshToken } = loginRes.body.data;

        const meBefore = await request(app)
          .get('/api/v1/auth/me')
          .set('Authorization', `Bearer ${accessToken}`);
        expect(meBefore.status).toBe(200);

        // 4. Non-admin cannot delete
        const memberDel = await request(app)
          .delete(`/api/v1/users/${createdUserId}`)
          .set('Authorization', `Bearer ${makeToken({ role: 'member', organizationId: realOrgId })}`);
        expect(memberDel.status).toBe(403);

        // 5. Admin permanently deletes user
        const delRes = await request(app)
          .delete(`/api/v1/users/${createdUserId}`)
          .set('Authorization', `Bearer ${adminToken}`);
        expect(delRes.status).toBe(200);

        // 6. Existing unexpired JWT is immediately rejected
        const meAfter = await request(app)
          .get('/api/v1/auth/me')
          .set('Authorization', `Bearer ${accessToken}`);
        expect(meAfter.status).toBe(401);

        // 7. Refresh token & future login attempts are permanently denied
        const refreshAfter = await request(app)
          .post('/api/v1/auth/refresh')
          .send({ userId: createdUserId, refreshToken });
        expect(refreshAfter.status).toBe(401);

        const loginAfter = await request(app)
          .post('/api/v1/auth/login')
          .send({ email: tempEmail, password: tempPassword });
        expect(loginAfter.status).toBe(401);
      } finally {
        if (createdUserId) {
          await sequelize.query(`DELETE FROM users WHERE id = ?`, { replacements: [createdUserId] }).catch(() => {});
          await sequelize.query(`DELETE FROM revoked_users WHERE user_id = ?`, { replacements: [createdUserId] }).catch(() => {});
        }
        await sequelize.query(`DELETE FROM audit_logs WHERE JSON_EXTRACT(new_values, '$.email') = ?`, { replacements: [tempEmail] }).catch(() => {});
      }
    });

    it('enforces role isolation on dashboard stats endpoints and supports branch-scoped manager stats', async () => {
      const [orgRows] = await sequelize.query(`SELECT id FROM organizations LIMIT 1`);
      const realOrgId = orgRows?.[0]?.id || orgA;
      const managerToken = makeToken({
        role: 'manager',
        organizationId: realOrgId,
        branchId: '22222222-2222-2222-2222-222222222222',
      });
      const memberToken = makeToken({ role: 'member', organizationId: realOrgId });

      const adminStatsAsManager = await request(app)
        .get('/api/v1/dashboard/admin/stats')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(adminStatsAsManager.status).toBe(403);

      const branchStatsAsManager = await request(app)
        .get('/api/v1/dashboard/branch-manager/stats')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(branchStatsAsManager.status).toBe(200);
      expect(branchStatsAsManager.body.data).toHaveProperty('branchKPIs');
      expect(branchStatsAsManager.body.data).toHaveProperty('staffPerformance');

      const branchStatsAsMember = await request(app)
        .get('/api/v1/dashboard/branch-manager/stats')
        .set('Authorization', `Bearer ${memberToken}`);
      expect(branchStatsAsMember.status).toBe(403);
    });

    it('allows member self-registration, immediate login, and access to member portal stats while blocking staff endpoints', async () => {
      const uniqueSuffix = Date.now();
      const sDigits = String(uniqueSuffix).slice(-4);
      const tempEmail = `self-reg-${uniqueSuffix}@example.com`;
      const tempPhone = `07${String(uniqueSuffix).slice(-8)}`;
      const tempNationalId = `3${sDigits[0]}8${sDigits[1]}47${sDigits[2]}${sDigits[3]}`;
      const tempPassword = 'MemberPass@2026!';
      let createdMemberId = null;
      let createdUserId = null;

      try {
        const regRes = await request(app)
          .post('/api/v1/members/self-register')
          .send({
            firstName: 'Wanjiku',
            lastName: 'Kamau',
            email: tempEmail,
            phone: `${tempPhone.slice(0, 4)} ${tempPhone.slice(4, 7)} ${tempPhone.slice(7)}`,
            nationalId: tempNationalId,
            dateOfBirth: '1996-05-14',
            address: 'Kisii Town, Kenya',
            password: tempPassword,
          });
        expect(regRes.status).toBe(201);
        expect(regRes.body.success).toBe(true);
        expect(regRes.body.data.status).toBe('active');
        expect(regRes.body.data.role).toBe('member');
        createdMemberId = regRes.body.data.id;

        const loginRes = await request(app)
          .post('/api/v1/auth/login')
          .send({ email: tempEmail, password: tempPassword });
        expect(loginRes.status).toBe(200);
        expect(loginRes.body.data.user.role).toBe('member');
        expect(loginRes.body.data.user.memberId).toBe(createdMemberId);
        createdUserId = loginRes.body.data.user.id;
        const memberJwt = loginRes.body.data.accessToken;

        const portalStatsRes = await request(app)
          .get('/api/v1/dashboard/member/stats')
          .set('Authorization', `Bearer ${memberJwt}`);
        expect(portalStatsRes.status).toBe(200);
        expect(portalStatsRes.body.data.memberNumber).toBe(regRes.body.data.memberNumber);
        expect(portalStatsRes.body.data.savingsBalance).toBe(0);
        expect(portalStatsRes.body.data.shareCapitalBalance).toBe(0);

        const portalRepaymentsRes = await request(app)
          .get('/api/v1/dashboard/member/repayments?memberId=another-member')
          .set('Authorization', `Bearer ${memberJwt}`);
        expect(portalRepaymentsRes.status).toBe(200);
        expect(portalRepaymentsRes.body.data).toEqual({
          repayments: [],
          debts: [],
          totalRepaid: 0,
          totalOutstanding: 0,
        });

        const adminForbiddenRes = await request(app)
          .get('/api/v1/dashboard/admin/stats')
          .set('Authorization', `Bearer ${memberJwt}`);
        expect(adminForbiddenRes.status).toBe(403);
      } finally {
        if (createdMemberId) {
          await sequelize.query(`DELETE FROM share_accounts WHERE member_id = ?`, { replacements: [createdMemberId] }).catch(() => {});
          await sequelize.query(`DELETE FROM savings_accounts WHERE member_id = ?`, { replacements: [createdMemberId] }).catch(() => {});
          await sequelize.query(`DELETE FROM member_addresses WHERE member_id = ?`, { replacements: [createdMemberId] }).catch(() => {});
          await sequelize.query(`DELETE FROM member_contacts WHERE member_id = ?`, { replacements: [createdMemberId] }).catch(() => {});
          await sequelize.query(`DELETE FROM members WHERE id = ?`, { replacements: [createdMemberId] }).catch(() => {});
        }
        if (createdUserId) {
          await sequelize.query(`DELETE FROM refresh_tokens WHERE user_id = ?`, { replacements: [createdUserId] }).catch(() => {});
          await sequelize.query(`DELETE FROM login_history WHERE user_id = ?`, { replacements: [createdUserId] }).catch(() => {});
          await sequelize.query(`DELETE FROM users WHERE id = ?`, { replacements: [createdUserId] }).catch(() => {});
        }
        await sequelize.query(`DELETE FROM audit_logs WHERE JSON_EXTRACT(new_values, '$.email') = ?`, { replacements: [tempEmail] }).catch(() => {});
      }
    });
  });
});

import { describe, it, expect, afterAll } from '@jest/globals';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { LOAN_DOC_UPLOAD_DIR } from '../../services/loanSnakeService.js';
import { sequelize } from '../../models/index.js';

describe('Smallholder Loan Rates, Member Application, Dashboard Approval & Verification Workflow', () => {
  const app = createApp();

  const makeToken = (overrides = {}) =>
    jwt.sign(
      {
        id: crypto.randomUUID(),
        email: 'user@sacco.example',
        name: 'SACCO User',
        role: 'sacco_admin',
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

  it('supports smallholder low-rate loan products, member portal application, admin approval, pre-disbursement verification, and clean disapproval', async () => {
    const [orgRows] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    if (!orgRows?.length) return;
    const orgId = orgRows[0].id;

    const [branchRows] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    if (!branchRows?.length) return;
    const branchId = branchRows[0].id;

    const testMemberId = crypto.randomUUID();
    const testUserId = crypto.randomUUID();
    const adminUserId = crypto.randomUUID();
    const otherAdminId = crypto.randomUUID();
    const uniqueSuffix = Date.now().toString().slice(-6);
    const createdAppIds = [];
    const uploadedFilesToRemove = [];

    const adminToken = makeToken({ id: adminUserId, role: 'sacco_admin', organizationId: orgId, email: 'admin@sacco.example' });
    const otherStaffToken = makeToken({ id: otherAdminId, role: 'sacco_admin', organizationId: orgId, email: 'disburser@sacco.example' });
    const memberToken = makeToken({
      id: testUserId,
      role: 'member',
      organizationId: orgId,
      memberId: testMemberId,
      email: `shb-${uniqueSuffix}@example.com`,
    });

    try {
      await sequelize.query(
        `INSERT INTO members (id, organization_id, branch_id, member_number, first_name, last_name, id_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Wanjiku', 'Kamau', ?, '1994-05-12', 'FEMALE', 'ACTIVE', CURDATE(), NOW(), NOW())`,
        { replacements: [testMemberId, orgId, branchId, `SHB-${uniqueSuffix}`, `ID${uniqueSuffix}`] }
      );

      const prodRes = await request(app)
        .get('/api/v1/loans/products')
        .set('Authorization', `Bearer ${memberToken}`);
      expect(prodRes.status).toBe(200);
      const products = prodRes.body?.data || [];
      const smallholderProd = products.find((p) => String(p.code || '').toUpperCase() === 'LN-SHB');
      expect(smallholderProd).toBeTruthy();
      expect(Number(smallholderProd.interestRate)).toBeLessThanOrEqual(8.5);
      expect(Number(smallholderProd.minAmount)).toBeLessThanOrEqual(500);
      expect(Number(smallholderProd.multiplierOfSavings)).toBe(0);

      const applyRes = await request(app)
        .post('/api/v1/loans/apply')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          loanProductId: smallholderProd.id,
          principalAmount: 2500,
          termMonths: 6,
          purpose: 'Restocking green vegetables and poultry feed stall',
          disbursementMethod: 'account_credit',
          intakeChannel: 'MEMBER_PORTAL',
          confirmAccuracy: true,
          applicantDetails: {
            fullName: 'Wanjiku Kamau',
            phone: '0712345678',
            nationalId: `ID${uniqueSuffix}`,
            occupationOrBusiness: 'Smallholder Vegetable Trader',
            monthlyIncome: 18000,
            physicalAddress: 'Kisii Daraja Mbili Market',
          },
        });
      expect(applyRes.status).toBe(201);
      const createdApp = applyRes.body.data;
      createdAppIds.push(createdApp.id);
      expect(createdApp.intakeChannel).toBe('MEMBER_PORTAL');
      expect(createdApp.status).toBe('pending');
      expect(createdApp.totalInterest).toBeGreaterThan(0);
      expect(createdApp.totalRepayable).toBeGreaterThan(2500);
      expect(createdApp.detailsConfirmedByMember).toBe(true);
      expect(createdApp.applicantDetails.occupationOrBusiness).toBe('Smallholder Vegetable Trader');

      const adminListRes = await request(app)
        .get('/api/v1/loans?limit=30')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminListRes.status).toBe(200);
      const foundInQueue = (adminListRes.body.data || []).find((l) => l.id === createdApp.id);
      expect(foundInQueue).toBeTruthy();

      const approveRes = await request(app)
        .patch(`/api/v1/loans/${createdApp.id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ notes: 'Approved for smallholder verification stage' });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.status).toBe('approved');

      const blockedDisburseRes = await request(app)
        .patch(`/api/v1/loans/${createdApp.id}/disburse`)
        .set('Authorization', `Bearer ${otherStaffToken}`)
        .set('Idempotency-Key', `DISB-BLK-${uniqueSuffix}`)
        .send({ disbursementMethod: 'account_credit', disbursementReference: `REF-${uniqueSuffix}` });
      expect(blockedDisburseRes.status).toBe(400);

      const updateDetailsRes = await request(app)
        .patch(`/api/v1/loans/${createdApp.id}/applicant-details`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          fullName: 'Wanjiku Kamau',
          phone: '0712345678',
          nationalId: `ID${uniqueSuffix}`,
          occupationOrBusiness: 'Certified Fresh Produce Stall',
          monthlyIncome: 22000,
          physicalAddress: 'Kisii Town Market Stall 14',
          confirmAccuracy: true,
        });
      expect(updateDetailsRes.status).toBe(200);
      expect(updateDetailsRes.body.data.applicantDetails.occupationOrBusiness).toBe('Certified Fresh Produce Stall');

      const docsListRes = await request(app)
        .get(`/api/v1/loans/${createdApp.id}/documents`)
        .set('Authorization', `Bearer ${memberToken}`);
      expect(docsListRes.status).toBe(200);
      const requiredDocs = (docsListRes.body.data?.documents || []).filter((d) => d.isRequired);
      expect(requiredDocs.length).toBeGreaterThan(0);

      const samplePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
      for (const reqDoc of requiredDocs) {
        const upRes = await request(app)
          .post(`/api/v1/loans/${createdApp.id}/documents`)
          .set('Authorization', `Bearer ${memberToken}`)
          .field('documentId', reqDoc.id)
          .field('documentType', reqDoc.documentType)
          .attach('file', samplePdf, { filename: `${reqDoc.documentType}.pdf`, contentType: 'application/pdf' });
        expect(upRes.status).toBe(201);
      }

      const [storedFiles] = await sequelize.query(
        'SELECT stored_filename FROM loan_application_documents WHERE application_id = ? AND stored_filename IS NOT NULL',
        { replacements: [createdApp.id] }
      );
      for (const sf of storedFiles || []) {
        uploadedFilesToRemove.push(path.join(LOAN_DOC_UPLOAD_DIR, sf.stored_filename));
      }

      const verifyRes = await request(app)
        .patch(`/api/v1/loans/${createdApp.id}/verify-details`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ verified: true, approveUploadedDocs: true, notes: 'All smallholder docs verified' });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.detailsVerified).toBe(true);

      const rejectRes = await request(app)
        .patch(`/api/v1/loans/${createdApp.id}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Test cleanup rejection verification check' });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.status).toBe('rejected');
    } finally {
      for (const filePath of uploadedFilesToRemove) {
        try {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        } catch {
          // Ignore file cleanup issue
        }
      }
      if (createdAppIds.length > 0) {
        const ph = createdAppIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM loan_application_documents WHERE application_id IN (${ph})`, {
          replacements: createdAppIds,
        });
        await sequelize.query(`DELETE FROM approval_requests WHERE entity_id IN (${ph})`, {
          replacements: createdAppIds,
        });
        await sequelize.query(`DELETE FROM audit_logs WHERE entity_id IN (${ph})`, {
          replacements: createdAppIds,
        });
        await sequelize.query(`DELETE FROM loan_applications WHERE id IN (${ph})`, {
          replacements: createdAppIds,
        });
      }
      await sequelize.query('DELETE FROM members WHERE id = ?', { replacements: [testMemberId] });
    }
  }, 90000);
});

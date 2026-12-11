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

describe('Smallholder Loans, ID/KRA Verification, Dashboard Visibility & Member Rejection Flow', () => {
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

  it('lets a member apply without extra detail forms, upload ID or KRA doc for admin dashboard viewing, verify, and see rejection reasons on member dashboard', async () => {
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
    const idDigits = uniqueSuffix.slice(-4);
    const validNationalId = `3${idDigits[0]}8${idDigits[1]}47${idDigits[2]}${idDigits[3]}`;
    const validKraPin = `A02${idDigits[0]}9${idDigits[1]}7${idDigits[2]}6${idDigits[3]}K`;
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
        { replacements: [testMemberId, orgId, branchId, `SHB-${uniqueSuffix}`, validNationalId] }
      );

      const prodRes = await request(app)
        .get('/api/v1/loans/products')
        .set('Authorization', `Bearer ${memberToken}`);
      expect(prodRes.status).toBe(200);
      const products = prodRes.body?.data || [];
      const smallholderProd = products.find((p) => String(p.code || '').toUpperCase() === 'LN-SHB');
      expect(smallholderProd).toBeTruthy();

      const fakePinRes = await request(app)
        .post('/api/v1/loans/apply')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          loanProductId: smallholderProd.id,
          principalAmount: 2500,
          termMonths: 6,
          purpose: 'Restocking green vegetables and poultry feed stall',
          nationalId: validNationalId,
          kraPin: 'A123456789B',
          disbursementMethod: 'account_credit',
          intakeChannel: 'MEMBER_PORTAL',
          declarationAccepted: true,
          declarationVersion: 'SACCO-LOAN-DECL-v1',
        });
      expect(fakePinRes.status).toBe(400);

      const shortIdRes = await request(app)
        .post('/api/v1/loans/apply')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          loanProductId: smallholderProd.id,
          principalAmount: 2500,
          termMonths: 6,
          purpose: 'Restocking green vegetables and poultry feed stall',
          nationalId: '12346',
          kraPin: validKraPin,
          disbursementMethod: 'account_credit',
          intakeChannel: 'MEMBER_PORTAL',
          declarationAccepted: true,
          declarationVersion: 'SACCO-LOAN-DECL-v1',
        });
      expect(shortIdRes.status).toBe(400);

      const missingKraFirstRes = await request(app)
        .post('/api/v1/loans/apply')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          loanProductId: smallholderProd.id,
          principalAmount: 2500,
          termMonths: 6,
          purpose: 'Restocking green vegetables and poultry feed stall',
          nationalId: validNationalId,
          disbursementMethod: 'account_credit',
          intakeChannel: 'MEMBER_PORTAL',
          declarationAccepted: true,
          declarationVersion: 'SACCO-LOAN-DECL-v1',
        });
      expect(missingKraFirstRes.status).toBe(400);

      const applyRes = await request(app)
        .post('/api/v1/loans/apply')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          loanProductId: smallholderProd.id,
          principalAmount: 2500,
          termMonths: 6,
          purpose: 'Restocking green vegetables and poultry feed stall',
          nationalId: validNationalId,
          kraPin: validKraPin.toLowerCase(),
          disbursementMethod: 'account_credit',
          intakeChannel: 'MEMBER_PORTAL',
          declarationAccepted: true,
          declarationVersion: 'SACCO-LOAN-DECL-v1',
        });
      expect(applyRes.status).toBe(201);
      const createdApp = applyRes.body.data;
      createdAppIds.push(createdApp.id);
      expect(createdApp.intakeChannel).toBe('MEMBER_PORTAL');
      expect(createdApp.status).toBe('pending');
      expect(createdApp.totalInterest).toBeGreaterThan(0);
      expect(createdApp.nationalId).toBe(validNationalId);
      expect(createdApp.kraPin).toBe(validKraPin);

      const approvalsQueueRes = await request(app)
        .get('/api/v1/operations/approvals?requestType=LOAN_APPROVAL&decision=PENDING')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(approvalsQueueRes.status).toBe(200);
      const queuedApproval = (approvalsQueueRes.body.data || []).find((a) => a.entity_id === createdApp.id);
      expect(queuedApproval).toBeTruthy();

      const approveRes = await request(app)
        .patch(`/api/v1/loans/${createdApp.id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ notes: 'Approved pending ID or KRA verification' });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.status).toBe('approved');

      const blockedDisburseRes = await request(app)
        .patch(`/api/v1/loans/${createdApp.id}/disburse`)
        .set('Authorization', `Bearer ${otherStaffToken}`)
        .set('Idempotency-Key', `DISB-BLK-${uniqueSuffix}`)
        .send({ disbursementMethod: 'account_credit', disbursementReference: `REF-${uniqueSuffix}` });
      expect(blockedDisburseRes.status).toBe(400);

      const docsListRes = await request(app)
        .get(`/api/v1/loans/${createdApp.id}/documents`)
        .set('Authorization', `Bearer ${memberToken}`);
      expect(docsListRes.status).toBe(200);
      const docs = docsListRes.body.data?.documents || [];
      expect(docs.length).toBe(1);
      const idOrKraDoc = docs[0];
      expect(idOrKraDoc.documentType).toBe('IDENTITY_DOC');

      const samplePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
      const upRes = await request(app)
        .post(`/api/v1/loans/${createdApp.id}/documents`)
        .set('Authorization', `Bearer ${memberToken}`)
        .field('documentId', idOrKraDoc.id)
        .field('documentType', idOrKraDoc.documentType)
        .field('documentLabel', 'KRA PIN Certificate / Form')
        .attach('file', samplePdf, { filename: 'kra-pin-cert.pdf', contentType: 'application/pdf' });
      expect(upRes.status).toBe(201);

      const extra1 = await request(app)
        .post(`/api/v1/loans/${createdApp.id}/documents`)
        .set('Authorization', `Bearer ${memberToken}`)
        .field('documentType', 'SUPPORTING_DOC')
        .field('documentLabel', 'Business Permit')
        .attach('file', samplePdf, { filename: 'business-permit.pdf', contentType: 'application/pdf' });
      expect(extra1.status).toBe(201);

      const extra2 = await request(app)
        .post(`/api/v1/loans/${createdApp.id}/documents`)
        .set('Authorization', `Bearer ${memberToken}`)
        .field('documentType', 'SUPPORTING_DOC')
        .field('documentLabel', 'M-Pesa Statement')
        .attach('file', samplePdf, { filename: 'mpesa-statement.pdf', contentType: 'application/pdf' });
      expect(extra2.status).toBe(201);

      const afterDocsRes = await request(app)
        .get(`/api/v1/loans/${createdApp.id}/documents`)
        .set('Authorization', `Bearer ${memberToken}`);
      expect(afterDocsRes.status).toBe(200);
      expect(afterDocsRes.body.data.summary.missing).toBe(0);
      expect(afterDocsRes.body.data.summary.identitySatisfied).toBe(true);
      expect(afterDocsRes.body.data.documents.length).toBe(3);

      const [storedFiles] = await sequelize.query(
        'SELECT stored_filename FROM loan_application_documents WHERE application_id = ? AND stored_filename IS NOT NULL',
        { replacements: [createdApp.id] }
      );
      for (const sf of storedFiles || []) {
        uploadedFilesToRemove.push(path.join(LOAN_DOC_UPLOAD_DIR, sf.stored_filename));
      }

      const adminDashboardLoansRes = await request(app)
        .get('/api/v1/loans?limit=30')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminDashboardLoansRes.status).toBe(200);
      const rowInDashboard = (adminDashboardLoansRes.body.data || []).find((l) => l.id === createdApp.id);
      expect(rowInDashboard).toBeTruthy();
      expect(rowInDashboard.nationalId).toBe(validNationalId);
      expect(rowInDashboard.kraPin).toBe(validKraPin);
      expect(Array.isArray(rowInDashboard.uploadedDocuments)).toBe(true);
      expect(rowInDashboard.uploadedDocuments.length).toBe(3);
      expect(rowInDashboard.uploadedDocuments.some((d) => d.documentLabel === 'KRA PIN Certificate / Form' && d.fileName === 'kra-pin-cert.pdf')).toBe(true);
      expect(rowInDashboard.uploadedDocuments.some((d) => d.documentLabel === 'Business Permit')).toBe(true);
      expect(rowInDashboard.uploadedDocuments.some((d) => d.documentLabel === 'M-Pesa Statement')).toBe(true);

      const verifyRes = await request(app)
        .patch(`/api/v1/loans/${createdApp.id}/verify-details`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ verified: true, approveUploadedDocs: true, notes: 'ID card verified from dashboard' });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.detailsVerified).toBe(true);

      const rejectReason = 'Uploaded ID copy is cropped; please submit a clearer scan';
      const rejectRes = await request(app)
        .patch(`/api/v1/loans/${createdApp.id}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: rejectReason });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.status).toBe('rejected');

      const memberDashLoansRes = await request(app)
        .get('/api/v1/loans/my?limit=10')
        .set('Authorization', `Bearer ${memberToken}`);
      expect(memberDashLoansRes.status).toBe(200);
      const memberRejectedApp = (memberDashLoansRes.body.data || []).find((l) => l.id === createdApp.id);
      expect(memberRejectedApp).toBeTruthy();
      expect(memberRejectedApp.status).toBe('rejected');
      expect(memberRejectedApp.milestones?.decisionNotes).toBe(rejectReason);

      const applyRes2 = await request(app)
        .post('/api/v1/loans/apply')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          loanProductId: smallholderProd.id,
          principalAmount: 3000,
          termMonths: 6,
          purpose: 'Second cycle stock purchase for local produce stall',
          nationalId: validNationalId,
          kraPin: validKraPin,
          disbursementMethod: 'account_credit',
          intakeChannel: 'MEMBER_PORTAL',
          declarationAccepted: true,
          declarationVersion: 'SACCO-LOAN-DECL-v1',
        });
      expect(applyRes2.status).toBe(201);
      const createdApp2 = applyRes2.body.data;
      createdAppIds.push(createdApp2.id);

      const deskListRes = await request(app)
        .get('/api/v1/operations/approvals?requestType=LOAN_APPROVAL&decision=PENDING')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deskListRes.status).toBe(200);
      const deskItem = (deskListRes.body.data || []).find((a) => a.entity_id === createdApp2.id);
      expect(deskItem).toBeTruthy();

      const deskApproveRes = await request(app)
        .post(`/api/v1/operations/approvals/${deskItem.id}/decide`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ decision: 'APPROVED', decisionNotes: 'Approved from Central Approvals Desk' });
      expect(deskApproveRes.status).toBe(200);

      const syncedLoanRes = await request(app)
        .get(`/api/v1/loans/${createdApp2.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(syncedLoanRes.status).toBe(200);
      expect(syncedLoanRes.body.data.status).toBe('approved');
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
  }, 150000);
});

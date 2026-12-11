import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { validateIdentityPair } from '../../utils/kenyanIdentity.js';
import { LOAN_DOC_UPLOAD_DIR } from '../../services/loanSnakeService.js';
import { sequelize } from '../../models/index.js';

const buildUniqueKenyanPair = (seedOffset = 0) => {
  const base = ((Date.now() % 8000) + 1000 + seedOffset * 137) % 9000 + 1000;
  for (let i = 0; i < 50; i += 1) {
    const tail = String((base + i * 29) % 10000).padStart(4, '0');
    const nationalId = `29${tail.slice(0, 2)}4${tail.slice(2)}8`;
    const kraPin = `A047${tail}82K`;
    if (validateIdentityPair(nationalId, kraPin).valid) {
      return { nationalId, kraPin };
    }
  }
  return { nationalId: `29481${String(100 + seedOffset).slice(-3)}`, kraPin: `A047392${String(10 + seedOffset).slice(-2)}1K` };
};

const makeToken = (user, memberId = null) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: `${user.first_name} ${user.last_name}`,
      role: user.role,
      organizationId: user.organization_id,
      branchId: user.branch_id,
      memberId,
      permissions: [],
    },
    getJwtAccessSecret(),
    { expiresIn: '30m' }
  );

describe('SACCO Member Loan Application Enhancements — Phase 11 Suite', () => {
  const app = createApp();

  let orgId;
  let branchId;
  let savingsProductId;
  let devProduct;
  let smallholderProduct;

  const createdUserIds = [];
  const createdMemberIds = [];
  const createdSavingsIds = [];
  const createdApplicationIds = [];
  const createdLoanIds = [];
  const uploadedFilesToRemove = [];

  let borrowerUser;
  let borrowerMember;
  let borrowerPair;
  let borrowerToken;

  let guarantor1User;
  let guarantor1Member;
  let guarantor1Token;

  let guarantor2User;
  let guarantor2Member;
  let guarantor2Token;

  let zeroDepUser;
  let zeroDepMember;

  let inactiveUser;
  let inactiveMember;

  let outsiderUser;
  let outsiderMember;
  let outsiderToken;

  let officerUser;
  let officerToken;

  let adminUser;
  let adminToken;

  beforeAll(async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    expect(orgs.length).toBeGreaterThan(0);
    orgId = orgs[0].id;

    const [branches] = await sequelize.query(
      'SELECT id FROM branches WHERE organization_id = ? LIMIT 1',
      { replacements: [orgId] }
    );
    expect(branches.length).toBeGreaterThan(0);
    branchId = branches[0].id;

    const [savProds] = await sequelize.query('SELECT id FROM savings_products LIMIT 1');
    expect(savProds.length).toBeGreaterThan(0);
    savingsProductId = savProds[0].id;

    const [loanProds] = await sequelize.query(
      `SELECT id, code AS product_code, name, min_amount, max_amount, min_duration_months, max_duration_months
       FROM loan_products WHERE organization_id = ? AND status = 'ACTIVE'`,
      { replacements: [orgId] }
    );
    devProduct = loanProds.find((p) => p.product_code === 'LN-DEV') || loanProds[0];
    smallholderProduct = loanProds.find((p) => p.product_code === 'LN-SHB') || loanProds[0];
    expect(devProduct).toBeDefined();

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;

    const insertUser = async ({ firstName, lastName, role, userType, tag }) => {
      const id = crypto.randomUUID();
      const email = `loan-enh-${tag}-${suffix}@sacco.test`;
      const username = `loan_${tag}_${suffix}`.slice(0, 48);
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'hashed-test-pw', ?, ?, ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id,
            orgId,
            branchId,
            username,
            email,
            firstName,
            lastName,
            `071${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userType,
            role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: firstName, last_name: lastName, role, organization_id: orgId, branch_id: branchId };
    };

    const insertMember = async ({ user, memberNumber, idPair, status = 'ACTIVE', savingsBalance = 0 }) => {
      const id = crypto.randomUUID();
      try {
        await sequelize.query(
          `INSERT INTO members (id, organization_id, branch_id, user_id, member_number, first_name, last_name, id_number, tax_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '1993-04-12', 'FEMALE', ?, CURDATE(), NOW(), NOW())`,
          {
            replacements: [
              id,
              orgId,
              branchId,
              user.id,
              memberNumber,
              user.first_name,
              user.last_name,
              idPair.nationalId,
              idPair.kraPin,
              status,
            ],
          }
        );
      } catch (err) {
        throw new Error(`insertMember failed (${memberNumber}): ${err?.parent?.sqlMessage || err?.original?.sqlMessage || err?.message}`);
      }
      createdMemberIds.push(id);

      await sequelize.query(
        `INSERT INTO member_contacts (id, member_id, contact_type, contact_value, is_verified, created_at)
         VALUES (?, ?, 'PRIMARY_PHONE', ?, 1, NOW())`,
        { replacements: [crypto.randomUUID(), id, '0722991188'] }
      );

      if (savingsBalance > 0) {
        const savId = crypto.randomUUID();
        await sequelize.query(
          `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 0, 'ACTIVE', CURDATE(), NOW(), NOW())`,
          { replacements: [savId, id, savingsProductId, `SAV-${memberNumber}`, savingsBalance] }
        );
        createdSavingsIds.push(savId);
      }
      return { id, member_number: memberNumber, ...idPair, status };
    };

    borrowerPair = buildUniqueKenyanPair(1);
    const g1Pair = buildUniqueKenyanPair(3);
    const g2Pair = buildUniqueKenyanPair(5);
    const zeroPair = buildUniqueKenyanPair(7);
    const inactPair = buildUniqueKenyanPair(9);
    const outPair = buildUniqueKenyanPair(11);

    borrowerUser = await insertUser({ firstName: 'Grace', lastName: 'Kemunto', role: 'member', userType: 'MEMBER', tag: 'bor' });
    borrowerMember = await insertMember({ user: borrowerUser, memberNumber: `MBR-BOR-${suffix}`, idPair: borrowerPair, savingsBalance: 60000 });
    borrowerToken = makeToken(borrowerUser, borrowerMember.id);

    guarantor1User = await insertUser({ firstName: 'Peter', lastName: 'Omondi', role: 'member', userType: 'MEMBER', tag: 'g1' });
    guarantor1Member = await insertMember({ user: guarantor1User, memberNumber: `MBR-G1-${suffix}`, idPair: g1Pair, savingsBalance: 90000 });
    guarantor1Token = makeToken(guarantor1User, guarantor1Member.id);

    guarantor2User = await insertUser({ firstName: 'Faith', lastName: 'Nyaboke', role: 'member', userType: 'MEMBER', tag: 'g2' });
    guarantor2Member = await insertMember({ user: guarantor2User, memberNumber: `MBR-G2-${suffix}`, idPair: g2Pair, savingsBalance: 85000 });
    guarantor2Token = makeToken(guarantor2User, guarantor2Member.id);

    zeroDepUser = await insertUser({ firstName: 'Zero', lastName: 'Saver', role: 'member', userType: 'MEMBER', tag: 'zr' });
    zeroDepMember = await insertMember({ user: zeroDepUser, memberNumber: `MBR-ZR-${suffix}`, idPair: zeroPair, savingsBalance: 0 });

    inactiveUser = await insertUser({ firstName: 'Dormant', lastName: 'Member', role: 'member', userType: 'MEMBER', tag: 'in' });
    inactiveMember = await insertMember({ user: inactiveUser, memberNumber: `MBR-IN-${suffix}`, idPair: inactPair, status: 'SUSPENDED', savingsBalance: 50000 });

    outsiderUser = await insertUser({ firstName: 'Outsider', lastName: 'Member', role: 'member', userType: 'MEMBER', tag: 'out' });
    outsiderMember = await insertMember({ user: outsiderUser, memberNumber: `MBR-OUT-${suffix}`, idPair: outPair, savingsBalance: 50000 });
    outsiderToken = makeToken(outsiderUser, outsiderMember.id);

    officerUser = await insertUser({ firstName: 'Loan', lastName: 'Officer', role: 'loan_officer', userType: 'STAFF', tag: 'off' });
    officerToken = makeToken(officerUser, null);

    adminUser = await insertUser({ firstName: 'Sacco', lastName: 'Admin', role: 'sacco_admin', userType: 'STAFF', tag: 'adm' });
    adminToken = makeToken(adminUser, null);
  });

  afterAll(async () => {
    for (const fname of uploadedFilesToRemove) {
      try {
        const fpath = `${LOAN_DOC_UPLOAD_DIR}/${fname}`;
        if (fs.existsSync(fpath)) fs.unlinkSync(fpath);
      } catch {
        // Ignore cleanup warning
      }
    }

    if (createdUserIds.length) {
      await sequelize.query('DELETE FROM audit_logs WHERE user_id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
      await sequelize.query('DELETE FROM notifications WHERE user_id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
    }
    if (createdMemberIds.length) {
      await sequelize.query('DELETE FROM notifications WHERE member_id IN (:mids)', { replacements: { mids: createdMemberIds } }).catch(() => {});
    }
    if (createdLoanIds.length) {
      await sequelize.query('DELETE FROM loan_guarantors WHERE loan_id IN (:lids)', { replacements: { lids: createdLoanIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_schedules WHERE loan_id IN (:lids)', { replacements: { lids: createdLoanIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loans WHERE id IN (:lids)', { replacements: { lids: createdLoanIds } }).catch(() => {});
    }
    if (createdApplicationIds.length) {
      await sequelize.query('DELETE FROM loan_appraisals WHERE loan_id IN (:aids)', { replacements: { aids: createdApplicationIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_application_documents WHERE application_id IN (:aids)', { replacements: { aids: createdApplicationIds } }).catch(() => {});
      await sequelize.query('DELETE FROM staged_loan_guarantors WHERE application_id IN (:aids)', { replacements: { aids: createdApplicationIds } }).catch(() => {});
      await sequelize.query('DELETE FROM approval_requests WHERE entity_id IN (:aids)', { replacements: { aids: createdApplicationIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_applications WHERE id IN (:aids)', { replacements: { aids: createdApplicationIds } }).catch(() => {});
    }
    if (createdSavingsIds.length) {
      await sequelize.query('DELETE FROM savings_accounts WHERE id IN (:sids)', { replacements: { sids: createdSavingsIds } }).catch(() => {});
    }
    if (createdMemberIds.length) {
      await sequelize.query('DELETE FROM loan_guarantors WHERE loan_id IN (SELECT id FROM loans WHERE member_id IN (:mids))', { replacements: { mids: createdMemberIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_schedules WHERE loan_id IN (SELECT id FROM loans WHERE member_id IN (:mids))', { replacements: { mids: createdMemberIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loans WHERE member_id IN (:mids)', { replacements: { mids: createdMemberIds } }).catch(() => {});
      await sequelize.query('DELETE FROM loan_applications WHERE member_id IN (:mids)', { replacements: { mids: createdMemberIds } }).catch(() => {});
      await sequelize.query('DELETE FROM member_contacts WHERE member_id IN (:mids)', { replacements: { mids: createdMemberIds } }).catch(() => {});
      await sequelize.query('DELETE FROM members WHERE id IN (:mids)', { replacements: { mids: createdMemberIds } }).catch(() => {});
    }
    if (createdUserIds.length) {
      await sequelize.query('DELETE FROM users WHERE id IN (:uids)', { replacements: { uids: createdUserIds } }).catch(() => {});
    }

    try {
      await sequelize.close();
    } catch {
      // Ignore already closed pool
    }
  });

  it('1. Loads active loan products and retrieves authenticated read-only member loan context', async () => {
    const prodRes = await request(app)
      .get('/api/v1/loans/products')
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(prodRes.status).toBe(200);
    expect(prodRes.body.success).toBe(true);
    const prodList = Array.isArray(prodRes.body.data) ? prodRes.body.data : prodRes.body.data?.products;
    expect(Array.isArray(prodList)).toBe(true);
    expect(prodList.length).toBeGreaterThan(0);

    const ctxRes = await request(app)
      .get(`/api/v1/loans/member-context?memberId=${outsiderMember.id}`)
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(ctxRes.status).toBe(200);
    expect(ctxRes.body.success).toBe(true);

    const ctx = ctxRes.body.data;
    expect(ctx.memberId).toBe(borrowerMember.id);
    expect(ctx.memberNumber).toBe(borrowerMember.member_number);
    expect(ctx.fullName).toBe('Grace Kemunto');
    expect(ctx.phone).toBe('0722991188');
    expect(ctx.nationalId).toBe(borrowerPair.nationalId);
    expect(Number(ctx.savingsBalance)).toBe(60000);
    expect(ctx.policies).toBeDefined();
    expect(Number(ctx.policies.guarantorExposureMultiplier)).toBeGreaterThan(0);

    const staffBlocked = await request(app)
      .get('/api/v1/loans/member-context')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(staffBlocked.status).toBe(403);
  });

  it('2. Verifies guarantors cleanly without leaking raw savings balances and rejects self/inactive/zero-deposit/duplicate candidates', async () => {
    const validRes = await request(app)
      .get(`/api/v1/loans/guarantors/verify?memberNumber=${guarantor1Member.member_number}&amount=5000`)
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(validRes.status).toBe(200);
    expect(validRes.body.data.found).toBe(true);
    expect(validRes.body.data.isActive).toBe(true);
    expect(validRes.body.data.eligible).toBe(true);
    expect(validRes.body.data.fullName).toBe('Peter Omondi');
    expect(validRes.body.data.savingsBalance).toBeUndefined();
    expect(validRes.body.data.guarantorDeposits).toBeUndefined();
    expect(validRes.body.data.maxCapacity).toBeUndefined();

    const selfRes = await request(app)
      .get(`/api/v1/loans/guarantors/verify?memberNumber=${borrowerMember.member_number}&amount=5000`)
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(selfRes.status).toBe(200);
    expect(selfRes.body.data.eligible).toBe(false);

    const inactiveRes = await request(app)
      .get(`/api/v1/loans/guarantors/verify?memberNumber=${inactiveMember.member_number}&amount=5000`)
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(inactiveRes.status).toBe(200);
    expect(inactiveRes.body.data.found).toBe(true);
    expect(inactiveRes.body.data.isActive).toBe(false);
    expect(inactiveRes.body.data.eligible).toBe(false);

    const zeroRes = await request(app)
      .get(`/api/v1/loans/guarantors/verify?memberNumber=${zeroDepMember.member_number}&amount=5000`)
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(zeroRes.status).toBe(200);
    expect(zeroRes.body.data.hasCapacity).toBe(false);
    expect(zeroRes.body.data.eligible).toBe(false);

    const notFoundRes = await request(app)
      .get('/api/v1/loans/guarantors/verify?memberNumber=MBR-DOES-NOT-EXIST&amount=5000')
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(notFoundRes.status).toBe(200);
    expect(notFoundRes.body.data.found).toBe(false);
    expect(notFoundRes.body.data.eligible).toBe(false);
  });

  it('3. Enforces applicant declaration, non-duplicate guarantors, and transactional rollback on invalid guarantor', async () => {
    const noDeclRes = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .set('Idempotency-Key', `decl-missing-${crypto.randomUUID()}`)
      .send({
        loanProductId: devProduct.id,
        principalAmount: 10000,
        termMonths: 6,
        purpose: 'Dairy farming working capital stock',
        nationalId: borrowerPair.nationalId,
        kraPin: borrowerPair.kraPin,
        intakeChannel: 'MEMBER_PORTAL',
        firstGuarantorMemberNumber: guarantor1Member.member_number,
        secondGuarantorMemberNumber: guarantor2Member.member_number,
      });
    expect(noDeclRes.status).toBe(400);

    const falseDeclRes = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .set('Idempotency-Key', `decl-false-${crypto.randomUUID()}`)
      .send({
        loanProductId: devProduct.id,
        principalAmount: 10000,
        termMonths: 6,
        purpose: 'Dairy farming working capital stock',
        nationalId: borrowerPair.nationalId,
        kraPin: borrowerPair.kraPin,
        intakeChannel: 'MEMBER_PORTAL',
        declarationAccepted: false,
        firstGuarantorMemberNumber: guarantor1Member.member_number,
        secondGuarantorMemberNumber: guarantor2Member.member_number,
      });
    expect(falseDeclRes.status).toBe(400);

    const dupGuarRes = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .set('Idempotency-Key', `dup-guar-${crypto.randomUUID()}`)
      .send({
        loanProductId: devProduct.id,
        principalAmount: 10000,
        termMonths: 6,
        purpose: 'Dairy farming working capital stock',
        nationalId: borrowerPair.nationalId,
        kraPin: borrowerPair.kraPin,
        intakeChannel: 'MEMBER_PORTAL',
        declarationAccepted: true,
        firstGuarantorMemberNumber: guarantor1Member.member_number,
        secondGuarantorMemberNumber: guarantor1Member.member_number,
      });
    expect(dupGuarRes.status).toBe(400);

    const rollbackRes = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .set('Idempotency-Key', `rb-guar-${crypto.randomUUID()}`)
      .send({
        loanProductId: devProduct.id,
        principalAmount: 10000,
        termMonths: 6,
        purpose: 'Rollback test when second guarantor has zero deposits',
        nationalId: borrowerPair.nationalId,
        kraPin: borrowerPair.kraPin,
        intakeChannel: 'MEMBER_PORTAL',
        declarationAccepted: true,
        firstGuarantorMemberNumber: guarantor1Member.member_number,
        secondGuarantorMemberNumber: zeroDepMember.member_number,
      });
    expect(rollbackRes.status).toBe(400);

    const [orphanApps] = await sequelize.query(
      'SELECT id FROM loan_applications WHERE member_id = ?',
      { replacements: [borrowerMember.id] }
    );
    expect(orphanApps.length).toBe(0);
  });

  it('4. Completes atomic submission with 2 pending guarantors, secures document uploads, blocks premature approval, and supports full guarantor & officer lifecycle', async () => {
    const idempotencyKey = `apply-ok-${crypto.randomUUID()}`;
    const applyPayload = {
      loanProductId: devProduct.id,
      principalAmount: 10000,
      termMonths: 6,
      purpose: 'Horticulture irrigation pump purchase',
      nationalId: borrowerPair.nationalId,
      kraPin: borrowerPair.kraPin,
      disbursementMethod: 'account_credit',
      intakeChannel: 'MEMBER_PORTAL',
      declarationAccepted: true,
      declarationVersion: 'SACCO-LOAN-DECL-v1',
      firstGuarantorMemberNumber: guarantor1Member.member_number,
      secondGuarantorMemberNumber: guarantor2Member.member_number,
    };

    const applyRes = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .set('Idempotency-Key', idempotencyKey)
      .send(applyPayload);
    expect(applyRes.status).toBe(201);
    expect(applyRes.body.success).toBe(true);

    const createdLoan = applyRes.body.data?.loan || applyRes.body.data;
    expect(createdLoan.id).toBeDefined();
    createdApplicationIds.push(createdLoan.id);
    expect(createdLoan.loanNumber).toMatch(/^LA-\d{4}-/);
    expect(createdLoan.applicantDetails?.declaration?.accepted).toBe(true);
    expect(createdLoan.applicantDetails?.declaration?.version).toBe('SACCO-LOAN-DECL-v1');
    expect(createdLoan.applicantDetails?.declaration?.memberId).toBe(borrowerMember.id);
    expect(createdLoan.applicantDetails?.declaration?.acceptedAt).toBeTruthy();

    expect(Array.isArray(createdLoan.guarantors)).toBe(true);
    expect(createdLoan.guarantors.length).toBe(2);
    expect(createdLoan.guarantors.every((g) => g.status === 'pending')).toBe(true);
    expect(createdLoan.guarantorSummary?.accepted).toBe(0);
    expect(createdLoan.guarantorSummary?.pending).toBe(2);
    expect(createdLoan.guarantorSummary?.statusLabel).toBe('PENDING_CONSENT');

    const [notifsG1] = await sequelize.query(
      'SELECT id, title FROM notifications WHERE user_id = ?',
      { replacements: [guarantor1User.id] }
    );
    expect(notifsG1.length).toBeGreaterThan(0);

    const replayRes = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${borrowerToken}`)
      .set('Idempotency-Key', idempotencyKey)
      .send(applyPayload);
    expect([200, 201, 409]).toContain(replayRes.status);
    const [appCountRows] = await sequelize.query(
      'SELECT id FROM loan_applications WHERE member_id = ?',
      { replacements: [borrowerMember.id] }
    );
    expect(appCountRows.length).toBe(1);

    const badMimeRes = await request(app)
      .post(`/api/v1/loans/${createdLoan.id}/documents`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .field('documentType', 'SUPPORTING_DOC')
      .attach('file', Buffer.from('MZ\x90\x00not-safe'), {
        filename: 'payload.exe',
        contentType: 'application/octet-stream',
      });
    expect([400, 415]).toContain(badMimeRes.status);

    const spoofedPdfRes = await request(app)
      .post(`/api/v1/loans/${createdLoan.id}/documents`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .field('documentType', 'IDENTITY_DOC')
      .attach('file', Buffer.from('<html><script>alert(1)</script></html>'), {
        filename: 'fake-id.pdf',
        contentType: 'application/pdf',
      });
    expect(spoofedPdfRes.status).toBe(400);

    const oversizedRes = await request(app)
      .post(`/api/v1/loans/${createdLoan.id}/documents`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .field('documentType', 'SUPPORTING_DOC')
      .attach('file', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5.5 * 1024 * 1024)]), {
        filename: 'huge.pdf',
        contentType: 'application/pdf',
      });
    expect([400, 413]).toContain(oversizedRes.status);

    const validPdfRes = await request(app)
      .post(`/api/v1/loans/${createdLoan.id}/documents`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .field('documentType', 'IDENTITY_DOC')
      .field('documentLabel', 'National ID Copy')
      .attach('file', Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'), {
        filename: 'national-id.pdf',
        contentType: 'application/pdf',
      });
    expect(validPdfRes.status).toBe(201);
    const idDocId = (validPdfRes.body.data?.document || validPdfRes.body.data).id;

    const validPngRes = await request(app)
      .post(`/api/v1/loans/${createdLoan.id}/documents`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .field('documentType', 'BUSINESS_EVIDENCE')
      .field('documentLabel', 'Business Permit & Cashbook')
      .attach(
        'file',
        Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
        {
          filename: 'business-permit.png',
          contentType: 'image/png',
        }
      );
    expect(validPngRes.status).toBe(201);

    const [storedDocs] = await sequelize.query(
      'SELECT stored_filename FROM loan_application_documents WHERE application_id = ? AND stored_filename IS NOT NULL',
      { replacements: [createdLoan.id] }
    );
    for (const d of storedDocs) uploadedFilesToRemove.push(d.stored_filename);

    const outsiderViewRes = await request(app)
      .get(`/api/v1/loans/${createdLoan.id}`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderViewRes.status).toBe(403);

    const outsiderDocsRes = await request(app)
      .get(`/api/v1/loans/${createdLoan.id}/documents`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderDocsRes.status).toBe(403);

    const outsiderUploadRes = await request(app)
      .post(`/api/v1/loans/${createdLoan.id}/documents`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .field('documentType', 'SUPPORTING_DOC')
      .attach('file', Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'), {
        filename: 'outsider.pdf',
        contentType: 'application/pdf',
      });
    expect(outsiderUploadRes.status).toBe(403);

    const outsiderDownloadRes = await request(app)
      .get(`/api/v1/loans/${createdLoan.id}/documents/${idDocId}/download`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderDownloadRes.status).toBe(403);

    const officerDocsRes = await request(app)
      .get(`/api/v1/loans/${createdLoan.id}/documents`)
      .set('Authorization', `Bearer ${officerToken}`);
    expect(officerDocsRes.status).toBe(200);
    expect(officerDocsRes.body.data.documents.some((d) => d.id === idDocId && d.hasFile)).toBe(true);

    const officerDownloadRes = await request(app)
      .get(`/api/v1/loans/${createdLoan.id}/documents/${idDocId}/download`)
      .set('Authorization', `Bearer ${officerToken}`);
    expect(officerDownloadRes.status).toBe(200);

    const verifyDetailsRes = await request(app)
      .patch(`/api/v1/loans/${createdLoan.id}/verify-details`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ verified: true, approveUploadedDocs: true });
    expect(verifyDetailsRes.status).toBe(200);

    const g1 = createdLoan.guarantors.find(
      (g) => g.memberId === guarantor1Member.id || g.guarantor?.memberNumber === guarantor1Member.member_number
    );
    const g2 = createdLoan.guarantors.find(
      (g) => g.memberId === guarantor2Member.id || g.guarantor?.memberNumber === guarantor2Member.member_number
    );
    expect(g1).toBeDefined();
    expect(g2).toBeDefined();

    const borrowerSelfAcceptRes = await request(app)
      .patch(`/api/v1/loans/guarantors/${g1.id}/accept`)
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(borrowerSelfAcceptRes.status).toBe(403);

    const outsiderAcceptRes = await request(app)
      .patch(`/api/v1/loans/guarantors/${g1.id}/accept`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderAcceptRes.status).toBe(403);

    const prematureAssessRes = await request(app)
      .post(`/api/v1/loans/${createdLoan.id}/assess`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        monthlyIncome: 50000,
        monthlyExpenses: 10000,
        collateralVerified: false,
        guarantorsVerified: false,
        riskRating: 'LOW',
        recommendation: 'APPROVE',
      });
    expect(prematureAssessRes.status).toBe(400);

    const prematureApproveRes = await request(app)
      .patch(`/api/v1/loans/${createdLoan.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(prematureApproveRes.status).toBe(400);

    const g1AcceptRes = await request(app)
      .patch(`/api/v1/loans/guarantors/${g1.id}/accept`)
      .set('Authorization', `Bearer ${guarantor1Token}`);
    expect(g1AcceptRes.status).toBe(200);
    expect(g1AcceptRes.body.data.status).toBe('accepted');

    const g1RepeatRes = await request(app)
      .patch(`/api/v1/loans/guarantors/${g1.id}/decline`)
      .set('Authorization', `Bearer ${guarantor1Token}`);
    expect(g1RepeatRes.status).toBe(400);

    const g2DeclineRes = await request(app)
      .patch(`/api/v1/loans/guarantors/${g2.id}/decline`)
      .set('Authorization', `Bearer ${guarantor2Token}`);
    expect(g2DeclineRes.status).toBe(200);
    expect(g2DeclineRes.body.data.status).toBe('declined');

    const afterDeclineView = await request(app)
      .get(`/api/v1/loans/${createdLoan.id}`)
      .set('Authorization', `Bearer ${borrowerToken}`);
    expect(afterDeclineView.status).toBe(200);
    const viewedLoan = afterDeclineView.body.data?.loan || afterDeclineView.body.data;
    const updatedG1 = viewedLoan.guarantors.find((g) => g.id === g1.id);
    const updatedG2 = viewedLoan.guarantors.find((g) => g.id === g2.id);
    expect(updatedG1.status).toBe('accepted');
    expect(updatedG1.respondedAt).toBeTruthy();
    expect(updatedG2.status).toBe('declined');
    expect(updatedG2.respondedAt).toBeTruthy();

    const dupAddGuarRes = await request(app)
      .post(`/api/v1/loans/${createdLoan.id}/guarantors`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ memberNumber: guarantor1Member.member_number, amountGuaranteed: 5000 });
    expect(dupAddGuarRes.status).toBe(400);

    const replaceGuarRes = await request(app)
      .post(`/api/v1/loans/${createdLoan.id}/guarantors`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ memberNumber: outsiderMember.member_number, amountGuaranteed: 5000 });
    expect(replaceGuarRes.status).toBe(201);
    const newGuarId = replaceGuarRes.body.data.id;

    const g3AcceptRes = await request(app)
      .patch(`/api/v1/loans/guarantors/${newGuarId}/accept`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(g3AcceptRes.status).toBe(200);

    const assessOkRes = await request(app)
      .post(`/api/v1/loans/${createdLoan.id}/assess`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        monthlyIncome: 50000,
        monthlyExpenses: 10000,
        collateralVerified: false,
        guarantorsVerified: true,
        riskRating: 'LOW',
        recommendation: 'APPROVE',
      });
    expect(assessOkRes.status).toBe(200);

    const approveOkRes = await request(app)
      .patch(`/api/v1/loans/${createdLoan.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approveOkRes.status).toBe(200);
    const liveLoanId = approveOkRes.body.data?.id || approveOkRes.body.data?.loan?.id;
    if (liveLoanId && liveLoanId !== createdLoan.id) {
      createdLoanIds.push(liveLoanId);
    }
  }, 150000);

  it('5. Supports Admin/Staff loan origination parity with member context lookup, guarantor checks, declaration, and doc uploads', async () => {
    const memberBlockedStaffEndpoint = await request(app)
      .get(`/api/v1/loans/member-context/${guarantor2Member.id}`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(memberBlockedStaffEndpoint.status).toBe(403);

    const invalidUuidRes = await request(app)
      .get('/api/v1/loans/member-context/not-a-uuid')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invalidUuidRes.status).toBe(400);

    const adminCtxRes = await request(app)
      .get(`/api/v1/loans/member-context/${guarantor2Member.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminCtxRes.status).toBe(200);
    expect(adminCtxRes.body.data.memberId).toBe(guarantor2Member.id);
    expect(adminCtxRes.body.data.memberNumber).toBe(guarantor2Member.member_number);

    const adminSelfGuarRes = await request(app)
      .get(`/api/v1/loans/guarantors/verify?memberNumber=${guarantor2Member.member_number}&borrowerMemberId=${guarantor2Member.id}&amount=5000`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminSelfGuarRes.status).toBe(200);
    expect(adminSelfGuarRes.body.data.eligible).toBe(false);

    const staffApplyRes = await request(app)
      .post('/api/v1/loans/apply')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', `staff-parity-${crypto.randomUUID()}`)
      .send({
        memberId: guarantor2Member.id,
        loanProductId: smallholderProduct.id,
        principalAmount: 6000,
        termMonths: 6,
        purpose: 'Admin assisted smallholder poultry feed expansion',
        nationalId: guarantor2Member.nationalId,
        kraPin: guarantor2Member.kraPin,
        disbursementMethod: 'account_credit',
        intakeChannel: 'STAFF_ASSISTED',
        declarationAccepted: true,
        declarationVersion: 'SACCO-LOAN-DECL-v1',
        firstGuarantorMemberNumber: guarantor1Member.member_number,
        secondGuarantorMemberNumber: outsiderMember.member_number,
      });
    expect(staffApplyRes.status).toBe(201);
    const staffLoan = staffApplyRes.body.data;
    createdApplicationIds.push(staffLoan.id);
    expect(staffLoan.intakeChannel).toBe('STAFF_ASSISTED');
    expect(staffLoan.applicantDetails?.declaration?.accepted).toBe(true);
    expect(staffLoan.guarantors.length).toBe(2);
    expect(staffLoan.guarantors.every((g) => g.status === 'pending')).toBe(true);

    const adminUploadRes = await request(app)
      .post(`/api/v1/loans/${staffLoan.id}/documents`)
      .set('Authorization', `Bearer ${adminToken}`)
      .field('documentType', 'IDENTITY_DOC')
      .field('documentLabel', 'National ID Copy')
      .attach('file', Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'), {
        filename: 'admin-assisted-id.pdf',
        contentType: 'application/pdf',
      });
    expect(adminUploadRes.status).toBe(201);

    const [storedDocs] = await sequelize.query(
      'SELECT stored_filename FROM loan_application_documents WHERE application_id = ? AND stored_filename IS NOT NULL',
      { replacements: [staffLoan.id] }
    );
    for (const d of storedDocs) uploadedFilesToRemove.push(d.stored_filename);
  }, 60000);
});

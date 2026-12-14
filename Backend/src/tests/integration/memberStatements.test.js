import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { validateIdentityPair } from '../../utils/kenyanIdentity.js';
import { sequelize } from '../../models/index.js';

const buildUniqueKenyanPair = (seedOffset = 0) => {
  const base = ((Date.now() % 8000) + 1000 + seedOffset * 163) % 9000 + 1000;
  for (let i = 0; i < 60; i += 1) {
    const tail = String((base + i * 29) % 10000).padStart(4, '0');
    const nationalId = `28${tail.slice(0, 2)}4${tail.slice(2)}6`;
    const kraPin = `A054${tail}61M`;
    if (validateIdentityPair(nationalId, kraPin).valid) {
      return { nationalId, kraPin };
    }
  }
  return {
    nationalId: `28485${String(100 + seedOffset).slice(-3)}`,
    kraPin: `A054392${String(10 + seedOffset).slice(-2)}1M`,
  };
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

describe('Member Statements (Feature 7)', () => {
  const app = createApp();
  let orgId;
  let branchId;
  let savingsProductId;

  const createdUserIds = [];
  const createdMemberIds = [];
  const createdSavIds = [];
  const createdShareAccIds = [];

  let staffToken;
  let memberAId;
  let memberAToken;
  let memberBId;
  let memberBToken;

  beforeAll(async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    orgId = orgs[0].id;
    const [branches] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    branchId = branches[0].id;
    const [sProds] = await sequelize.query('SELECT id FROM savings_products WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    savingsProductId = sProds[0].id;

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const insertUser = async (role, userType, tag) => {
      const id = crypto.randomUUID();
      const email = `stmt-${tag}-${suffix}@sacco.co.ke`;
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'hashed-pw', ?, 'Statement', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id,
            orgId,
            branchId,
            `stmt_${tag}_${suffix}`.slice(0, 48),
            email,
            tag.toUpperCase(),
            `072${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userType,
            role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: tag.toUpperCase(), last_name: 'Statement', role, organization_id: orgId, branch_id: branchId };
    };

    const staff = await insertUser('loan_officer', 'STAFF', 'officer');
    const uA = await insertUser('member', 'MEMBER', 'memA');
    const uB = await insertUser('member', 'MEMBER', 'memB');

    const pA = buildUniqueKenyanPair(33);
    const pB = buildUniqueKenyanPair(77);
    memberAId = crypto.randomUUID();
    memberBId = crypto.randomUUID();
    createdMemberIds.push(memberAId, memberBId);

    for (const [mId, uObj, pr, nSuf] of [
      [memberAId, uA, pA, 'A'],
      [memberBId, uB, pB, 'B'],
    ]) {
      await sequelize.query(
        `INSERT INTO members (id, organization_id, branch_id, user_id, member_number, first_name, last_name, id_number, tax_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Statement', ?, ?, '1989-07-07', 'FEMALE', 'ACTIVE', CURDATE(), NOW(), NOW())`,
        { replacements: [mId, orgId, branchId, uObj.id, `STMT-${suffix}-${nSuf}`, uObj.first_name, pr.nationalId, pr.kraPin] }
      );
    }

    const savId = crypto.randomUUID();
    createdSavIds.push(savId);
    await sequelize.query(
      `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, 15000.00, 0.00, 'ACTIVE', CURDATE(), NOW(), NOW())`,
      { replacements: [savId, memberAId, savingsProductId, `SAV-ST-${suffix}`] }
    );
    await sequelize.query(
      `INSERT INTO deposits (id, savings_account_id, transaction_reference, amount, payment_method, status, narrative, created_at)
       VALUES (UUID(), ?, ?, 15000.00, 'MPESA', 'COMPLETED', 'Statement Opening Deposit', NOW())`,
      { replacements: [savId, `DEP-ST-${suffix}`] }
    );

    const shId = crypto.randomUUID();
    createdShareAccIds.push(shId);
    await sequelize.query(
      `INSERT INTO share_accounts (id, member_id, account_number, total_shares, share_value, total_amount, status, created_at, updated_at)
       VALUES (?, ?, ?, 50, 100.00, 5000.00, 'ACTIVE', NOW(), NOW())`,
      { replacements: [shId, memberAId, `SH-ST-${suffix}`] }
    );
    await sequelize.query(
      `INSERT INTO share_transactions (id, share_account_id, transaction_type, shares_count, price_per_share, total_amount, reference, created_at)
       VALUES (UUID(), ?, 'PURCHASE', 50, 100.00, 5000.00, ?, NOW())`,
      { replacements: [shId, `SHR-ST-${suffix}`] }
    );

    staffToken = makeToken(staff);
    memberAToken = makeToken(uA, memberAId);
    memberBToken = makeToken(uB, memberBId);
  }, 45000);

  afterAll(async () => {
    try {
      if (createdShareAccIds.length > 0) {
        const shph = createdShareAccIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM share_transactions WHERE share_account_id IN (${shph})`, { replacements: createdShareAccIds });
        await sequelize.query(`DELETE FROM share_accounts WHERE id IN (${shph})`, { replacements: createdShareAccIds });
      }
      if (createdSavIds.length > 0) {
        const sph = createdSavIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM deposits WHERE savings_account_id IN (${sph})`, { replacements: createdSavIds });
        await sequelize.query(`DELETE FROM savings_accounts WHERE id IN (${sph})`, { replacements: createdSavIds });
      }
      if (createdMemberIds.length > 0) {
        const mph = createdMemberIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM members WHERE id IN (${mph})`, { replacements: createdMemberIds });
      }
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM audit_logs WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM users WHERE id IN (${uph})`, { replacements: createdUserIds });
      }
    } catch {
      // ignore cleanup warnings
    }
  }, 45000);

  it('generates reconciled JSON & PDF statements with date filtering and enforces member IDOR isolation', async () => {
    const today = new Date().toISOString().slice(0, 10);

    // 1. Member reads own statement JSON with opening/closing savings & shares
    const ownRes = await request(app)
      .get(`/api/v1/reports/statement?startDate=${today}&endDate=${today}`)
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(ownRes.status).toBe(200);
    const data = ownRes.body.data;
    expect(data.member.id).toBe(memberAId);
    expect(data.summary.closingSavingsBalance).toBe(15000);
    expect(data.summary.totalShareCapital).toBe(5000);
    expect(data.ledger.length).toBeGreaterThanOrEqual(2);

    // Category filter returns only share transactions
    const shOnlyRes = await request(app)
      .get('/api/v1/reports/statement?category=shares')
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(shOnlyRes.status).toBe(200);
    expect(shOnlyRes.body.data.ledger.every((r) => r.category === 'shares')).toBe(true);

    // Historical range with no activity returns empty ledger cleanly
    const oldRes = await request(app)
      .get('/api/v1/reports/statement?startDate=2015-01-01&endDate=2015-12-31')
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(oldRes.status).toBe(200);
    expect(oldRes.body.data.ledger.length).toBe(0);

    // 2. Member generates PDF statement with %PDF- binary magic bytes
    const pdfRes = await request(app)
      .get('/api/v1/reports/statement?format=pdf')
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfRes.body).toString('utf8', 0, 5)).toBe('%PDF-');

    // 3. IDOR protection: Member B blocked from accessing Member A's statement via path OR query param
    const idorPathRes = await request(app)
      .get(`/api/v1/reports/statement/${memberAId}`)
      .set('Authorization', `Bearer ${memberBToken}`);
    expect(idorPathRes.status).toBe(403);

    const idorQueryRes = await request(app)
      .get(`/api/v1/reports/statement?memberId=${memberAId}`)
      .set('Authorization', `Bearer ${memberBToken}`);
    expect(idorQueryRes.status).toBe(403);

    // 4. Authorized Loan Officer can inspect Member A's statement
    const staffRes = await request(app)
      .get(`/api/v1/reports/statement/${memberAId}`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffRes.status).toBe(200);
    expect(staffRes.body.data.member.id).toBe(memberAId);
  }, 120000);
});

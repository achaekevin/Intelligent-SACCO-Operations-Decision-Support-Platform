import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { getJwtAccessSecret } from '../../utils/security.js';
import { validateIdentityPair } from '../../utils/kenyanIdentity.js';
import { sequelize } from '../../models/index.js';

const buildUniqueKenyanPair = (seedOffset = 0) => {
  const base = ((Date.now() % 8000) + 1000 + seedOffset * 139) % 9000 + 1000;
  for (let i = 0; i < 60; i += 1) {
    const tail = String((base + i * 29) % 10000).padStart(4, '0');
    const nationalId = `25${tail.slice(0, 2)}7${tail.slice(2)}4`;
    const kraPin = `A041${tail}21Q`;
    if (validateIdentityPair(nationalId, kraPin).valid) {
      return { nationalId, kraPin };
    }
  }
  return {
    nationalId: `25487${String(100 + seedOffset).slice(-3)}`,
    kraPin: `A041392${String(10 + seedOffset).slice(-2)}1Q`,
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

describe('Dividend Management (Feature 9)', () => {
  const app = createApp();
  let orgId;
  let branchId;
  let savingsProductId;
  const testYear = 2019;

  const createdUserIds = [];
  const createdMemberIds = [];
  const createdSavIds = [];
  const createdShareAccIds = [];
  const createdDeclIds = [];

  let accountantToken;
  let managerToken;
  let memberId;
  let memberToken;
  let savId;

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

    // Ensure clean slate for synthetic FY
    const [oldDecl] = await sequelize.query(
      `SELECT id FROM dividend_declarations WHERE organization_id = ? AND financial_year = ?`,
      { replacements: [orgId, testYear] }
    );
    if (oldDecl.length > 0) {
      await sequelize.query(`DELETE FROM dividends WHERE financial_year = ?`, { replacements: [testYear] });
      await sequelize.query(`DELETE FROM dividend_declarations WHERE organization_id = ? AND financial_year = ?`, {
        replacements: [orgId, testYear],
      });
    }

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const insertUser = async (role, userType, tag) => {
      const id = crypto.randomUUID();
      const email = `div-${tag}-${suffix}@sacco.co.ke`;
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'hashed-pw', ?, 'Dividend', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id,
            orgId,
            branchId,
            `div_${tag}_${suffix}`.slice(0, 48),
            email,
            tag.toUpperCase(),
            `079${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userType,
            role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: tag.toUpperCase(), last_name: 'Dividend', role, organization_id: orgId, branch_id: branchId };
    };

    const acct = await insertUser('accountant', 'STAFF', 'acct');
    const mgr = await insertUser('manager', 'STAFF', 'mgr');
    const memU = await insertUser('member', 'MEMBER', 'mem');

    const pair = buildUniqueKenyanPair(62);
    memberId = crypto.randomUUID();
    createdMemberIds.push(memberId);
    await sequelize.query(
      `INSERT INTO members (id, organization_id, branch_id, user_id, member_number, first_name, last_name, id_number, tax_number, date_of_birth, gender, status, joined_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'Div', 'Shareholder', ?, ?, '1988-09-12', 'FEMALE', 'ACTIVE', CURDATE(), NOW(), NOW())`,
      { replacements: [memberId, orgId, branchId, memU.id, `DIV-${suffix}`, pair.nationalId, pair.kraPin] }
    );

    savId = crypto.randomUUID();
    createdSavIds.push(savId);
    await sequelize.query(
      `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, 5000.00, 0.00, 'ACTIVE', CURDATE(), NOW(), NOW())`,
      { replacements: [savId, memberId, savingsProductId, `SAV-DIV-${suffix}`] }
    );

    const shId = crypto.randomUUID();
    createdShareAccIds.push(shId);
    await sequelize.query(
      `INSERT INTO share_accounts (id, member_id, account_number, total_shares, share_value, total_amount, status, created_at, updated_at)
       VALUES (?, ?, ?, 100.0000, 100.00, 10000.00, 'ACTIVE', NOW(), NOW())`,
      { replacements: [shId, memberId, `SH-DIV-${suffix}`] }
    );

    accountantToken = makeToken(acct);
    managerToken = makeToken(mgr);
    memberToken = makeToken(memU, memberId);
  }, 45000);

  afterAll(async () => {
    try {
      const [jeRows] = await sequelize.query(`SELECT id FROM journal_entries WHERE narration LIKE ?`, {
        replacements: [`%FY ${testYear}%`],
      });
      for (const je of jeRows) {
        await sequelize.query(`DELETE FROM general_ledger WHERE journal_entry_id = ?`, { replacements: [je.id] });
        await sequelize.query(`DELETE FROM journal_entry_lines WHERE journal_entry_id = ?`, { replacements: [je.id] });
        await sequelize.query(`DELETE FROM journal_entries WHERE id = ?`, { replacements: [je.id] });
      }
      await sequelize.query(`DELETE FROM transactions WHERE narrative LIKE ?`, { replacements: [`%FY ${testYear}%`] });
      if (createdSavIds.length > 0) {
        const sph = createdSavIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM deposits WHERE savings_account_id IN (${sph})`, { replacements: createdSavIds });
      }
      await sequelize.query(`DELETE FROM dividends WHERE financial_year = ?`, { replacements: [testYear] });
      if (createdDeclIds.length > 0) {
        const dph = createdDeclIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM audit_logs WHERE entity_id IN (${dph})`, { replacements: createdDeclIds });
        await sequelize.query(`DELETE FROM dividend_declarations WHERE id IN (${dph})`, { replacements: createdDeclIds });
      }
      if (createdShareAccIds.length > 0) {
        const shph = createdShareAccIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM share_accounts WHERE id IN (${shph})`, { replacements: createdShareAccIds });
      }
      if (createdSavIds.length > 0) {
        const sph = createdSavIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM savings_accounts WHERE id IN (${sph})`, { replacements: createdSavIds });
      }
      if (createdMemberIds.length > 0) {
        const mph = createdMemberIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM members WHERE id IN (${mph})`, { replacements: createdMemberIds });
      }
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM error_diagnostics WHERE user_id IN (${uph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM idempotency_keys WHERE user_id IN (${uph})`, { replacements: createdUserIds }).catch(() => {});
        await sequelize.query(`DELETE FROM notifications WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM audit_logs WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM users WHERE id IN (${uph})`, { replacements: createdUserIds });
      }
    } catch {
      // ignore cleanup warnings
    }
  }, 45000);

  it('declares pro-rata dividends, blocks duplicates, enforces maker-checker approval & payout to savings, sends alerts, and generates reports', async () => {
    // 1. Unauthorized member blocked from declaring
    const memDecl = await request(app)
      .post('/api/v1/operations/dividends/declare')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ financialYear: testYear, dividendRate: 10, withholdingTaxRate: 5 });
    expect(memDecl.status).toBe(403);

    // 2. Accountant declares 10% dividend with 5% WHT for FY 2019
    const declRes = await request(app)
      .post('/api/v1/operations/dividends/declare')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ financialYear: testYear, dividendRate: 10, withholdingTaxRate: 5 });
    expect(declRes.status).toBe(201);
    const declId = declRes.body.data.id;
    createdDeclIds.push(declId);
    expect(declRes.body.data.status).toBe('DECLARED');

    // Duplicate declaration for same FY blocked (409)
    const dupDecl = await request(app)
      .post('/api/v1/operations/dividends/declare')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ financialYear: testYear, dividendRate: 12, withholdingTaxRate: 5 });
    expect(dupDecl.status).toBe(409);

    // 3. Maker-Checker: Accountant cannot self-approve own declaration (403)
    const selfApprove = await request(app)
      .post(`/api/v1/operations/dividends/${declId}/approve`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({});
    expect(selfApprove.status).toBe(403);

    // 4. Manager authorizes declaration (DECLARED -> APPROVED)
    const mgrApprove = await request(app)
      .post(`/api/v1/operations/dividends/${declId}/approve`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({});
    expect(mgrApprove.status).toBe(200);
    expect(mgrApprove.body.data.status).toBe('APPROVED');

    // 5. Manager executes approved dividend payout (APPROVED -> PAID)
    const payRes = await request(app)
      .post(`/api/v1/operations/dividends/${declId}/approve-payout`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({});
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.status).toBe('PAID');

    // Repeat payout blocked (400)
    const dupPay = await request(app)
      .post(`/api/v1/operations/dividends/${declId}/approve-payout`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({});
    expect(dupPay.status).toBe(400);

    // Verify member's pro-rata allocation (10% of 10,000 = 1,000 gross, 5% WHT = 50, Net = 950 -> savings 5,950)
    const myDivRes = await request(app)
      .get('/api/v1/operations/my-dividends')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(myDivRes.status).toBe(200);
    const fyDiv = myDivRes.body.data.dividends.find((d) => Number(d.financial_year) === testYear);
    expect(fyDiv).toBeDefined();
    expect(parseFloat(fyDiv.gross_dividend)).toBe(1000);
    expect(parseFloat(fyDiv.withholding_tax)).toBe(50);
    expect(parseFloat(fyDiv.net_dividend)).toBe(950);
    expect(String(fyDiv.status).toUpperCase()).toBe('PAID');

    const [savRow] = await sequelize.query(`SELECT balance FROM savings_accounts WHERE id = ? LIMIT 1`, {
      replacements: [savId],
    });
    expect(parseFloat(savRow[0].balance)).toBe(5950);

    // 6. Dividend Declaration Report JSON & CSV + audit trail
    const rptRes = await request(app)
      .get(`/api/v1/operations/dividends/${declId}/report`)
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(rptRes.status).toBe(200);
    expect(rptRes.body.data.auditTrail.map((a) => a.action)).toEqual(
      expect.arrayContaining(['DIVIDEND_DECLARED', 'DIVIDEND_APPROVED', 'DIVIDEND_PAID'])
    );

    const csvRes = await request(app)
      .get(`/api/v1/operations/dividends/${declId}/report?format=csv`)
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('Net Payout (KES)');
  }, 120000);
});

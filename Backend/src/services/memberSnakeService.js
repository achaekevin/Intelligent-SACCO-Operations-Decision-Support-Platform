import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { sequelize } from '../models/index.js';
import { NotFoundError, AppError, ConflictError } from '../utils/errors.js';
import { getPagination, generateMemberNumber, generateAccountNumber } from '../utils/helpers.js';
import { safeQuery, safeScalar, ensureGovernanceTables } from '../utils/schemaHelper.js';
import savingsSnakeService from './savingsSnakeService.js';
import emailService from './emailService.js';
import logger from '../utils/logger.js';

class MemberSnakeService {
  async selfRegister(data) {
    await ensureGovernanceTables();
    const { firstName, lastName, email, phone, nationalId, dateOfBirth, address, password } = data;
    const lowerEmail = String(email || '').trim().toLowerCase();
    const usernameVal = lowerEmail.slice(0, 100);

    const [revoked] = await safeQuery(
      `SELECT user_id FROM revoked_users WHERE LOWER(email) = ? LIMIT 1`,
      [lowerEmail]
    );
    if (revoked) {
      throw new ConflictError('This email address has been permanently revoked from the system.');
    }

    const [existingUser] = await safeQuery(
      `SELECT id FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1`,
      [lowerEmail, usernameVal]
    );
    if (existingUser) {
      throw new ConflictError('A user with this email already exists.');
    }

    const [org] = await safeQuery(
      `SELECT id, name FROM organizations WHERE UPPER(status) = 'ACTIVE' ORDER BY created_at ASC LIMIT 1`
    );
    if (!org) throw new AppError('No active SACCO found. Please contact support.', 400);

    const [branch] = await safeQuery(
      `SELECT id FROM branches WHERE organization_id = ? AND UPPER(status) = 'ACTIVE' ORDER BY created_at ASC LIMIT 1`,
      [org.id]
    );
    if (!branch) throw new AppError('No active branch found. Please contact support.', 400);

    const [phoneExists] = await safeQuery(
      `SELECT mc.id FROM member_contacts mc JOIN members m ON m.id = mc.member_id
       WHERE m.organization_id = ? AND mc.contact_value = ? LIMIT 1`,
      [org.id, phone]
    );
    if (phoneExists) throw new ConflictError('A member with this phone number already exists.');

    const [idExists] = await safeQuery(
      `SELECT id FROM members WHERE id_number = ? LIMIT 1`,
      [nationalId]
    );
    if (idExists) throw new ConflictError('A member with this national ID already exists.');

    let seqNum = Number(await safeScalar(`SELECT COUNT(*) AS total FROM members`, [])) + 1;
    let memberNumber = generateMemberNumber(seqNum);
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const [taken] = await safeQuery(`SELECT id FROM members WHERE member_number = ? LIMIT 1`, [memberNumber]);
      if (!taken) break;
      seqNum += 1;
      memberNumber = generateMemberNumber(seqNum);
    }

    const userId = crypto.randomUUID();
    const memberId = crypto.randomUUID();
    const bcryptRounds = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12;
    const hash = await bcrypt.hash(password, bcryptRounds);

    const t = await sequelize.transaction();
    try {
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'MEMBER', 'member', 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [userId, org.id, branch.id, usernameVal, lowerEmail, hash, firstName, lastName, phone],
          transaction: t,
        }
      );

      await sequelize.query(
        `INSERT INTO members (id, organization_id, branch_id, user_id, member_number, first_name, last_name, id_number, id_type, date_of_birth, status, joined_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'NATIONAL_ID', ?, 'ACTIVE', CURDATE(), NOW(), NOW())`,
        {
          replacements: [memberId, org.id, branch.id, userId, memberNumber, firstName, lastName, nationalId, dateOfBirth ? String(dateOfBirth).slice(0, 10) : null],
          transaction: t,
        }
      );

      await sequelize.query(
        `INSERT INTO member_contacts (id, member_id, contact_type, contact_value, is_verified, created_at)
         VALUES (UUID(), ?, 'PRIMARY_PHONE', ?, 1, NOW()), (UUID(), ?, 'EMAIL', ?, 1, NOW())`,
        { replacements: [memberId, phone, memberId, lowerEmail], transaction: t }
      );

      await sequelize.query(
        `INSERT INTO member_addresses (id, member_id, address_type, street, city, country, is_primary, created_at)
         VALUES (UUID(), ?, 'RESIDENTIAL', ?, 'Kisii', 'Kenya', 1, NOW())`,
        { replacements: [memberId, address || ''], transaction: t }
      );

      const [savProd] = await sequelize.query(
        `SELECT id FROM savings_products WHERE organization_id = ? AND UPPER(status) = 'ACTIVE' ORDER BY code = 'SAV-BOSA' DESC, created_at ASC LIMIT 1`,
        { replacements: [org.id], transaction: t }
      );
      if (savProd?.[0]?.id) {
        await sequelize.query(
          `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
           VALUES (UUID(), ?, ?, ?, 0.00, 0.00, 'ACTIVE', CURDATE(), NOW(), NOW())`,
          { replacements: [memberId, savProd[0].id, generateAccountNumber('SAV')], transaction: t }
        );
      }

      await sequelize.query(
        `INSERT INTO share_accounts (id, member_id, account_number, total_shares, share_value, total_amount, status, created_at, updated_at)
         VALUES (UUID(), ?, ?, 0, 100.00, 0.00, 'ACTIVE', NOW(), NOW())`,
        { replacements: [memberId, generateAccountNumber('SHR')], transaction: t }
      );

      await t.commit();
    } catch (err) {
      await t.rollback();
      throw err;
    }

    emailService.sendWelcomeEmail({ firstName, lastName, email: lowerEmail }).catch((e) => {
      logger.warn('Self-registration welcome email skipped/failed:', e.message);
    });

    return {
      id: memberId,
      memberNumber,
      firstName,
      lastName,
      email: lowerEmail,
      role: 'member',
      status: 'active',
      message: 'Membership application approved and account activated',
    };
  }

  async activate(id, organizationId, activatedBy) {
    await ensureGovernanceTables();
    const [member] = await safeQuery(
      `SELECT m.*, mc.contact_value AS contact_email
       FROM members m
       LEFT JOIN member_contacts mc ON mc.member_id = m.id AND mc.contact_type = 'EMAIL'
       WHERE m.id = ? AND m.organization_id = ? LIMIT 1`,
      [id, organizationId]
    );
    if (!member) throw new NotFoundError('Member not found.');
    if (String(member.status).toUpperCase() === 'ACTIVE') {
      throw new AppError('Member is already active.', 400);
    }

    const t = await sequelize.transaction();
    try {
      await sequelize.query(
        `UPDATE members SET status = 'ACTIVE', updated_at = NOW() WHERE id = ? AND organization_id = ?`,
        { replacements: [id, organizationId], transaction: t }
      );

      if (member.user_id) {
        await sequelize.query(
          `UPDATE users SET status = 'ACTIVE', updated_at = NOW() WHERE id = ?`,
          { replacements: [member.user_id], transaction: t }
        );
      }

      const [existingSav] = await sequelize.query(
        `SELECT id FROM savings_accounts WHERE member_id = ? LIMIT 1`,
        { replacements: [id], transaction: t }
      );
      if (!existingSav || existingSav.length === 0) {
        const [prod] = await sequelize.query(
          `SELECT id FROM savings_products WHERE organization_id = ? AND status = 'ACTIVE' ORDER BY code = 'SAV-BOSA' DESC, created_at ASC LIMIT 1`,
          { replacements: [organizationId], transaction: t }
        );
        await sequelize.query(
          `INSERT INTO savings_accounts (id, member_id, product_id, account_number, balance, locked_balance, status, opened_date, created_at, updated_at)
           VALUES (UUID(), ?, ?, ?, 0.00, 0.00, 'ACTIVE', CURDATE(), NOW(), NOW())`,
          { replacements: [id, prod?.[0]?.id || null, generateAccountNumber('SAV')], transaction: t }
        );
      }

      const [existingShare] = await sequelize.query(
        `SELECT id FROM share_accounts WHERE member_id = ? LIMIT 1`,
        { replacements: [id], transaction: t }
      );
      if (!existingShare || existingShare.length === 0) {
        await sequelize.query(
          `INSERT INTO share_accounts (id, member_id, account_number, total_shares, share_value, total_amount, status, created_at, updated_at)
           VALUES (UUID(), ?, ?, 0, 100.00, 0.00, 'ACTIVE', NOW(), NOW())`,
          { replacements: [id, generateAccountNumber('SHR')], transaction: t }
        );
      }

      await sequelize.query(
        `INSERT INTO member_status_history (id, member_id, previous_status, new_status, reason, changed_by, created_at)
         VALUES (UUID(), ?, ?, 'ACTIVE', 'Activated by staff', ?, NOW())`,
        { replacements: [id, member.status || 'PENDING', activatedBy || null], transaction: t }
      ).catch(() => {});

      await t.commit();
    } catch (err) {
      await t.rollback();
      throw err;
    }

    return this.getById(id, organizationId);
  }

  async suspend(id, organizationId, suspendedBy, reason) {
    const [member] = await safeQuery(
      `SELECT id, user_id, status FROM members WHERE id = ? AND organization_id = ? LIMIT 1`,
      [id, organizationId]
    );
    if (!member) throw new NotFoundError('Member not found.');

    const activeLoans = Number(
      await safeScalar(`SELECT COUNT(*) AS val FROM loans WHERE member_id = ? AND status IN ('ACTIVE','RESTRUCTURED')`, [id])
    );
    if (activeLoans > 0) throw new AppError('Cannot suspend member with active loans.', 400);

    const t = await sequelize.transaction();
    try {
      await sequelize.query(
        `UPDATE members SET status = 'SUSPENDED', updated_at = NOW() WHERE id = ?`,
        { replacements: [id], transaction: t }
      );
      if (member.user_id) {
        await sequelize.query(
          `UPDATE users SET status = 'INACTIVE', updated_at = NOW() WHERE id = ?`,
          { replacements: [member.user_id], transaction: t }
        );
      }
      await sequelize.query(
        `INSERT INTO member_status_history (id, member_id, previous_status, new_status, reason, changed_by, created_at)
         VALUES (UUID(), ?, ?, 'SUSPENDED', ?, ?, NOW())`,
        { replacements: [id, member.status || 'ACTIVE', reason || 'Administrative suspension', suspendedBy || null], transaction: t }
      ).catch(() => {});
      await t.commit();
    } catch (err) {
      await t.rollback();
      throw err;
    }

    return this.getById(id, organizationId);
  }
  async list(organizationId, query = {}) {
    const { page, limit, offset } = getPagination(query);
    const params = [organizationId];
    let extra = '';
    if (query.status) { extra += ' AND LOWER(m.status) = ?'; params.push(String(query.status).toLowerCase()); }
    if (query.branchId) { extra += ' AND m.branch_id = ?'; params.push(query.branchId); }
    if (query.search) {
      extra += ' AND (m.member_number LIKE ? OR m.first_name LIKE ? OR m.last_name LIKE ? OR m.id_number LIKE ?)';
      const pat = `%${query.search}%`;
      params.push(pat, pat, pat, pat);
    }

    const total = await safeScalar(`SELECT COUNT(*) AS total FROM members m WHERE m.organization_id = ? ${extra}`, params);
    const rows = await safeQuery(
      `SELECT m.*, u.email AS user_email, u.phone AS user_phone, b.name AS branch_name, b.code AS branch_code,
              (SELECT contact_value FROM member_contacts mc WHERE mc.member_id = m.id AND mc.contact_type = 'PRIMARY_PHONE' LIMIT 1) AS contact_phone,
              (SELECT contact_value FROM member_contacts mc WHERE mc.member_id = m.id AND mc.contact_type = 'EMAIL' LIMIT 1) AS contact_email,
              (SELECT COALESCE(SUM(sa.balance), 0) FROM savings_accounts sa WHERE sa.member_id = m.id AND sa.status = 'ACTIVE') AS total_savings
       FROM members m
       LEFT JOIN users u ON u.id = m.user_id
       LEFT JOIN branches b ON b.id = m.branch_id
       WHERE m.organization_id = ? ${extra}
       ORDER BY m.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const members = rows.map((r) => ({
      id: r.id,
      organizationId: r.organization_id,
      branchId: r.branch_id,
      userId: r.user_id,
      memberNumber: r.member_number,
      firstName: r.first_name,
      lastName: r.last_name,
      fullName: `${r.first_name || ''} ${r.last_name || ''}`.trim(),
      nationalId: r.id_number,
      kraPin: r.tax_number || null,
      gender: String(r.gender || 'OTHER').toLowerCase(),
      dateOfBirth: r.date_of_birth,
      phone: r.contact_phone || r.user_phone || '',
      email: r.contact_email || r.user_email || '',
      status: String(r.status || 'ACTIVE').toLowerCase(),
      joiningDate: r.joined_date || r.created_at,
      totalSavings: parseFloat(r.total_savings || 0),
      branch: r.branch_name ? { id: r.branch_id, name: r.branch_name, code: r.branch_code } : null,
    }));

    return { members, total, page, limit };
  }

  async getById(id, organizationId) {
    const { members } = await this.list(organizationId, { limit: 500 });
    const found = members.find((m) => m.id === id);
    if (!found) throw new NotFoundError('Member not found.');
    const [addresses, nok, emp] = await Promise.all([
      safeQuery(`SELECT * FROM member_addresses WHERE member_id = ?`, [id]),
      safeQuery(`SELECT * FROM next_of_kin WHERE member_id = ?`, [id]),
      safeQuery(`SELECT * FROM member_employment WHERE member_id = ?`, [id]),
    ]);
    return {
      ...found,
      address: addresses[0]?.street || '',
      city: addresses[0]?.city || '',
      county: addresses[0]?.state_province || '',
      nextOfKin: nok,
      employment: emp[0] || null,
      employer: emp[0]?.employer_name || null,
      occupation: emp[0]?.job_title || null,
    };
  }

  async updatePermittedProfile(memberId, organizationId, data) {
    const existing = await this.getById(memberId, organizationId);
    // Permitted fields only: phone, email, address, city, maritalStatus (never status/memberNumber/nationalId)
    if (data.phone) {
      const [phRow] = await safeQuery(
        `SELECT id FROM member_contacts WHERE member_id = ? AND contact_type = 'PRIMARY_PHONE' LIMIT 1`,
        [memberId]
      );
      if (phRow) {
        await sequelize.query(`UPDATE member_contacts SET contact_value = ? WHERE id = ?`, { replacements: [data.phone, phRow.id] });
      } else {
        await sequelize.query(`INSERT INTO member_contacts (id, member_id, contact_type, contact_value, is_verified, created_at) VALUES (UUID(), ?, 'PRIMARY_PHONE', ?, 1, NOW())`, { replacements: [memberId, data.phone] });
      }
      if (existing.userId) {
        await sequelize.query(`UPDATE users SET phone = ?, updated_at = NOW() WHERE id = ?`, { replacements: [data.phone, existing.userId] });
      }
    }
    if (data.address || data.city) {
      const [addrRow] = await safeQuery(`SELECT id FROM member_addresses WHERE member_id = ? LIMIT 1`, [memberId]);
      if (addrRow) {
        await sequelize.query(`UPDATE member_addresses SET street = COALESCE(?, street), city = COALESCE(?, city) WHERE id = ?`, {
          replacements: [data.address || null, data.city || null, addrRow.id],
        });
      } else {
        await sequelize.query(`INSERT INTO member_addresses (id, member_id, address_type, street, city, country, is_primary, created_at) VALUES (UUID(), ?, 'RESIDENTIAL', ?, ?, 'Kenya', 1, NOW())`, {
          replacements: [memberId, data.address || '', data.city || 'Nairobi'],
        });
      }
    }
    return this.getById(memberId, organizationId);
  }

  async getStats(organizationId) {
    const [total, active, suspended, pending] = await Promise.all([
      safeScalar(`SELECT COUNT(*) AS total FROM members WHERE organization_id = ?`, [organizationId]),
      safeScalar(`SELECT COUNT(*) AS total FROM members WHERE organization_id = ? AND status = 'ACTIVE'`, [organizationId]),
      safeScalar(`SELECT COUNT(*) AS total FROM members WHERE organization_id = ? AND status = 'SUSPENDED'`, [organizationId]),
      safeScalar(`SELECT COUNT(*) AS total FROM members WHERE organization_id = ? AND status = 'PENDING'`, [organizationId]),
    ]);
    return { total, active, suspended, pending };
  }

  async search(organizationId, query) {
    if (!query || !query.trim()) return [];
    const { members } = await this.list(organizationId, { search: query.trim(), limit: 20 });
    return members;
  }

  async getStatement(memberId, organizationId) {
    const member = await this.getById(memberId, organizationId);
    const accounts = await savingsSnakeService.getAccountsByMember(memberId, organizationId);
    const allTxns = await savingsSnakeService.getTransactions(organizationId, { limit: 200 });
    const transactions = allTxns.transactions.filter((t) => t.memberId === memberId);
    return { member, accounts, transactions };
  }

  async getFullProfile(memberId, organizationId) {
    const member = await this.getById(memberId, organizationId);
    const accounts = await savingsSnakeService.getAccountsByMember(memberId, organizationId);
    const shareTotal = await safeScalar(
      `SELECT COALESCE(SUM(total_amount), 0) AS total FROM share_accounts WHERE member_id = ? AND status = 'ACTIVE'`,
      [memberId]
    );
    const savingsBalance = accounts.reduce((s, a) => s + a.balance, 0);
    const loans = await safeQuery(`SELECT * FROM loans WHERE member_id = ? ORDER BY created_at DESC`, [memberId]);
    const activeLoans = loans.filter((l) => ['ACTIVE', 'RESTRUCTURED'].includes(l.status));
    const totalLoanBalance = activeLoans.reduce((s, l) => s + parseFloat(l.balance_amount || 0), 0);
    const { transactions } = await this.getStatement(memberId, organizationId);
    return {
      member,
      accounts,
      summary: {
        savingsBalance,
        shareCapital: shareTotal,
        totalSavings: savingsBalance + shareTotal,
        activeLoanCount: activeLoans.length,
        totalLoanBalance,
        loanArrears: 0,
      },
      loans: loans.map((l) => ({
        id: l.id,
        loanNumber: l.loan_number,
        principalAmount: parseFloat(l.principal_amount || 0),
        outstandingBalance: parseFloat(l.balance_amount || 0),
        status: String(l.status || 'ACTIVE').toLowerCase(),
        disbursementDate: l.disbursed_at,
        maturityDate: l.maturity_date,
        interestRate: parseFloat(l.interest_rate || 0),
      })),
      recentTransactions: transactions.slice(0, 10),
    };
  }
}

export default new MemberSnakeService();

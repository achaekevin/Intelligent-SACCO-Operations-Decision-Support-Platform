import { sequelize } from '../models/index.js';
import { NotFoundError, AppError } from '../utils/errors.js';
import { getPagination } from '../utils/helpers.js';
import { safeQuery, safeScalar } from '../utils/schemaHelper.js';
import savingsSnakeService from './savingsSnakeService.js';

class MemberSnakeService {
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

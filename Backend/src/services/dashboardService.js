import { Op } from 'sequelize';
import sequelize from '../config/database.js';
import {
  Member,
  SavingsAccount,
  Loan,
  LoanRepayment,
  Branch,
  User,
} from '../models/index.js';

/**
 * Inspects actual MySQL schema in `sacco_db` once and caches table/column conventions
 * so dashboard queries work accurately against both the existing snake_case database
 * and camelCase Sequelize-migrated schemas without altering working tables/models.
 */
let cachedSchemaInfo = null;

export const getSchemaInfo = async () => {
  if (cachedSchemaInfo) return cachedSchemaInfo;

  try {
    const [tables] = await sequelize.query(
      `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`
    );
    const tableSet = new Set(tables.map((t) => t.TABLE_NAME));

    const [memberCols] = await sequelize.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'members'`
    );
    const memberColSet = new Set(memberCols.map((c) => c.COLUMN_NAME));

    const [loanCols] = await sequelize.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'loans'`
    );
    const loanColSet = new Set(loanCols.map((c) => c.COLUMN_NAME));

    cachedSchemaInfo = {
      isSnakeCase: memberColSet.has('organization_id'),
      hasSavingsTransactions: tableSet.has('savings_transactions'),
      hasTransactionsTable: tableSet.has('transactions'),
      hasDepositsTable: tableSet.has('deposits'),
      hasWithdrawalsTable: tableSet.has('withdrawals'),
      hasShareAccounts: tableSet.has('share_accounts'),
      hasLoanApplications: tableSet.has('loan_applications'),
      hasIncomeTable: tableSet.has('income'),
      hasExpensesTable: tableSet.has('expenses'),
      hasJournalEntries: tableSet.has('journal_entries'),
      hasAuditLogs: tableSet.has('audit_logs'),
      hasLoansOrganizationId: loanColSet.has('organizationId') || loanColSet.has('organization_id'),
    };
  } catch {
    cachedSchemaInfo = {
      isSnakeCase: false,
      hasSavingsTransactions: true,
      hasTransactionsTable: false,
      hasDepositsTable: false,
      hasWithdrawalsTable: false,
      hasShareAccounts: false,
      hasLoanApplications: false,
      hasIncomeTable: false,
      hasExpensesTable: false,
      hasJournalEntries: true,
      hasAuditLogs: true,
      hasLoansOrganizationId: true,
    };
  }

  return cachedSchemaInfo;
};

const isTransientDbError = (err) => {
  const code = err?.parent?.code || err?.original?.code || err?.code || '';
  const name = String(err?.name || '');
  return (
    name.startsWith('SequelizeConnection') ||
    name === 'SequelizeAccessDeniedError' ||
    [
      'ECONNREFUSED',
      'ECONNRESET',
      'ETIMEDOUT',
      'ENOTFOUND',
      'PROTOCOL_CONNECTION_LOST',
      'ER_ACCESS_DENIED_ERROR',
    ].includes(code)
  );
};

const safeScalar = async (sql, replacements = [], field = 'val') => {
  try {
    const [[row]] = await sequelize.query(sql, { replacements });
    return row?.[field] ?? 0;
  } catch (err) {
    if (isTransientDbError(err)) throw err;
    return 0;
  }
};

const safeRows = async (sql, replacements = []) => {
  try {
    const [rows] = await sequelize.query(sql, { replacements });
    return rows || [];
  } catch (err) {
    if (isTransientDbError(err)) throw err;
    return [];
  }
};

class DashboardService {
  async resolveOrganizationId(preferredOrgId = null) {
    if (preferredOrgId) return preferredOrgId;
    const rows = await safeRows(`SELECT id FROM organizations ORDER BY created_at ASC, id ASC LIMIT 1`);
    if (rows[0]?.id) return rows[0].id;
    const altRows = await safeRows(`SELECT id FROM organizations LIMIT 1`);
    return altRows[0]?.id || null;
  }

  async getAdminStats(organizationId) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    if (schema.isSnakeCase) {
      const totalMembers = Number(
        await safeScalar(
          `SELECT COUNT(*) AS val FROM members WHERE organization_id = ? AND UPPER(status) IN ('ACTIVE','PENDING')`,
          [orgId]
        )
      );
      const activeMembers = Number(
        await safeScalar(
          `SELECT COUNT(*) AS val FROM members WHERE organization_id = ? AND UPPER(status) = 'ACTIVE'`,
          [orgId]
        )
      );
      const totalSavingsOnly = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(sa.balance), 0) AS val
           FROM savings_accounts sa
           INNER JOIN members m ON m.id = sa.member_id
           WHERE m.organization_id = ? AND UPPER(sa.status) = 'ACTIVE'`,
          [orgId]
        )
      );
      const totalShareCapital = schema.hasShareAccounts
        ? Number(
            await safeScalar(
              `SELECT COALESCE(SUM(sh.total_amount), 0) AS val
               FROM share_accounts sh
               INNER JOIN members m ON m.id = sh.member_id
               WHERE m.organization_id = ? AND UPPER(sh.status) = 'ACTIVE'`,
              [orgId]
            )
          )
        : 0;
      const totalSavings = totalSavingsOnly;

      const activeLoans = Number(
        await safeScalar(
          `SELECT COUNT(*) AS val
           FROM loans l
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND UPPER(l.status) IN ('DISBURSED','ACTIVE','RESTRUCTURED')`,
          [orgId]
        )
      );

      const pendingFromLoans = Number(
        await safeScalar(
          `SELECT COUNT(*) AS val
           FROM loans l
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND UPPER(l.status) IN ('PENDING','UNDER_REVIEW')`,
          [orgId]
        )
      );
      const pendingFromApps = schema.hasLoanApplications
        ? Number(
            await safeScalar(
              `SELECT COUNT(*) AS val
               FROM loan_applications la
               INNER JOIN members m ON m.id = la.member_id
               WHERE m.organization_id = ? AND UPPER(la.status) IN ('PENDING','UNDER_REVIEW','SUBMITTED','VERIFIED')`,
              [orgId]
            )
          )
        : 0;
      const pendingLoans = pendingFromLoans + pendingFromApps;

      const outstandingLoans = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(l.balance_amount), 0) AS val
           FROM loans l
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND UPPER(l.status) IN ('DISBURSED','ACTIVE','RESTRUCTURED')`,
          [orgId]
        )
      );

      const totalDeposits = schema.hasDepositsTable
        ? Number(
            await safeScalar(
              `SELECT COALESCE(SUM(d.amount), 0) AS val
               FROM deposits d
               INNER JOIN savings_accounts sa ON sa.id = d.savings_account_id
               INNER JOIN members m ON m.id = sa.member_id
               WHERE m.organization_id = ? AND UPPER(d.status) = 'COMPLETED' AND d.created_at >= ?`,
              [orgId, startOfMonth]
            )
          )
        : 0;

      const totalWithdrawals = schema.hasWithdrawalsTable
        ? Number(
            await safeScalar(
              `SELECT COALESCE(SUM(w.amount), 0) AS val
               FROM withdrawals w
               INNER JOIN savings_accounts sa ON sa.id = w.savings_account_id
               INNER JOIN members m ON m.id = sa.member_id
               WHERE m.organization_id = ? AND UPPER(w.status) = 'COMPLETED' AND w.created_at >= ?`,
              [orgId, startOfMonth]
            )
          )
        : 0;

      const interestIncomeMTD = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(lr.interest_paid), 0) AS val
           FROM loan_repayments lr
           INNER JOIN loans l ON l.id = lr.loan_id
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND lr.payment_date >= ?`,
          [orgId, startOfMonth]
        )
      );
      const extraIncomeMTD = schema.hasIncomeTable
        ? Number(
            await safeScalar(
              `SELECT COALESCE(SUM(i.amount), 0) AS val
               FROM income i
               INNER JOIN branches b ON b.id = i.branch_id
               WHERE b.organization_id = ? AND i.income_date >= ?`,
              [orgId, startOfMonth]
            )
          )
        : 0;
      const monthlyIncome = interestIncomeMTD + extraIncomeMTD;

      const ytdInterest = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(lr.interest_paid), 0) AS val
           FROM loan_repayments lr
           INNER JOIN loans l ON l.id = lr.loan_id
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND lr.payment_date >= ?`,
          [orgId, startOfYear]
        )
      );
      const ytdExtraIncome = schema.hasIncomeTable
        ? Number(
            await safeScalar(
              `SELECT COALESCE(SUM(i.amount), 0) AS val
               FROM income i
               INNER JOIN branches b ON b.id = i.branch_id
               WHERE b.organization_id = ? AND i.income_date >= ?`,
              [orgId, startOfYear]
            )
          )
        : 0;
      const yearToDateRevenue = ytdInterest + ytdExtraIncome;

      const totalBranches = Number(
        await safeScalar(
          `SELECT COUNT(*) AS val FROM branches WHERE organization_id = ? AND UPPER(status) = 'ACTIVE'`,
          [orgId]
        )
      );

      const totalLoans = Number(
        await safeScalar(
          `SELECT COUNT(*) AS val
           FROM loans l
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND UPPER(l.status) IN ('DISBURSED','ACTIVE','DEFAULTED','COMPLETED','PAID_OFF','RESTRUCTURED','WRITTEN_OFF')`,
          [orgId]
        )
      );

      const totalLoanPrincipal = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(l.principal_amount), 0) AS val
           FROM loans l
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND UPPER(l.status) IN ('DISBURSED','ACTIVE','DEFAULTED','COMPLETED','PAID_OFF','RESTRUCTURED','WRITTEN_OFF')`,
          [orgId]
        )
      );
      const defaultedLoanPrincipal = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(l.balance_amount), 0) AS val
           FROM loans l
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND UPPER(l.status) = 'DEFAULTED'`,
          [orgId]
        )
      );
      const loanDefaultRate =
        totalLoanPrincipal > 0
          ? parseFloat(((defaultedLoanPrincipal / totalLoanPrincipal) * 100).toFixed(2))
          : 0;

      const totalRepayable = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(l.total_repayable), 0) AS val
           FROM loans l
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND UPPER(l.status) IN ('DISBURSED','ACTIVE','COMPLETED','DEFAULTED','PAID_OFF','RESTRUCTURED','WRITTEN_OFF')`,
          [orgId]
        )
      );
      const totalRepaid = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(lr.amount_paid), 0) AS val
           FROM loan_repayments lr
           INNER JOIN loans l ON l.id = lr.loan_id
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ?`,
          [orgId]
        )
      );
      const loanRecoveryRate =
        totalRepayable > 0
          ? parseFloat(Math.min(100, (totalRepaid / totalRepayable) * 100).toFixed(1))
          : 0;

      const par30Balance = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(l.balance_amount), 0) AS val
           FROM loans l
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND UPPER(l.status) IN ('DISBURSED','ACTIVE','DEFAULTED','RESTRUCTURED')
           AND l.maturity_date IS NOT NULL AND l.maturity_date < DATE_SUB(NOW(), INTERVAL 30 DAY)`,
          [orgId]
        )
      );
      const par30Ratio =
        outstandingLoans > 0
          ? parseFloat(((par30Balance / outstandingLoans) * 100).toFixed(2))
          : loanDefaultRate;

      const totalPool = totalSavings + totalShareCapital;
      const liquidityRatio =
        totalPool > 0
          ? parseFloat(Math.max(0, ((totalPool - outstandingLoans) / totalPool) * 100).toFixed(1))
          : 0;

      return {
        totalMembers,
        activeMembers,
        totalSavings,
        totalShareCapital,
        totalLoans,
        activeLoans,
        pendingLoans,
        outstandingLoans,
        totalDeposits,
        totalWithdrawals,
        netCashFlow: totalDeposits - totalWithdrawals,
        monthlyIncome,
        yearToDateRevenue,
        totalBranches,
        loanDefaultRate,
        par30Ratio,
        loanRecoveryRate,
        liquidityRatio,
      };
    }

    // Legacy camelCase schema path
    const totalMembers = await Member.count({
      where: { organizationId: orgId, status: { [Op.in]: ['active', 'pending'] } },
    });
    const activeMembers = await Member.count({
      where: { organizationId: orgId, status: 'active' },
    });
    const totalSavings = Number(
      await safeScalar(
        `SELECT SUM(balance) as val FROM savings_accounts WHERE organizationId = ? AND status = 'active'`,
        [orgId]
      )
    );
    const totalShareCapital = Number(
      await safeScalar(
        `SELECT SUM(balance) as val FROM savings_accounts WHERE organizationId = ? AND accountType = 'share_capital' AND status = 'active'`,
        [orgId]
      )
    );
    const activeLoans = await Loan.count({ where: { organizationId: orgId, status: 'disbursed' } });
    const pendingLoans = await Loan.count({ where: { organizationId: orgId, status: 'pending' } });
    const outstandingLoans = Number(
      await safeScalar(
        `SELECT SUM(principalBalance) as val FROM loans WHERE organizationId = ? AND status = 'disbursed'`,
        [orgId]
      )
    );
    const totalDeposits = Number(
      await safeScalar(
        `SELECT SUM(amount) as val FROM savings_transactions WHERE organizationId = ? AND type = 'deposit' AND status = 'completed' AND createdAt >= ?`,
        [orgId, startOfMonth]
      )
    );
    const totalWithdrawals = Number(
      await safeScalar(
        `SELECT SUM(amount) as val FROM savings_transactions WHERE organizationId = ? AND type = 'withdrawal' AND status = 'completed' AND createdAt >= ?`,
        [orgId, startOfMonth]
      )
    );
    const interestIncome = Number(
      await safeScalar(
        `SELECT SUM(interestPaid) as val FROM loan_repayments WHERE organizationId = ? AND status IN ('paid', 'partial') AND paymentDate >= ?`,
        [orgId, startOfMonth]
      )
    );
    const feeIncome = Number(
      await safeScalar(
        `SELECT SUM(processingFee + insuranceFee) as val FROM loans WHERE organizationId = ? AND status IN ('disbursed', 'completed') AND disbursedAt >= ?`,
        [orgId, startOfMonth]
      )
    );
    const ytdInterest = Number(
      await safeScalar(
        `SELECT SUM(interestPaid) as val FROM loan_repayments WHERE organizationId = ? AND status IN ('paid', 'partial') AND paymentDate >= ?`,
        [orgId, startOfYear]
      )
    );
    const ytdFees = Number(
      await safeScalar(
        `SELECT SUM(processingFee + insuranceFee) as val FROM loans WHERE organizationId = ? AND status IN ('disbursed', 'completed') AND disbursedAt >= ?`,
        [orgId, startOfYear]
      )
    );
    const totalBranches = await Branch.count({ where: { organizationId: orgId, status: 'active' } });
    const totalLoans = await Loan.count({
      where: { organizationId: orgId, status: { [Op.in]: ['disbursed', 'active', 'defaulted', 'completed', 'paid_off'] } },
    });
    const totalLoanAmount = (await Loan.sum('principalAmount', {
      where: { organizationId: orgId, status: { [Op.in]: ['disbursed', 'active', 'defaulted', 'completed', 'paid_off'] } },
    })) || 0;
    const defaultedLoanAmount = (await Loan.sum('principalAmount', {
      where: { organizationId: orgId, status: 'defaulted' },
    })) || 0;
    const loanDefaultRate = totalLoanAmount > 0 ? parseFloat(((defaultedLoanAmount / totalLoanAmount) * 100).toFixed(2)) : 0;

    return {
      totalMembers,
      activeMembers,
      totalSavings,
      totalShareCapital,
      totalLoans,
      activeLoans,
      pendingLoans,
      outstandingLoans,
      totalDeposits,
      totalWithdrawals,
      netCashFlow: totalDeposits - totalWithdrawals,
      monthlyIncome: interestIncome + feeIncome,
      yearToDateRevenue: ytdInterest + ytdFees,
      totalBranches,
      loanDefaultRate,
      par30Ratio: loanDefaultRate,
      loanRecoveryRate: totalLoanAmount > 0 ? parseFloat((100 - loanDefaultRate).toFixed(1)) : 0,
      liquidityRatio: totalSavings > 0 ? parseFloat(Math.max(0, ((totalSavings - outstandingLoans) / totalSavings) * 100).toFixed(1)) : 0,
    };
  }

  async getRecentTransactions(organizationId, limit = 10) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const safeLimit = Math.max(1, Math.min(50, parseInt(limit) || 10));

    if (schema.isSnakeCase) {
      const rows = await safeRows(
        `SELECT t.id, t.transaction_number AS reference, t.type, t.amount, t.status, t.created_at AS date,
                t.narrative AS description, b.name AS branchName
         FROM transactions t
         LEFT JOIN branches b ON b.id = t.branch_id
         WHERE t.organization_id = ?
         ORDER BY t.created_at DESC
         LIMIT ?`,
        [orgId, safeLimit]
      );
      if (rows.length > 0) {
        return rows.map((tx) => ({
          id: tx.id,
          reference: tx.reference,
          type: tx.type,
          amount: parseFloat(tx.amount || 0),
          status: (tx.status || '').toLowerCase(),
          date: tx.date,
          description: tx.description,
          member: tx.branchName ? { name: tx.branchName } : null,
        }));
      }

      // Also check deposits if transactions table is empty
      const depositRows = await safeRows(
        `SELECT d.id, d.transaction_reference AS reference, 'deposit' AS type, d.amount, d.status, d.created_at AS date,
                d.payment_method AS paymentMethod, m.id AS memberId, m.first_name, m.last_name, m.member_number
         FROM deposits d
         INNER JOIN savings_accounts sa ON sa.id = d.savings_account_id
         INNER JOIN members m ON m.id = sa.member_id
         WHERE m.organization_id = ?
         ORDER BY d.created_at DESC
         LIMIT ?`,
        [orgId, safeLimit]
      );
      return depositRows.map((tx) => ({
        id: tx.id,
        reference: tx.reference,
        type: tx.type,
        amount: parseFloat(tx.amount || 0),
        status: (tx.status || '').toLowerCase(),
        date: tx.date,
        paymentMethod: tx.paymentMethod,
        member: {
          id: tx.memberId,
          name: `${tx.first_name} ${tx.last_name}`.trim(),
          memberNumber: tx.member_number,
        },
      }));
    }

    const { SavingsTransaction } = await import('../models/Savings.js');
    const transactions = await SavingsTransaction.findAll({
      where: { organizationId: orgId },
      include: [{ model: Member, as: 'member', attributes: ['id', 'firstName', 'lastName', 'memberNumber'] }],
      order: [['createdAt', 'DESC']],
      limit: safeLimit,
    });
    return transactions.map((tx) => ({
      id: tx.id,
      reference: tx.reference,
      type: tx.type,
      amount: tx.amount,
      status: tx.status,
      date: tx.createdAt,
      member: tx.member ? {
        id: tx.member.id,
        name: `${tx.member.firstName} ${tx.member.lastName}`,
        memberNumber: tx.member.memberNumber,
      } : null,
    }));
  }

  async _findSnakeMember(orgId, userId, email = null) {
    let rows = [];
    if (userId) {
      rows = await safeRows(
        `SELECT * FROM members WHERE organization_id = ? AND user_id = ? LIMIT 1`,
        [orgId, userId]
      );
    }
    if (rows.length === 0 && email) {
      rows = await safeRows(
        `SELECT m.* FROM members m
         INNER JOIN users u ON u.id = m.user_id
         WHERE m.organization_id = ? AND LOWER(u.email) = LOWER(?)
         LIMIT 1`,
        [orgId, email]
      );
    }
    return rows[0] || null;
  }

  async getMemberStats(organizationId, userId, email = null) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);

    if (schema.isSnakeCase) {
      const member = await this._findSnakeMember(orgId, userId, email);
      if (!member) {
        return {
          savingsBalance: 0,
          shareCapitalBalance: 0,
          activeLoans: 0,
          totalLoanBalance: 0,
          memberSince: null,
        };
      }

      const savingsBalance = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(balance), 0) AS val FROM savings_accounts WHERE member_id = ? AND UPPER(status) = 'ACTIVE'`,
          [member.id]
        )
      );
      const shareCapitalBalance = schema.hasShareAccounts
        ? Number(
            await safeScalar(
              `SELECT COALESCE(SUM(total_amount), 0) AS val FROM share_accounts WHERE member_id = ? AND UPPER(status) = 'ACTIVE'`,
              [member.id]
            )
          )
        : 0;
      const activeLoans = Number(
        await safeScalar(
          `SELECT COUNT(*) AS val FROM loans WHERE member_id = ? AND UPPER(status) IN ('DISBURSED','ACTIVE')`,
          [member.id]
        )
      );
      const totalLoanBalance = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(balance_amount), 0) AS val FROM loans WHERE member_id = ? AND UPPER(status) IN ('DISBURSED','ACTIVE')`,
          [member.id]
        )
      );

      return {
        savingsBalance,
        shareCapitalBalance,
        activeLoans,
        totalLoanBalance,
        memberSince: member.joined_date || member.created_at,
        memberNumber: member.member_number,
        memberName: `${member.first_name} ${member.last_name}`.trim(),
        nationalId: member.id_number || null,
        kraPin: member.tax_number || null,
      };
    }

    const member = await Member.findOne({
      where: { organizationId: orgId },
      include: [{ model: User, as: 'userAccount', where: { id: userId } }],
    });
    if (!member) {
      return {
        savingsBalance: 0,
        shareCapitalBalance: 0,
        activeLoans: 0,
        totalLoanBalance: 0,
        memberSince: null,
      };
    }
    const ordinarySavings = await SavingsAccount.findOne({
      where: { organizationId: orgId, memberId: member.id, accountType: 'ordinary', status: 'active' },
    });
    const shareCapital = await SavingsAccount.findOne({
      where: { organizationId: orgId, memberId: member.id, accountType: 'share_capital', status: 'active' },
    });
    const activeLoans = await Loan.count({
      where: { organizationId: orgId, memberId: member.id, status: 'disbursed' },
    });
    const totalLoanBalance = Number(
      await safeScalar(
        `SELECT SUM(principalBalance) as val FROM loans WHERE organizationId = ? AND memberId = ? AND status = 'disbursed'`,
        [orgId, member.id]
      )
    );
    return {
      savingsBalance: parseFloat(ordinarySavings?.balance || 0),
      shareCapitalBalance: parseFloat(shareCapital?.balance || 0),
      activeLoans,
      totalLoanBalance,
      memberSince: member.createdAt,
      memberNumber: member.memberNumber,
      memberName: `${member.firstName} ${member.lastName}`,
    };
  }

  async getMemberTransactions(organizationId, userId, limit = 10, email = null) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const safeLimit = Math.max(1, Math.min(50, parseInt(limit) || 10));

    if (schema.isSnakeCase) {
      const member = await this._findSnakeMember(orgId, userId, email);
      if (!member) return [];

      const depositRows = await safeRows(
        `SELECT d.id, d.transaction_reference AS reference, 'deposit' AS type, d.amount, d.status,
                d.payment_method AS channel, d.created_at AS date, d.narrative AS description
         FROM deposits d
         INNER JOIN savings_accounts sa ON sa.id = d.savings_account_id
         WHERE sa.member_id = ?
         ORDER BY d.created_at DESC
         LIMIT ?`,
        [member.id, safeLimit]
      );
      const withdrawalRows = await safeRows(
        `SELECT w.id, w.transaction_reference AS reference, 'withdrawal' AS type, w.amount, w.status,
                w.payment_method AS channel, w.created_at AS date, w.narrative AS description
         FROM withdrawals w
         INNER JOIN savings_accounts sa ON sa.id = w.savings_account_id
         WHERE sa.member_id = ?
         ORDER BY w.created_at DESC
         LIMIT ?`,
        [member.id, safeLimit]
      );

      return [...depositRows, ...withdrawalRows]
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, safeLimit)
        .map((tx) => ({
          id: tx.id,
          reference: tx.reference,
          type: tx.type,
          amount: parseFloat(tx.amount || 0),
          status: (tx.status || '').toLowerCase(),
          channel: tx.channel || 'cash',
          date: tx.date,
          description: tx.description,
        }));
    }

    const { SavingsTransaction } = await import('../models/Savings.js');
    const member = await Member.findOne({
      where: { organizationId: orgId },
      include: [{ model: User, as: 'userAccount', where: { id: userId } }],
    });
    if (!member) return [];
    const transactions = await SavingsTransaction.findAll({
      where: { organizationId: orgId, memberId: member.id },
      order: [['createdAt', 'DESC']],
      limit: safeLimit,
    });
    return transactions.map((tx) => ({
      id: tx.id,
      reference: tx.reference,
      type: tx.type,
      amount: tx.amount,
      status: tx.status,
      channel: tx.paymentMethod || 'cash',
      date: tx.createdAt,
      description: tx.description,
      balanceAfter: tx.balanceAfter,
    }));
  }

  async getMemberLoans(organizationId, userId, email = null) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);

    if (schema.isSnakeCase) {
      const member = await this._findSnakeMember(orgId, userId, email);
      if (!member) return [];

      const rows = await safeRows(
        `SELECT l.id, l.loan_number AS loanNumber, COALESCE(lp.name, 'Loan') AS type,
                l.principal_amount AS principal, l.balance_amount AS balance,
                l.interest_rate AS interestRate, l.duration_months AS termMonths,
                l.created_at AS applicationDate, l.status
         FROM loans l
         LEFT JOIN loan_products lp ON lp.id = l.product_id
         WHERE l.member_id = ?
         ORDER BY l.created_at DESC`,
        [member.id]
      );
      return rows.map((l) => ({
        ...l,
        principal: parseFloat(l.principal || 0),
        balance: parseFloat(l.balance || 0),
        status: (l.status || '').toLowerCase(),
      }));
    }

    const member = await Member.findOne({
      where: { organizationId: orgId },
      include: [{ model: User, as: 'userAccount', where: { id: userId } }],
    });
    if (!member) return [];
    const loans = await Loan.findAll({
      where: { organizationId: orgId, memberId: member.id },
      order: [['createdAt', 'DESC']],
    });
    return loans.map((l) => ({
      id: l.loanNumber || l.id,
      loanNumber: l.loanNumber,
      type: l.type,
      principal: parseFloat(l.principalAmount || 0),
      balance: parseFloat(l.principalBalance || 0),
      interestRate: parseFloat(l.interestRate || 0),
      termMonths: l.termMonths,
      applicationDate: l.applicationDate || l.createdAt,
      status: l.status,
    }));
  }

  async getMemberRepayments(organizationId, userId, email = null) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);

    if (schema.isSnakeCase) {
      const member = await this._findSnakeMember(orgId, userId, email);
      if (!member) return { repayments: [], debts: [], totalRepaid: 0, totalOutstanding: 0 };

      const loanRows = await safeRows(
        `SELECT id, loan_number AS loanNumber, principal_amount AS principal,
                balance_amount AS balance, status
         FROM loans
         WHERE member_id = ?
         ORDER BY created_at DESC`,
        [member.id]
      );
      const repaymentRows = await safeRows(
        `SELECT lr.id, lr.receipt_number AS reference, l.loan_number AS loanNumber,
                lr.amount_paid AS amountPaid, lr.principal_paid AS principalPaid,
                lr.interest_paid AS interestPaid, lr.penalty_paid AS penaltyPaid,
                lr.payment_method AS paymentMethod, lr.payment_date AS paymentDate
         FROM loan_repayments lr
         INNER JOIN loans l ON l.id = lr.loan_id
         WHERE l.member_id = ? AND lr.amount_paid > 0
         ORDER BY lr.payment_date DESC`,
        [member.id]
      );

      const repayments = repaymentRows.map((row) => ({
        ...row,
        amountPaid: Number(row.amountPaid || 0),
        principalPaid: Number(row.principalPaid || 0),
        interestPaid: Number(row.interestPaid || 0),
        penaltyPaid: Number(row.penaltyPaid || 0),
        paymentMethod: String(row.paymentMethod || 'cash').toLowerCase(),
        status: 'paid',
      }));
      const debts = loanRows
        .filter((loan) => ['ACTIVE', 'DISBURSED', 'DEFAULTED', 'RESTRUCTURED'].includes(String(loan.status || '').toUpperCase()))
        .map((loan) => ({
          id: loan.id,
          loanNumber: loan.loanNumber,
          principal: Number(loan.principal || 0),
          outstanding: Number(loan.balance || 0),
          status: String(loan.status || '').toLowerCase(),
        }))
        .filter((loan) => loan.outstanding > 0);

      return {
        repayments,
        debts,
        totalRepaid: repayments.reduce((total, repayment) => total + repayment.amountPaid, 0),
        totalOutstanding: debts.reduce((total, loan) => total + loan.outstanding, 0),
      };
    }

    const member = await Member.findOne({
      where: { organizationId: orgId },
      include: [{ model: User, as: 'userAccount', where: { id: userId } }],
    });
    if (!member) return { repayments: [], debts: [], totalRepaid: 0, totalOutstanding: 0 };

    const loans = await Loan.findAll({
      where: { organizationId: orgId, memberId: member.id },
      attributes: ['id', 'loanNumber', 'principalAmount', 'principalBalance', 'interestBalance', 'penaltiesBalance', 'status'],
    });
    const loanIds = loans.map((loan) => loan.id);
    const repayments = loanIds.length === 0
      ? []
      : await LoanRepayment.findAll({
          where: {
            organizationId: orgId,
            loanId: { [Op.in]: loanIds },
            amountPaid: { [Op.gt]: 0 },
          },
          order: [['paymentDate', 'DESC']],
        });
    const loanById = new Map(loans.map((loan) => [loan.id, loan]));
    const repaymentRows = repayments.map((repayment) => ({
      id: repayment.id,
      reference: repayment.reference,
      loanNumber: loanById.get(repayment.loanId)?.loanNumber,
      amountPaid: Number(repayment.amountPaid || 0),
      principalPaid: Number(repayment.principalPaid || 0),
      interestPaid: Number(repayment.interestPaid || 0),
      penaltyPaid: Number(repayment.penaltyPaid || 0),
      paymentMethod: repayment.paymentMethod || 'cash',
      paymentDate: repayment.paymentDate || repayment.dueDate,
      status: repayment.status,
    }));
    const debtRows = loans
      .filter((loan) => ['disbursed', 'defaulted', 'restructured'].includes(String(loan.status || '').toLowerCase()))
      .map((loan) => ({
        id: loan.id,
        loanNumber: loan.loanNumber,
        principal: Number(loan.principalAmount || 0),
        outstanding: Number(loan.principalBalance || 0)
          + Number(loan.interestBalance || 0)
          + Number(loan.penaltiesBalance || 0),
        status: loan.status,
      }))
      .filter((loan) => loan.outstanding > 0);

    return {
      repayments: repaymentRows,
      debts: debtRows,
      totalRepaid: repaymentRows.reduce((total, repayment) => total + repayment.amountPaid, 0),
      totalOutstanding: debtRows.reduce((total, loan) => total + loan.outstanding, 0),
    };
  }

  async getSavingsGrowth(organizationId, months = 6, memberScope = null) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const results = [];
    const now = new Date();
    const countMonths = Math.max(1, Math.min(12, parseInt(months) || 6));

    let scopedMemberId = null;
    if (memberScope) {
      if (schema.isSnakeCase) {
        const member = await this._findSnakeMember(orgId, memberScope.userId, memberScope.email);
        scopedMemberId = member?.id || null;
      } else if (memberScope.userId) {
        const member = await Member.findOne({
          where: { organizationId: orgId },
          include: [{ model: User, as: 'userAccount', where: { id: memberScope.userId } }],
        });
        scopedMemberId = member?.id || null;
      }

      if (!scopedMemberId) {
        for (let i = countMonths - 1; i >= 0; i--) {
          const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
          results.push({
            month: date.toLocaleDateString('en-US', { month: 'short' }),
            savings: 0,
            shareCapital: 0,
          });
        }
        return results;
      }
    }

    for (let i = countMonths - 1; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const nextDate = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
      const monthName = date.toLocaleDateString('en-US', { month: 'short' });

      if (schema.isSnakeCase) {
        const savingsTotal = scopedMemberId
          ? Number(
              await safeScalar(
                `SELECT COALESCE(SUM(sa.balance), 0) AS val
                 FROM savings_accounts sa
                 WHERE sa.member_id = ? AND UPPER(sa.status) = 'ACTIVE' AND sa.created_at < ?`,
                [scopedMemberId, nextDate]
              )
            )
          : Number(
              await safeScalar(
                `SELECT COALESCE(SUM(sa.balance), 0) AS val
                 FROM savings_accounts sa
                 INNER JOIN members m ON m.id = sa.member_id
                 WHERE m.organization_id = ? AND UPPER(sa.status) = 'ACTIVE' AND sa.created_at < ?`,
                [orgId, nextDate]
              )
            );
        const shareTotal = schema.hasShareAccounts
          ? scopedMemberId
            ? Number(
                await safeScalar(
                  `SELECT COALESCE(SUM(sh.total_amount), 0) AS val
                   FROM share_accounts sh
                   WHERE sh.member_id = ? AND UPPER(sh.status) = 'ACTIVE' AND sh.created_at < ?`,
                  [scopedMemberId, nextDate]
                )
              )
            : Number(
                await safeScalar(
                  `SELECT COALESCE(SUM(sh.total_amount), 0) AS val
                   FROM share_accounts sh
                   INNER JOIN members m ON m.id = sh.member_id
                   WHERE m.organization_id = ? AND UPPER(sh.status) = 'ACTIVE' AND sh.created_at < ?`,
                  [orgId, nextDate]
                )
              )
          : 0;

        results.push({
          month: monthName,
          savings: parseFloat((savingsTotal / 1000000).toFixed(4)),
          shareCapital: parseFloat((shareTotal / 1000000).toFixed(4)),
        });
      } else {
        const ordTotal = scopedMemberId
          ? Number(
              await safeScalar(
                `SELECT SUM(balance) AS val FROM savings_accounts WHERE organizationId = ? AND memberId = ? AND accountType = 'ordinary' AND status = 'active' AND createdAt < ?`,
                [orgId, scopedMemberId, nextDate]
              )
            )
          : Number(
              await safeScalar(
                `SELECT SUM(balance) AS val FROM savings_accounts WHERE organizationId = ? AND accountType = 'ordinary' AND status = 'active' AND createdAt < ?`,
                [orgId, nextDate]
              )
            );
        const shareTotal = scopedMemberId
          ? Number(
              await safeScalar(
                `SELECT SUM(balance) AS val FROM savings_accounts WHERE organizationId = ? AND memberId = ? AND accountType = 'share_capital' AND status = 'active' AND createdAt < ?`,
                [orgId, scopedMemberId, nextDate]
              )
            )
          : Number(
              await safeScalar(
                `SELECT SUM(balance) AS val FROM savings_accounts WHERE organizationId = ? AND accountType = 'share_capital' AND status = 'active' AND createdAt < ?`,
                [orgId, nextDate]
              )
            );
        results.push({
          month: monthName,
          savings: parseFloat((ordTotal / 1000000).toFixed(4)),
          shareCapital: parseFloat((shareTotal / 1000000).toFixed(4)),
        });
      }
    }
    return results;
  }

  async getMemberGrowth(organizationId, months = 6) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const results = [];
    const now = new Date();
    const countMonths = Math.max(1, Math.min(12, parseInt(months) || 6));

    for (let i = countMonths - 1; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const nextDate = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
      const monthName = date.toLocaleDateString('en-US', { month: 'short' });

      const count = schema.isSnakeCase
        ? Number(
            await safeScalar(
              `SELECT COUNT(*) AS val FROM members WHERE organization_id = ? AND created_at < ?`,
              [orgId, nextDate]
            )
          )
        : await Member.count({ where: { organizationId: orgId, createdAt: { [Op.lt]: nextDate } } });

      results.push({ month: monthName, members: count });
    }
    return results;
  }

  async getTellerStats(organizationId) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfDay);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);

    if (schema.isSnakeCase) {
      const dep = await safeRows(
        `SELECT COALESCE(SUM(d.amount), 0) AS total, COUNT(*) AS cnt
         FROM deposits d
         INNER JOIN savings_accounts sa ON sa.id = d.savings_account_id
         INNER JOIN members m ON m.id = sa.member_id
         WHERE m.organization_id = ? AND UPPER(d.status) = 'COMPLETED' AND d.created_at >= ?`,
        [orgId, startOfDay]
      );
      const wdr = await safeRows(
        `SELECT COALESCE(SUM(w.amount), 0) AS total, COUNT(*) AS cnt
         FROM withdrawals w
         INNER JOIN savings_accounts sa ON sa.id = w.savings_account_id
         INNER JOIN members m ON m.id = sa.member_id
         WHERE m.organization_id = ? AND UPPER(w.status) = 'COMPLETED' AND w.created_at >= ?`,
        [orgId, startOfDay]
      );
      const pendingTx = Number(
        await safeScalar(
          `SELECT COUNT(*) AS val FROM transactions WHERE organization_id = ? AND UPPER(status) = 'PENDING' AND created_at >= ?`,
          [orgId, startOfDay]
        )
      );
      const activeMembersServed = Number(
        await safeScalar(
          `SELECT COUNT(DISTINCT sa.member_id) AS val
           FROM deposits d
           INNER JOIN savings_accounts sa ON sa.id = d.savings_account_id
           INNER JOIN members m ON m.id = sa.member_id
           WHERE m.organization_id = ? AND d.created_at >= ?`,
          [orgId, startOfDay]
        )
      );
      const mpesaRows = await safeRows(
        `SELECT COALESCE(SUM(d.amount), 0) AS total, COUNT(*) AS cnt
         FROM deposits d
         INNER JOIN savings_accounts sa ON sa.id = d.savings_account_id
         INNER JOIN members m ON m.id = sa.member_id
         WHERE m.organization_id = ? AND LOWER(d.payment_method) = 'mpesa' AND UPPER(d.status) = 'COMPLETED' AND d.created_at >= ?`,
        [orgId, startOfDay]
      );

      const yDep = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(d.amount), 0) AS val
           FROM deposits d
           INNER JOIN savings_accounts sa ON sa.id = d.savings_account_id
           INNER JOIN members m ON m.id = sa.member_id
           WHERE m.organization_id = ? AND UPPER(d.status) = 'COMPLETED' AND d.created_at >= ? AND d.created_at < ?`,
          [orgId, startOfYesterday, startOfDay]
        )
      );
      const yWdr = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(w.amount), 0) AS val
           FROM withdrawals w
           INNER JOIN savings_accounts sa ON sa.id = w.savings_account_id
           INNER JOIN members m ON m.id = sa.member_id
           WHERE m.organization_id = ? AND UPPER(w.status) = 'COMPLETED' AND w.created_at >= ? AND w.created_at < ?`,
          [orgId, startOfYesterday, startOfDay]
        )
      );

      const totalDepositsToday = parseFloat(dep[0]?.total || 0);
      const depositCount = parseInt(dep[0]?.cnt || 0);
      const totalWithdrawalsToday = parseFloat(wdr[0]?.total || 0);
      const withdrawalCount = parseInt(wdr[0]?.cnt || 0);
      const cashInHand = totalDepositsToday - totalWithdrawalsToday;
      const openingBalance = yDep - yWdr;

      return {
        totalDepositsToday,
        depositCount,
        totalWithdrawalsToday,
        withdrawalCount,
        totalTransactionsToday: depositCount + withdrawalCount,
        cashInHand,
        pendingTransactions: pendingTx,
        activeMembersServed,
        mpesaCollections: parseFloat(mpesaRows[0]?.total || 0),
        mpesaCount: parseInt(mpesaRows[0]?.cnt || 0),
        openingBalance,
        endOfDayBalance: openingBalance + cashInHand,
      };
    }

    const dep = await safeRows(
      `SELECT SUM(amount) as total, COUNT(*) as count FROM savings_transactions WHERE organizationId = ? AND type = 'deposit' AND status = 'completed' AND createdAt >= ?`,
      [orgId, startOfDay]
    );
    const wdr = await safeRows(
      `SELECT SUM(amount) as total, COUNT(*) as count FROM savings_transactions WHERE organizationId = ? AND type = 'withdrawal' AND status = 'completed' AND createdAt >= ?`,
      [orgId, startOfDay]
    );
    const pendingTransactions = Number(
      await safeScalar(
        `SELECT COUNT(*) as val FROM savings_transactions WHERE organizationId = ? AND status = 'pending' AND createdAt >= ?`,
        [orgId, startOfDay]
      )
    );
    const activeMembersServed = Number(
      await safeScalar(
        `SELECT COUNT(DISTINCT memberId) as val FROM savings_transactions WHERE organizationId = ? AND createdAt >= ?`,
        [orgId, startOfDay]
      )
    );
    const mpesa = await safeRows(
      `SELECT SUM(amount) as total, COUNT(*) as count FROM savings_transactions WHERE organizationId = ? AND type = 'deposit' AND paymentMethod = 'mpesa' AND status = 'completed' AND createdAt >= ?`,
      [orgId, startOfDay]
    );
    const yDep = Number(
      await safeScalar(
        `SELECT SUM(amount) as val FROM savings_transactions WHERE organizationId = ? AND type = 'deposit' AND status = 'completed' AND createdAt >= ? AND createdAt < ?`,
        [orgId, startOfYesterday, startOfDay]
      )
    );
    const yWdr = Number(
      await safeScalar(
        `SELECT SUM(amount) as val FROM savings_transactions WHERE organizationId = ? AND type = 'withdrawal' AND status = 'completed' AND createdAt >= ? AND createdAt < ?`,
        [orgId, startOfYesterday, startOfDay]
      )
    );

    const totalDepositsToday = parseFloat(dep[0]?.total || 0);
    const depositCount = parseInt(dep[0]?.count || 0);
    const totalWithdrawalsToday = parseFloat(wdr[0]?.total || 0);
    const withdrawalCount = parseInt(wdr[0]?.count || 0);
    const cashInHand = totalDepositsToday - totalWithdrawalsToday;
    const openingBalance = yDep - yWdr;

    return {
      totalDepositsToday,
      depositCount,
      totalWithdrawalsToday,
      withdrawalCount,
      totalTransactionsToday: depositCount + withdrawalCount,
      cashInHand,
      pendingTransactions,
      activeMembersServed,
      mpesaCollections: parseFloat(mpesa[0]?.total || 0),
      mpesaCount: parseInt(mpesa[0]?.count || 0),
      openingBalance,
      endOfDayBalance: openingBalance + cashInHand,
    };
  }

  async getTellerRecentTransactions(organizationId, limit = 10) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const safeLimit = Math.max(1, Math.min(50, parseInt(limit) || 10));

    if (schema.isSnakeCase) {
      const depositRows = await safeRows(
        `SELECT d.id, d.transaction_reference AS reference, 'deposit' AS type, d.amount, d.status,
                d.payment_method AS paymentMethod, d.created_at AS date,
                m.id AS memberId, m.first_name, m.last_name, m.member_number
         FROM deposits d
         INNER JOIN savings_accounts sa ON sa.id = d.savings_account_id
         INNER JOIN members m ON m.id = sa.member_id
         WHERE m.organization_id = ? AND d.created_at >= ?
         ORDER BY d.created_at DESC
         LIMIT ?`,
        [orgId, startOfDay, safeLimit]
      );
      return depositRows.map((tx) => ({
        id: tx.id,
        reference: tx.reference,
        type: tx.type,
        amount: parseFloat(tx.amount || 0),
        status: (tx.status || '').toLowerCase(),
        paymentMethod: tx.paymentMethod || 'cash',
        date: tx.date,
        member: {
          id: tx.memberId,
          name: `${tx.first_name} ${tx.last_name}`.trim(),
          memberNumber: tx.member_number,
        },
      }));
    }

    const { SavingsTransaction } = await import('../models/Savings.js');
    const transactions = await SavingsTransaction.findAll({
      where: { organizationId: orgId, createdAt: { [Op.gte]: startOfDay } },
      include: [{ model: Member, as: 'member', attributes: ['id', 'firstName', 'lastName', 'memberNumber'] }],
      order: [['createdAt', 'DESC']],
      limit: safeLimit,
    });
    return transactions.map((tx) => ({
      id: tx.id,
      reference: tx.reference,
      type: tx.type,
      amount: tx.amount,
      status: tx.status,
      paymentMethod: tx.paymentMethod,
      date: tx.createdAt,
      member: tx.member ? {
        id: tx.member.id,
        name: `${tx.member.firstName} ${tx.member.lastName}`,
        memberNumber: tx.member.memberNumber,
      } : null,
    }));
  }

  async getLoanOfficerStats(organizationId) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const adminStats = await this.getAdminStats(orgId);
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    let pendingLoans = [];
    let overdueLoans = [];
    let monthlyDisbursed = 0;
    const portfolioTrend = [];

    if (schema.isSnakeCase) {
      pendingLoans = await safeRows(
        `SELECT la.id, la.application_number AS applicationNumber,
                CONCAT(m.first_name, ' ', m.last_name) AS memberName,
                COALESCE(lp.name, 'Loan') AS productName,
                la.applied_amount AS amount, la.duration_months AS durationMonths,
                la.status AS guarantorsStatus, la.applied_at AS appliedDate
         FROM loan_applications la
         INNER JOIN members m ON m.id = la.member_id
         LEFT JOIN loan_products lp ON lp.id = la.product_id
         WHERE m.organization_id = ? AND UPPER(la.status) IN ('PENDING','UNDER_REVIEW','SUBMITTED','VERIFIED')
         ORDER BY la.applied_at DESC
         LIMIT 6`,
        [orgId]
      );

      overdueLoans = await safeRows(
        `SELECT l.id, l.loan_number AS loanNumber,
                CONCAT(m.first_name, ' ', m.last_name) AS memberName,
                l.balance_amount AS amountOverdue,
                GREATEST(0, DATEDIFF(NOW(), l.maturity_date)) AS daysOverdue,
                l.status
         FROM loans l
         INNER JOIN members m ON m.id = l.member_id
         WHERE m.organization_id = ? AND UPPER(l.status) IN ('DISBURSED','ACTIVE','DEFAULTED','RESTRUCTURED')
         AND l.maturity_date IS NOT NULL AND l.maturity_date < NOW()
         ORDER BY l.maturity_date ASC
         LIMIT 6`,
        [orgId]
      );

      monthlyDisbursed = Number(
        await safeScalar(
          `SELECT COALESCE(SUM(l.principal_amount), 0) AS val
           FROM loans l
           INNER JOIN members m ON m.id = l.member_id
           WHERE m.organization_id = ? AND l.disbursed_at >= ?`,
          [orgId, startOfMonth]
        )
      );

      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const nextD = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        const month = d.toLocaleDateString('en-US', { month: 'short' });
        const dis = Number(
          await safeScalar(
            `SELECT COALESCE(SUM(l.principal_amount), 0) AS val
             FROM loans l INNER JOIN members m ON m.id = l.member_id
             WHERE m.organization_id = ? AND l.disbursed_at >= ? AND l.disbursed_at < ?`,
            [orgId, d, nextD]
          )
        );
        const rep = Number(
          await safeScalar(
            `SELECT COALESCE(SUM(lr.amount_paid), 0) AS val
             FROM loan_repayments lr
             INNER JOIN loans l ON l.id = lr.loan_id
             INNER JOIN members m ON m.id = l.member_id
             WHERE m.organization_id = ? AND lr.payment_date >= ? AND lr.payment_date < ?`,
            [orgId, d, nextD]
          )
        );
        portfolioTrend.push({
          month,
          Disbursed: parseFloat((dis / 1000000).toFixed(4)),
          Repaid: parseFloat((rep / 1000000).toFixed(4)),
        });
      }
    }

    return {
      stats: {
        activePortfolio: adminStats.outstandingLoans,
        pendingApplications: adminStats.pendingLoans,
        outstandingLoans: adminStats.outstandingLoans,
        portfolioAtRisk: adminStats.par30Ratio,
        overdueLoansCount: overdueLoans.length,
        monthlyDisbursed,
      },
      pendingLoans: pendingLoans.map((p) => ({ ...p, amount: parseFloat(p.amount || 0) })),
      overdueLoans: overdueLoans.map((o) => ({ ...o, amountOverdue: parseFloat(o.amountOverdue || 0) })),
      portfolioTrend,
    };
  }

  async getBranchManagerStats(organizationId, branchId = null) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const adminStats = await this.getAdminStats(orgId);

    let branchName = 'No Active Branch Configured';
    let branchLocation = '';
    let staffPerformance = [];
    let branchKPIs = {
      activeMembers: adminStats.activeMembers,
      totalMembers: adminStats.totalMembers,
      totalSavings: adminStats.totalSavings,
      activeLoans: adminStats.activeLoans,
      recoveryRate: adminStats.loanRecoveryRate,
    };

    if (schema.isSnakeCase) {
      const branches = branchId
        ? await safeRows(
            `SELECT id, name, code, location, manager_name FROM branches WHERE organization_id = ? AND id = ? LIMIT 1`,
            [orgId, branchId]
          )
        : [];
      const fallbackBranches = branches.length
        ? branches
        : await safeRows(
            `SELECT id, name, code, location, manager_name FROM branches WHERE organization_id = ? ORDER BY created_at ASC LIMIT 1`,
            [orgId]
          );

      if (fallbackBranches[0]) {
        branchName = fallbackBranches[0].name;
        branchLocation = fallbackBranches[0].location || '';
      }

      if (branchId) {
        const [bTotalMembers, bActiveMembers, bSavings, bActiveLoans, bRecovered] = await Promise.all([
          safeScalar(`SELECT COUNT(*) AS val FROM members WHERE organization_id = ? AND branch_id = ? AND UPPER(status) IN ('ACTIVE','PENDING')`, [orgId, branchId]),
          safeScalar(`SELECT COUNT(*) AS val FROM members WHERE organization_id = ? AND branch_id = ? AND UPPER(status) = 'ACTIVE'`, [orgId, branchId]),
          safeScalar(
            `SELECT COALESCE(SUM(sa.balance), 0) AS val FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ? AND m.branch_id = ? AND UPPER(sa.status) = 'ACTIVE'`,
            [orgId, branchId]
          ),
          safeScalar(
            `SELECT COUNT(*) AS val FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND m.branch_id = ? AND UPPER(l.status) IN ('DISBURSED','ACTIVE','RESTRUCTURED')`,
            [orgId, branchId]
          ),
          safeScalar(
            `SELECT COALESCE(SUM(lr.amount_paid), 0) AS val FROM loan_repayments lr JOIN loans l ON l.id = lr.loan_id JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND m.branch_id = ?`,
            [orgId, branchId]
          ),
        ]);
        const bOutstanding = Number(
          await safeScalar(
            `SELECT COALESCE(SUM(l.balance_amount), 0) AS val FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND m.branch_id = ? AND UPPER(l.status) IN ('DISBURSED','ACTIVE','RESTRUCTURED','PAID')`,
            [orgId, branchId]
          )
        );
        const recNum = Number(bRecovered || 0);
        branchKPIs = {
          totalMembers: Number(bTotalMembers || 0),
          activeMembers: Number(bActiveMembers || 0),
          totalSavings: parseFloat(bSavings || 0),
          activeLoans: Number(bActiveLoans || 0),
          recoveryRate: recNum + bOutstanding > 0 ? parseFloat(((recNum / (recNum + bOutstanding)) * 100).toFixed(1)) : adminStats.loanRecoveryRate,
        };
      }

      const staffParams = branchId ? [orgId, branchId] : [orgId];
      const staffFilter = branchId ? 'AND (branch_id = ? OR branch_id IS NULL)' : '';
      const users = await safeRows(
        `SELECT id, first_name, last_name, email, role, user_type, status
         FROM users
         WHERE organization_id = ? ${staffFilter} AND UPPER(user_type) IN ('STAFF','ADMIN')
         ORDER BY created_at ASC
         LIMIT 10`,
        staffParams
      );
      staffPerformance = users.map((u) => ({
        name: `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email,
        role: u.role || u.user_type,
        status: u.status,
        email: u.email,
      }));
    } else {
      const branch = branchId
        ? await Branch.findOne({ where: { id: branchId, organizationId: orgId } })
        : await Branch.findOne({ where: { organizationId: orgId } });
      if (branch) {
        branchName = branch.name;
        branchLocation = branch.county || branch.town || '';
      }
      const userWhere = branchId ? { organizationId: orgId, branchId } : { organizationId: orgId };
      const users = await User.findAll({ where: userWhere, limit: 10 });
      staffPerformance = users.map((u) => ({
        name: `${u.firstName} ${u.lastName}`.trim(),
        role: u.role,
        status: u.status,
        email: u.email,
      }));
    }

    return {
      branchKPIs: {
        branchName,
        branchLocation,
        ...branchKPIs,
      },
      staffPerformance,
    };
  }

  async getAccountantStats(organizationId) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const adminStats = await this.getAdminStats(orgId);
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    let operatingExpenses = 0;
    const cashFlowTrend = [];
    let recentJournals = [];

    if (schema.isSnakeCase) {
      operatingExpenses = schema.hasExpensesTable
        ? Number(
            await safeScalar(
              `SELECT COALESCE(SUM(e.amount), 0) AS val
               FROM expenses e
               INNER JOIN branches b ON b.id = e.branch_id
               WHERE b.organization_id = ? AND e.expense_date >= ?`,
              [orgId, startOfMonth]
            )
          )
        : 0;

      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const nextD = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        const month = d.toLocaleDateString('en-US', { month: 'short' });

        const inc = schema.hasIncomeTable
          ? Number(
              await safeScalar(
                `SELECT COALESCE(SUM(i.amount), 0) AS val
                 FROM income i INNER JOIN branches b ON b.id = i.branch_id
                 WHERE b.organization_id = ? AND i.income_date >= ? AND i.income_date < ?`,
                [orgId, d, nextD]
              )
            )
          : 0;
        const intInc = Number(
          await safeScalar(
            `SELECT COALESCE(SUM(lr.interest_paid), 0) AS val
             FROM loan_repayments lr INNER JOIN loans l ON l.id = lr.loan_id INNER JOIN members m ON m.id = l.member_id
             WHERE m.organization_id = ? AND lr.payment_date >= ? AND lr.payment_date < ?`,
            [orgId, d, nextD]
          )
        );
        const exp = schema.hasExpensesTable
          ? Number(
              await safeScalar(
                `SELECT COALESCE(SUM(e.amount), 0) AS val
                 FROM expenses e INNER JOIN branches b ON b.id = e.branch_id
                 WHERE b.organization_id = ? AND e.expense_date >= ? AND e.expense_date < ?`,
                [orgId, d, nextD]
              )
            )
          : 0;

        const totalInc = inc + intInc;
        cashFlowTrend.push({
          month,
          Income: totalInc,
          Expenses: exp,
          Profit: totalInc - exp,
        });
      }

      if (schema.hasJournalEntries) {
        recentJournals = await safeRows(
          `SELECT id, entry_number AS reference, entry_date AS date, narration AS description
           FROM journal_entries
           WHERE organization_id = ?
           ORDER BY entry_date DESC, created_at DESC
           LIMIT 6`,
          [orgId]
        );
      }
    }

    const totalCashPosition = adminStats.totalSavings + adminStats.totalShareCapital - adminStats.outstandingLoans;

    return {
      cashMetrics: {
        totalCashPosition: Math.max(0, totalCashPosition),
        monthlyNetProfit: adminStats.monthlyIncome - operatingExpenses,
        monthlyIncome: adminStats.monthlyIncome,
        operatingExpenses,
        liquidityRatio: adminStats.liquidityRatio,
      },
      cashFlowTrend,
      recentJournals,
    };
  }

  async getAuditorStats(organizationId) {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId(organizationId);
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    let totalJournalsMTD = 0;
    let reversalsCount = 0;
    let auditLogs = [];
    let reversals = [];

    if (schema.isSnakeCase) {
      totalJournalsMTD = schema.hasJournalEntries
        ? Number(
            await safeScalar(
              `SELECT COUNT(*) AS val FROM journal_entries WHERE organization_id = ? AND entry_date >= ?`,
              [orgId, startOfMonth]
            )
          )
        : 0;

      reversalsCount = Number(
        await safeScalar(
          `SELECT COUNT(*) AS val FROM transactions WHERE organization_id = ? AND UPPER(status) = 'REVERSED'`,
          [orgId]
        )
      );

      if (schema.hasAuditLogs) {
        auditLogs = await safeRows(
          `SELECT al.id, al.action, al.entity_name AS entityName, u.email AS userEmail,
                  al.ip_address AS ipAddress, al.created_at AS createdAt
           FROM audit_logs al
           LEFT JOIN users u ON u.id = al.user_id
           ORDER BY al.created_at DESC
           LIMIT 10`
        );
      }

      reversals = await safeRows(
        `SELECT t.id, t.transaction_number AS reference, t.amount, t.narrative AS reason, t.created_at AS date
         FROM transactions t
         WHERE t.organization_id = ? AND UPPER(t.status) = 'REVERSED'
         ORDER BY t.created_at DESC
         LIMIT 5`,
        [orgId]
      );
    }

    let trialBalanceStatus = 'NO POSTINGS';
    if (schema.isSnakeCase && schema.hasJournalEntries) {
      const tbRows = await safeRows(
        `SELECT COUNT(*) AS lineCount,
                COALESCE(SUM(jel.debit), 0) AS totalDebit,
                COALESCE(SUM(jel.credit), 0) AS totalCredit
         FROM journal_entry_lines jel
         INNER JOIN journal_entries je ON je.id = jel.journal_entry_id
         WHERE je.organization_id = ?`,
        [orgId]
      );
      const count = Number(tbRows[0]?.lineCount || 0);
      if (count > 0) {
        const diff = Math.abs(parseFloat(tbRows[0]?.totalDebit || 0) - parseFloat(tbRows[0]?.totalCredit || 0));
        trialBalanceStatus = diff < 0.01 ? 'BALANCED' : 'IMBALANCED';
      }
    }

    return {
      auditStats: {
        trialBalanceStatus,
        totalJournalsMTD,
        reversalsCount,
        highRiskAuditEvents: auditLogs.length,
      },
      auditLogs,
      reversals,
    };
  }

  async getPublicSummary() {
    const schema = await getSchemaInfo();
    const orgId = await this.resolveOrganizationId();
    if (!orgId) {
      return {
        organizationName: 'Imara SACCO',
        stats: {
          totalMembers: 0,
          activeMembers: 0,
          totalBranches: 0,
          totalSavings: 0,
          totalShareCapital: 0,
          activeLoans: 0,
          pendingLoans: 0,
          outstandingLoans: 0,
          loanRecoveryRate: 0,
          par30Ratio: 0,
          liquidityRatio: 0,
          activeLoanProducts: 0,
        },
        monthlySeries: [],
        branches: [],
        recentActivity: [],
      };
    }

    const orgRows = await safeRows(`SELECT name FROM organizations WHERE id = ? LIMIT 1`, [orgId]);
    const organizationName = orgRows[0]?.name || 'Imara SACCO';
    const adminStats = await this.getAdminStats(orgId);
    const savingsSeries = await this.getSavingsGrowth(orgId, 6);
    const loanStats = await this.getLoanOfficerStats(orgId);

    const monthlySeries = savingsSeries.map((item, idx) => ({
      month: item.month,
      savings: parseFloat((item.savings || 0).toFixed(4)),
      loans: parseFloat((loanStats.portfolioTrend[idx]?.Disbursed || 0).toFixed(4)),
    }));

    let branches = [];
    if (schema.isSnakeCase) {
      const branchRows = await safeRows(
        `SELECT b.id, b.name,
                COUNT(DISTINCT m.id) AS membersCount,
                COALESCE(SUM(sa.balance), 0) AS totalSavings,
                (SELECT COUNT(*)
                 FROM loans l
                 INNER JOIN members ml ON ml.id = l.member_id
                 WHERE ml.organization_id = ?
                   AND ml.branch_id = b.id
                   AND UPPER(l.status) IN ('DISBURSED','ACTIVE','RESTRUCTURED')) AS activeLoansCount
         FROM branches b
         LEFT JOIN members m ON m.branch_id = b.id
         LEFT JOIN savings_accounts sa ON sa.member_id = m.id AND UPPER(sa.status) = 'ACTIVE'
         WHERE b.organization_id = ? AND UPPER(b.status) = 'ACTIVE'
         GROUP BY b.id, b.name
         ORDER BY b.created_at ASC
         LIMIT 5`,
        [orgId, orgId]
      );
      branches = branchRows.map((b) => ({
        name: b.name,
        members: Number(b.membersCount || 0),
        savings: parseFloat(b.totalSavings || 0),
        activeLoans: Number(b.activeLoansCount || 0),
        recoveryRate: adminStats.loanRecoveryRate,
      }));
    } else {
      const branchRows = await Branch.findAll({ where: { organizationId: orgId, status: 'active' }, limit: 5 });
      branches = await Promise.all(
        branchRows.map(async (b) => {
          const members = await Member.count({ where: { branchId: b.id, organizationId: orgId } });
          const sav = Number(
            await safeScalar(
              `SELECT SUM(balance) as val FROM savings_accounts WHERE branchId = ? AND organizationId = ? AND status = 'active'`,
              [b.id, orgId]
            )
          );
          const activeLoans = await Loan.count({
            where: {
              organizationId: orgId,
              branchId: b.id,
              status: { [Op.in]: ['disbursed', 'active', 'restructured'] },
            },
          });
          return { name: b.name, members, savings: sav, activeLoans, recoveryRate: adminStats.loanRecoveryRate };
        })
      );
    }

    const activeLoanProducts = Number(
      await safeScalar(
        schema.isSnakeCase
          ? `SELECT COUNT(*) AS val FROM loan_products WHERE organization_id = ? AND UPPER(status) = 'ACTIVE'`
          : `SELECT COUNT(*) AS val FROM loan_products WHERE organizationId = ? AND isActive = true`,
        [orgId]
      )
    );

    // Anonymized recent transactions (no member names or PII exposed publicly)
    const rawRecent = await this.getRecentTransactions(orgId, 3);
    const recentActivity = rawRecent.map((tx) => ({
      ref: tx.reference,
      type: tx.type,
      amount: parseFloat(tx.amount || 0),
      status: tx.status,
      date: tx.date,
    }));

    return {
      organizationName,
      stats: {
        totalMembers: adminStats.totalMembers,
        activeMembers: adminStats.activeMembers,
        totalBranches: adminStats.totalBranches,
        totalSavings: adminStats.totalSavings,
        totalShareCapital: adminStats.totalShareCapital,
        totalLoans: adminStats.totalLoans,
        activeLoans: adminStats.activeLoans,
        pendingLoans: adminStats.pendingLoans,
        outstandingLoans: adminStats.outstandingLoans,
        totalDeposits: adminStats.totalDeposits,
        totalWithdrawals: adminStats.totalWithdrawals,
        monthlyIncome: adminStats.monthlyIncome,
        loanRecoveryRate: adminStats.loanRecoveryRate,
        par30Ratio: adminStats.par30Ratio,
        liquidityRatio: adminStats.liquidityRatio,
        activeLoanProducts,
      },
      monthlySeries,
      branches,
      recentActivity,
    };
  }
}

export default new DashboardService();

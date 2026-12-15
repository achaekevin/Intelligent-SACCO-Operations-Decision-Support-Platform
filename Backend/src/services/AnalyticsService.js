import dashboardService, { getSchemaInfo } from './dashboardService.js';
import sequelize from '../config/database.js';

// Analytics Center Service (backed by live MySQL queries)
export class AnalyticsService {
  static async getAnalyticsOverview(organizationId = null) {
    const schema = await getSchemaInfo();
    const orgId = await dashboardService.resolveOrganizationId(organizationId);
    const [adminStats, publicSummary, loanStats, savingsGrowth] = await Promise.all([
      dashboardService.getAdminStats(orgId),
      dashboardService.getPublicSummary(),
      dashboardService.getLoanOfficerStats(orgId),
      dashboardService.getSavingsGrowth(orgId, 6),
    ]);

    let topLoanProducts = [];
    let mostActiveMembers = [];

    if (schema.isSnakeCase && orgId) {
      try {
        const [prodRows] = await sequelize.query(
          `SELECT lp.name,
                  COUNT(l.id) AS activeCount,
                  COALESCE(SUM(l.principal_amount), 0) AS totalDisbursedKES
           FROM loan_products lp
           LEFT JOIN loans l ON l.product_id = lp.id
           WHERE lp.organization_id = ?
           GROUP BY lp.id, lp.name
           ORDER BY totalDisbursedKES DESC
           LIMIT 5`,
          { replacements: [orgId] }
        );
        topLoanProducts = prodRows.map((p) => ({
          name: p.name,
          activeCount: Number(p.activeCount || 0),
          totalDisbursedKES: parseFloat(p.totalDisbursedKES || 0),
          defaultRate: `${adminStats.loanDefaultRate || 0}%`,
        }));
      } catch {
        topLoanProducts = [];
      }

      try {
        const [memberRows] = await sequelize.query(
          `SELECT CONCAT(m.first_name, ' ', m.last_name) AS name,
                  m.member_number AS memberNo,
                  COALESCE(SUM(sa.balance), 0) AS totalSavingsKES
           FROM members m
           LEFT JOIN savings_accounts sa ON sa.member_id = m.id
           WHERE m.organization_id = ?
           GROUP BY m.id, m.first_name, m.last_name, m.member_number
           ORDER BY totalSavingsKES DESC
           LIMIT 5`,
          { replacements: [orgId] }
        );
        mostActiveMembers = memberRows.map((m) => ({
          name: m.name,
          memberNo: m.memberNo,
          totalTransactionsCount: 0,
          totalSavingsKES: parseFloat(m.totalSavingsKES || 0),
          loyaltyTier: 'MEMBER',
        }));
      } catch {
        mostActiveMembers = [];
      }
    }

    const fastestGrowingBranches = (publicSummary.branches || []).map((b) => ({
      name: b.name,
      memberGrowthPct: `${b.members} members`,
      newLoansCount: b.activeLoans ?? adminStats.activeLoans ?? 0,
      netSavingsDepositKES: b.savings || 0,
    }));

    const monthlyTrends = (loanStats.portfolioTrend || []).map((t, idx) => ({
      month: t.month,
      loanDisbursements: Math.round((t.Disbursed || 0) * 1000000),
      savingsDeposits: Math.round((savingsGrowth[idx]?.savings || 0) * 1000000),
      repayments: Math.round((t.Repaid || 0) * 1000000),
    }));

    const totalAssets = (adminStats.totalSavings || 0) + (adminStats.totalShareCapital || 0);

    return {
      topLoanProducts,
      fastestGrowingBranches,
      mostActiveMembers,
      mostProfitableCategories: [],
      membersAtRiskCount: loanStats.stats?.overdueLoansCount || 0,
      monthlyTrends,
      annualComparison: {
        year2025TotalAssets: 0,
        year2026YtdAssets: totalAssets,
        growthPercentage: 0,
      },
    };
  }
}

export default AnalyticsService;

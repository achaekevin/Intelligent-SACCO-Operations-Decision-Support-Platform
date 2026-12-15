import dashboardService from './dashboardService.js';

// Financial Health & Key Metrics Service (backed by live MySQL queries)
export class FinancialHealthService {
  static async getFinancialHealthOverview(organizationId = null) {
    const orgId = await dashboardService.resolveOrganizationId(organizationId);
    const [adminStats, accountant, publicSummary] = await Promise.all([
      dashboardService.getAdminStats(orgId),
      dashboardService.getAccountantStats(orgId),
      dashboardService.getPublicSummary(),
    ]);

    const par30 = adminStats.par30Ratio || 0;
    let portfolioQualityScore = 'EXCELLENT';
    if (par30 >= 10) portfolioQualityScore = 'RISK';
    else if (par30 >= 5) portfolioQualityScore = 'FAIR';
    else if (par30 >= 3) portfolioQualityScore = 'GOOD';

    const loanToDepositRatio =
      adminStats.totalSavings > 0
        ? parseFloat(((adminStats.outstandingLoans / adminStats.totalSavings) * 100).toFixed(1))
        : 0;

    const memberRetentionRate =
      adminStats.totalMembers > 0
        ? parseFloat(((adminStats.activeMembers / adminStats.totalMembers) * 100).toFixed(1))
        : 0;

    return {
      portfolioAtRisk: {
        par30,
        par60: 0,
        par90: 0,
        totalDefaultRate: adminStats.loanDefaultRate || 0,
        portfolioQualityScore: adminStats.outstandingLoans > 0 ? portfolioQualityScore : 'N/A',
      },
      loanRecoveryRate: adminStats.loanRecoveryRate || 0,
      savingsGrowthRate: 0,
      liquidityRatio: adminStats.liquidityRatio || 0,
      memberRetentionRate,
      totalLoanPortfolioKES: adminStats.outstandingLoans || 0,
      totalSavingsDepositsKES: adminStats.totalSavings || 0,
      totalShareCapitalKES: adminStats.totalShareCapital || 0,
      branchPerformance: (publicSummary.branches || []).map((b) => ({
        name: b.name,
        activeLoans: b.activeLoans ?? adminStats.activeLoans,
        totalSavings: b.savings,
        recoveryRate: b.recoveryRate,
        status: b.recoveryRate >= 95 ? 'HEALTHY' : 'ACTIVE',
      })),
      revenueTrends: (accountant.cashFlowTrend || []).map((t) => ({
        month: t.month,
        interestIncome: t.Income,
        feeIncome: 0,
        expenses: t.Expenses,
        netProfit: t.Profit,
      })),
      healthChecklist: [
        {
          indicator: 'Liquidity Ratio',
          value: `${adminStats.liquidityRatio || 0}%`,
          target: '>= 20%',
          status: (adminStats.liquidityRatio || 0) >= 20 ? 'HEALTHY' : 'MONITOR',
        },
        {
          indicator: 'PAR > 30 Days',
          value: `${par30}%`,
          target: '< 5.0%',
          status: par30 < 5 ? 'HEALTHY' : 'MONITOR',
        },
        {
          indicator: 'Loan-to-Deposit Ratio',
          value: `${loanToDepositRatio}%`,
          target: '70% - 80%',
          status: loanToDepositRatio <= 80 ? 'OPTIMAL' : 'MONITOR',
        },
      ],
    };
  }
}

export default FinancialHealthService;

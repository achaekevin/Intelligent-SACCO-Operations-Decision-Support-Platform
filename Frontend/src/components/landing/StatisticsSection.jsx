import { EMPTY_PUBLIC_DATA, formatCompactKES } from './publicStats';

const StatisticsSection = ({
  liveStats = EMPTY_PUBLIC_DATA.stats,
  statsLoading = false,
  organizationName = 'Imara SACCO',
}) => {
  const cards = [
    {
      label: 'Member Savings Base',
      value: statsLoading ? '—' : formatCompactKES(liveStats.totalSavings),
      detail: statsLoading
        ? 'Syncing ledgers...'
        : `${liveStats.totalMembers} registered member${liveStats.totalMembers === 1 ? '' : 's'} · ${formatCompactKES(liveStats.totalShareCapital)} shares`,
    },
    {
      label: 'Active Loan Portfolio',
      value: statsLoading ? '—' : formatCompactKES(liveStats.outstandingLoans),
      detail: statsLoading
        ? 'Syncing credit book...'
        : `${liveStats.activeLoans} active · ${liveStats.loanRecoveryRate}% recovery`,
    },
    {
      label: 'Portfolio At Risk (PAR > 30)',
      value: statsLoading ? '—' : `${Number(liveStats.par30Ratio || 0).toFixed(2)}%`,
      detail: statsLoading
        ? 'Evaluating risk...'
        : `${liveStats.activeLoanProducts} configured product${liveStats.activeLoanProducts === 1 ? '' : 's'}`,
    },
    {
      label: 'Consolidated Liquidity',
      value: statsLoading ? '—' : `${Number(liveStats.liquidityRatio || 0).toFixed(1)}%`,
      detail: statsLoading
        ? 'Checking reserve ratios...'
        : `${liveStats.totalBranches} active branch${liveStats.totalBranches === 1 ? '' : 'es'}`,
    },
  ];

  return (
    <section
      id="statistics"
      className="relative overflow-hidden py-16 sm:py-20 bg-[#F1ECE4] border-b border-[#E8E1D8]"
    >
      <div className="pointer-events-none absolute -top-20 left-1/4 w-96 h-96 rounded-full bg-[#D7BE9D]/45 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-24 right-1/5 w-80 h-80 rounded-full bg-[#79563F]/20 blur-3xl" aria-hidden="true" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18]">
              Live institutional figures from core ledgers
            </h2>
          </div>
          <p className="text-sm font-medium text-[#4B433C]">
            {organizationName || 'Imara SACCO'} · Real-time ledger feed
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {cards.map((stat) => (
            <div key={stat.label} className="landing-glass-stat rounded-xl p-5 sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#4B433C]">
                {stat.label}
              </p>
              <p className="mt-2 font-display text-2xl sm:text-[1.75rem] font-bold text-[#1F1B18] tabular-nums">
                {stat.value}
              </p>
              <p className="mt-2 text-sm text-[#614432] font-semibold">{stat.detail}</p>
            </div>
          ))}
        </div>

        <p className="mt-5 text-sm text-[#4B433C]">
          Figures reflect live records posted to the core SACCO ledger across active branches.
        </p>
      </div>
    </section>
  );
};

export default StatisticsSection;

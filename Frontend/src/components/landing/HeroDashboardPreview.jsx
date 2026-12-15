import { useState, useEffect } from 'react';
import { ShieldCheck, Activity, Landmark } from 'lucide-react';
import {
  EMPTY_PUBLIC_DATA,
  formatCompactKES,
  fetchPublicLandingStats,
} from './publicStats';

const TABS = [
  { id: 'overview', label: 'Operations' },
  { id: 'eligibility', label: 'Loan Engine' },
  { id: 'branches', label: 'Branch Matrix' },
];

const POLICY_CHECKS = [
  { factor: 'Savings Multiplier Check', rule: 'Product multiplier threshold' },
  { factor: 'Debt-to-Income Ratio', rule: '≤ 50% statutory limit' },
  { factor: 'Guarantor Verification', rule: 'Verified active member cover' },
  { factor: 'Credit & Arrears Check', rule: 'Active repayment history check' },
];

const HeroDashboardPreview = ({ compact = false, externalData = null }) => {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(!externalData);
  const [liveData, setLiveData] = useState(externalData?.data || EMPTY_PUBLIC_DATA);

  useEffect(() => {
    if (externalData) {
      setLiveData(externalData.data || EMPTY_PUBLIC_DATA);
      setLoading(Boolean(externalData.loading));
      return undefined;
    }
    let mounted = true;
    const loadStats = async () => {
      try {
        const data = await fetchPublicLandingStats();
        if (mounted && data) {
          setLiveData(data);
        }
      } catch {
        // Keep zeroed defaults if API is unavailable
      } finally {
        if (mounted) setLoading(false);
      }
    };
    loadStats();
    return () => {
      mounted = false;
    };
  }, [externalData]);

  const { organizationName, stats, monthlySeries, branches, recentActivity } = liveData;
  const hasMonthlySeriesActivity = monthlySeries.some(
    (item) => Number(item.savings || 0) > 0 || Number(item.loans || 0) > 0
  );
  const maxSeriesVal = Math.max(
    1,
    ...monthlySeries.flatMap((m) => [Number(m.savings) || 0, Number(m.loans) || 0])
  );

  return (
    <div className="landing-glass-ivory rounded-lg shadow-[0_12px_32px_rgba(41,37,33,0.12)] overflow-hidden">
      {/* Window Header */}
      <div
        className={`${
          compact ? 'px-4 py-2.5' : 'px-4 sm:px-5 py-3.5'
        } border-b border-[#E8E1D8] bg-[#FAF7F1] flex flex-wrap items-center justify-between gap-2.5`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#79563F] shrink-0" aria-hidden="true" />
          <span className="text-xs uppercase tracking-[0.08em] text-[#4B433C] font-semibold truncate">
            {organizationName || 'Imara SACCO'} · Live Metrics
          </span>
        </div>

        {/* Interactive View Tabs */}
        <div
          className="flex items-center bg-[#F1ECE4] p-0.5 rounded border border-[#E8E1D8]"
          role="tablist"
          aria-label="Dashboard preview views"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  active
                    ? 'bg-white text-[#1F1B18] border border-[#E8E1D8]'
                    : 'text-[#4B433C] hover:text-[#1F1B18]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div className={`${compact ? 'p-4 space-y-3' : 'p-4 sm:p-6 space-y-5'}`}>
        {activeTab === 'overview' && (
          <>
            {/* Top KPI Strip */}
            <div
              className={`grid grid-cols-3 gap-3 sm:gap-4 ${
                compact ? '' : 'border-b border-[#E8E1D8] pb-5'
              }`}
            >
              <div>
                <p className="text-xs uppercase tracking-wider text-[#4B433C] font-semibold">
                  Member Savings
                </p>
                <p
                  className={`mt-1 ${
                    compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                  } font-semibold text-[#1F1B18] tabular-nums`}
                >
                  {loading ? '—' : formatCompactKES(stats.totalSavings)}
                </p>
                <p className="mt-0.5 text-xs text-[#614432] font-medium tabular-nums">
                  {loading ? 'Loading...' : `${stats.totalMembers} member${stats.totalMembers === 1 ? '' : 's'}`}
                </p>
              </div>

              <div className="border-l border-[#E8E1D8] pl-3 sm:pl-4">
                <p className="text-xs uppercase tracking-wider text-[#4B433C] font-semibold">
                  Loan Portfolio
                </p>
                <p
                  className={`mt-1 ${
                    compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                  } font-semibold text-[#1F1B18] tabular-nums`}
                >
                  {loading ? '—' : formatCompactKES(stats.outstandingLoans)}
                </p>
                <p className="mt-0.5 text-xs text-[#4B433C] font-medium tabular-nums">
                  {loading ? 'Loading...' : `${stats.activeLoans} active · ${stats.loanRecoveryRate}% recovery`}
                </p>
              </div>

              <div className="border-l border-[#E8E1D8] pl-3 sm:pl-4">
                <p className="text-xs uppercase tracking-wider text-[#4B433C] font-semibold">
                  PAR &gt; 30 Days
                </p>
                <p
                  className={`mt-1 ${
                    compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                  } font-semibold text-[#1F1B18] tabular-nums`}
                >
                  {loading ? '—' : `${Number(stats.par30Ratio || 0).toFixed(2)}%`}
                </p>
                <p className="mt-0.5 text-xs text-[#4B433C] font-medium tabular-nums">
                  {loading ? 'Loading...' : `${stats.totalBranches} active branch${stats.totalBranches === 1 ? '' : 'es'}`}
                </p>
              </div>
            </div>

            {!compact && (
              <>
                {/* Minimalist Trend Chart */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold text-[#1F1B18]">
                      Savings vs. Loan Disbursement (KES Millions)
                    </span>
                    <div className="flex items-center gap-3 text-xs text-[#4B433C]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 bg-[#493326] inline-block" /> Savings
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 bg-[#D7BE9D] inline-block" /> Loans
                      </span>
                    </div>
                  </div>

                  <div className="bg-[#FAF7F1] border border-[#E8E1D8] rounded-md p-3.5">
                    {!hasMonthlySeriesActivity ? (
                      <p className="text-xs text-[#4B433C] py-8 text-center">
                        No monthly trend records posted yet.
                      </p>
                    ) : (
                      <div className="grid grid-cols-6 gap-2.5 items-end h-28">
                        {monthlySeries.map((item) => (
                          <div
                            key={item.month}
                            className="flex flex-col items-center gap-1.5 h-full justify-end"
                          >
                            <div className="w-full flex items-end justify-center gap-1 h-20">
                              <div
                                className="w-2.5 sm:w-3 bg-[#493326] rounded-t-[2px] transition-all duration-300"
                                style={{
                                  height: `${Math.max(4, Math.round(((Number(item.savings) || 0) / maxSeriesVal) * 100))}%`,
                                }}
                                title={`${item.month} Savings: KES ${item.savings}M`}
                              />
                              <div
                                className="w-2.5 sm:w-3 bg-[#D7BE9D] rounded-t-[2px] transition-all duration-300"
                                style={{
                                  height: `${Math.max(4, Math.round(((Number(item.loans) || 0) / maxSeriesVal) * 100))}%`,
                                }}
                                title={`${item.month} Loans: KES ${item.loans}M`}
                              />
                            </div>
                            <span className="text-xs font-medium text-[#4B433C]">{item.month}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="border-t border-[#E8E1D8] pt-4">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-semibold text-[#1F1B18]">Recent Posted Activity</span>
                    <span className="text-xs text-[#4B433C]">System Synced</span>
                  </div>
                  {recentActivity.length === 0 ? (
                    <p className="text-xs text-[#4B433C] py-3">
                      No financial transactions recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E8E1D8]">
                      {recentActivity.map((entry) => (
                        <div
                          key={entry.ref}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#1F1B18] truncate capitalize">
                              {entry.type}
                            </p>
                            <p className="text-xs text-[#4B433C] font-mono-id">{entry.ref}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-semibold text-[#1F1B18] tabular-nums">
                              {formatCompactKES(entry.amount)}
                            </p>
                            <span className="text-xs uppercase tracking-wider text-[#614432] font-semibold">
                              {entry.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {activeTab === 'eligibility' && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-[#E8E1D8] pb-4">
              <div>
                <span className="text-xs uppercase tracking-wider text-[#614432] font-semibold">
                  Automated Decision Support
                </span>
                <h3 className="font-display text-base font-semibold text-[#1F1B18] mt-0.5">
                  Loan Eligibility Engine Status
                </h3>
                <p className="text-xs text-[#4B433C] mt-0.5 tabular-nums">
                  Active Products: {stats.activeLoanProducts} · Pending Applications: {stats.pendingLoans}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#FAF7F1] text-[#493326] border border-[#D7BE9D] rounded">
                <Landmark size={13} /> Active Rules
              </span>
            </div>

            <div className="divide-y divide-[#E8E1D8] border border-[#E8E1D8] rounded-md bg-[#FAF7F1]">
              {POLICY_CHECKS.map((item) => (
                <div
                  key={item.factor}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-medium text-[#1F1B18]">{item.factor}</p>
                    <p className="text-xs text-[#4B433C]">{item.rule}</p>
                  </div>
                  <span className="text-xs text-[#1F1B18] bg-white px-2.5 py-0.5 border border-[#E8E1D8] rounded font-medium">
                    Enforced
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1 text-xs text-[#4B433C]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[#614432]" />
                Approval chain: Loan Officer &rarr; Credit Committee
              </span>
              <span className="text-[#1F1B18] font-semibold tabular-nums">
                {stats.activeLoans} Active Loan{stats.activeLoans === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        )}

        {activeTab === 'branches' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E8E1D8] pb-3.5">
              <div>
                <span className="text-xs uppercase tracking-wider text-[#614432] font-semibold">
                  Multi-Branch Oversight
                </span>
                <h3 className="font-display text-base font-semibold text-[#1F1B18] mt-0.5">
                  Branch Performance Summary
                </h3>
              </div>
              <Activity size={16} className="text-[#614432]" />
            </div>

            <div className="overflow-x-auto">
              {branches.length === 0 ? (
                <p className="text-xs text-[#4B433C] py-4 text-center">
                  No active branches registered yet.
                </p>
              ) : (
                <table className="w-full text-left text-xs border-collapse tabular-nums">
                  <thead>
                    <tr className="border-b border-[#E8E1D8] text-xs uppercase tracking-wider text-[#4B433C]">
                      <th className="py-2 pr-3 font-semibold">Branch</th>
                      <th className="py-2 px-3 font-semibold text-right">Members</th>
                      <th className="py-2 px-3 font-semibold text-right">Savings</th>
                      <th className="py-2 pl-3 font-semibold text-right">Recovery</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E1D8]">
                    {branches.map((row) => (
                      <tr key={row.name}>
                        <td className="py-3 pr-3 font-medium text-[#1F1B18]">{row.name}</td>
                        <td className="py-3 px-3 text-[#4B433C] text-right tabular-nums">
                          {row.members}
                        </td>
                        <td className="py-3 px-3 text-[#1F1B18] text-right tabular-nums">
                          {formatCompactKES(row.savings)}
                        </td>
                        <td className="py-3 pl-3 text-[#287A52] font-semibold text-right tabular-nums">
                          {Number(row.recoveryRate || 0).toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="bg-[#FAF7F1] border border-[#E8E1D8] rounded-md px-3.5 py-2.5 flex items-center justify-between text-xs">
              <span className="text-[#4B433C]">Consolidated Liquidity Ratio</span>
              <span className="font-semibold text-[#1F1B18] tabular-nums">
                {Number(stats.liquidityRatio || 0).toFixed(1)}% (Statutory &ge; 20%)
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default HeroDashboardPreview;

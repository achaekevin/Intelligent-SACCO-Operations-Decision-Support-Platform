import { useState, useEffect } from 'react';
import axios from 'axios';
import { ShieldCheck, Activity, Landmark } from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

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

const formatCompactKES = (value) => {
  const num = Number(value) || 0;
  if (num >= 1_000_000) {
    return `KES ${(num / 1_000_000).toFixed(2)}M`;
  }
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    maximumFractionDigits: 0,
  }).format(num);
};

const EMPTY_PUBLIC_DATA = {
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

const HeroDashboardPreview = ({ compact = false }) => {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [liveData, setLiveData] = useState(EMPTY_PUBLIC_DATA);

  useEffect(() => {
    let mounted = true;
    const fetchPublicStats = async () => {
      try {
        const res = await axios.get(`${API_URL}/public/stats`, { timeout: 5000 });
        if (mounted && res.data?.data) {
          setLiveData(res.data.data);
        }
      } catch {
        // Keep zeroed defaults if API is unavailable
      } finally {
        if (mounted) setLoading(false);
      }
    };
    fetchPublicStats();
    return () => {
      mounted = false;
    };
  }, []);

  const { organizationName, stats, monthlySeries, branches, recentActivity } = liveData;
  const maxSeriesVal = Math.max(
    1,
    ...monthlySeries.flatMap((m) => [Number(m.savings) || 0, Number(m.loans) || 0])
  );

  return (
    <div className="bg-white border border-[#E2DDD2] rounded-lg shadow-[0_14px_40px_-20px_rgba(26,30,29,0.12)] overflow-hidden">
      {/* Window Header */}
      <div
        className={`${
          compact ? 'px-4 py-2.5' : 'px-4 sm:px-5 py-3.5'
        } border-b border-[#EAE6DC] bg-[#FCFBF8] flex flex-wrap items-center justify-between gap-2.5`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#B5975B] shrink-0" aria-hidden="true" />
          <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#5F6663] font-medium truncate">
            {organizationName || 'Imara SACCO'} · Live Metrics
          </span>
        </div>

        {/* Interactive View Tabs */}
        <div
          className="flex items-center bg-[#F3EFE6] p-0.5 rounded border border-[#E5DFD2]"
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
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                  active
                    ? 'bg-white text-[#1A1E1D] border border-[#E2DDD2]'
                    : 'text-[#6C7470] hover:text-[#1A1E1D]'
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
                compact ? '' : 'border-b border-[#EFECE4] pb-5'
              }`}
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#727975] font-medium">
                  Member Savings
                </p>
                <p
                  className={`mt-1 font-mono ${
                    compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                  } font-semibold text-[#1A1E1D] tabular-nums`}
                >
                  {loading ? '—' : formatCompactKES(stats.totalSavings)}
                </p>
                <p className="mt-0.5 text-[11px] text-[#8F7442] font-medium">
                  {loading ? 'Loading...' : `${stats.totalMembers} member${stats.totalMembers === 1 ? '' : 's'}`}
                </p>
              </div>

              <div className="border-l border-[#EFECE4] pl-3 sm:pl-4">
                <p className="text-[11px] uppercase tracking-wider text-[#727975] font-medium">
                  Loan Portfolio
                </p>
                <p
                  className={`mt-1 font-mono ${
                    compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                  } font-semibold text-[#1A1E1D] tabular-nums`}
                >
                  {loading ? '—' : formatCompactKES(stats.outstandingLoans)}
                </p>
                <p className="mt-0.5 text-[11px] text-[#5F6663] font-medium">
                  {loading ? 'Loading...' : `${stats.activeLoans} active · ${stats.loanRecoveryRate}% recovery`}
                </p>
              </div>

              <div className="border-l border-[#EFECE4] pl-3 sm:pl-4">
                <p className="text-[11px] uppercase tracking-wider text-[#727975] font-medium">
                  PAR &gt; 30 Days
                </p>
                <p
                  className={`mt-1 font-mono ${
                    compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                  } font-semibold text-[#1A1E1D] tabular-nums`}
                >
                  {loading ? '—' : `${Number(stats.par30Ratio || 0).toFixed(2)}%`}
                </p>
                <p className="mt-0.5 text-[11px] text-[#5F6663] font-medium">
                  {loading ? 'Loading...' : `${stats.totalBranches} active branch${stats.totalBranches === 1 ? '' : 'es'}`}
                </p>
              </div>
            </div>

            {!compact && (
              <>
                {/* Minimalist Trend Chart */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-medium text-[#1A1E1D]">
                      Savings vs. Loan Disbursement (KES Millions)
                    </span>
                    <div className="flex items-center gap-3 text-[11px] text-[#6C7470]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 bg-[#1A1E1D] inline-block" /> Savings
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 bg-[#C4AA74] inline-block" /> Loans
                      </span>
                    </div>
                  </div>

                  <div className="bg-[#FAF8F4] border border-[#EAE6DC] rounded-md p-3.5">
                    {monthlySeries.length === 0 ? (
                      <p className="text-xs text-[#727975] py-8 text-center">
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
                                className="w-2.5 sm:w-3 bg-[#1A1E1D] rounded-t-[2px] transition-all duration-300"
                                style={{
                                  height: `${Math.max(4, Math.round(((Number(item.savings) || 0) / maxSeriesVal) * 100))}%`,
                                }}
                                title={`${item.month} Savings: KES ${item.savings}M`}
                              />
                              <div
                                className="w-2.5 sm:w-3 bg-[#C4AA74] rounded-t-[2px] transition-all duration-300"
                                style={{
                                  height: `${Math.max(4, Math.round(((Number(item.loans) || 0) / maxSeriesVal) * 100))}%`,
                                }}
                                title={`${item.month} Loans: KES ${item.loans}M`}
                              />
                            </div>
                            <span className="font-mono text-[10px] text-[#727975]">{item.month}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact Ledger Activity */}
                <div className="border-t border-[#EFECE4] pt-4">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-medium text-[#1A1E1D]">Recent Posted Activity</span>
                    <span className="font-mono text-[11px] text-[#727975]">System Synced</span>
                  </div>
                  {recentActivity.length === 0 ? (
                    <p className="text-xs text-[#727975] py-3">
                      No financial transactions recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#F1EEE7]">
                      {recentActivity.map((entry) => (
                        <div
                          key={entry.ref}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#1A1E1D] truncate capitalize">
                              {entry.type}
                            </p>
                            <p className="text-[11px] text-[#727975] font-mono">{entry.ref}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono font-medium text-[#1A1E1D] tabular-nums">
                              {formatCompactKES(entry.amount)}
                            </p>
                            <span className="text-[10px] uppercase tracking-wider text-[#8F7442] font-medium">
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
            <div className="flex items-start justify-between gap-4 border-b border-[#EFECE4] pb-4">
              <div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#8F7442] font-medium">
                  Automated Decision Support
                </span>
                <h3 className="font-display text-base font-semibold text-[#1A1E1D] mt-0.5">
                  Loan Eligibility Engine Status
                </h3>
                <p className="text-xs text-[#6C7470] mt-0.5">
                  Active Products: {stats.activeLoanProducts} · Pending Applications: {stats.pendingLoans}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#F4EFE3] text-[#6E582B] border border-[#DECFA9] rounded">
                <Landmark size={13} /> Active Rules
              </span>
            </div>

            <div className="divide-y divide-[#F0ECE3] border border-[#EAE6DC] rounded-md bg-[#FAF8F4]">
              {POLICY_CHECKS.map((item) => (
                <div
                  key={item.factor}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-medium text-[#1A1E1D]">{item.factor}</p>
                    <p className="text-[11px] text-[#6C7470] font-mono">{item.rule}</p>
                  </div>
                  <span className="font-mono text-[11px] text-[#1A1E1D] bg-white px-2 py-0.5 border border-[#E2DDD2] rounded">
                    Enforced
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1 text-xs text-[#5F6663]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[#8F7442]" />
                Approval chain: Loan Officer → Credit Committee
              </span>
              <span className="font-mono text-[#1A1E1D] font-medium">
                {stats.activeLoans} Active Loan{stats.activeLoans === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        )}

        {activeTab === 'branches' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3.5">
              <div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#8F7442] font-medium">
                  Multi-Branch Oversight
                </span>
                <h3 className="font-display text-base font-semibold text-[#1A1E1D] mt-0.5">
                  Branch Performance Summary
                </h3>
              </div>
              <Activity size={16} className="text-[#8F7442]" />
            </div>

            <div className="overflow-x-auto">
              {branches.length === 0 ? (
                <p className="text-xs text-[#727975] py-4 text-center">
                  No active branches registered yet.
                </p>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E4DFD4] text-[11px] uppercase tracking-wider text-[#727975]">
                      <th className="py-2 pr-3 font-medium">Branch</th>
                      <th className="py-2 px-3 font-medium">Members</th>
                      <th className="py-2 px-3 font-medium">Savings</th>
                      <th className="py-2 pl-3 font-medium text-right">Recovery</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0ECE3]">
                    {branches.map((row) => (
                      <tr key={row.name}>
                        <td className="py-3 pr-3 font-medium text-[#1A1E1D]">{row.name}</td>
                        <td className="py-3 px-3 font-mono text-[#434B48] tabular-nums">
                          {row.members}
                        </td>
                        <td className="py-3 px-3 font-mono text-[#1A1E1D] tabular-nums">
                          {formatCompactKES(row.savings)}
                        </td>
                        <td className="py-3 pl-3 font-mono text-[#8F7442] font-medium text-right tabular-nums">
                          {Number(row.recoveryRate || 0).toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="bg-[#FAF8F4] border border-[#EAE6DC] rounded-md px-3.5 py-2.5 flex items-center justify-between text-xs">
              <span className="text-[#5F6663]">Consolidated Liquidity Ratio</span>
              <span className="font-mono font-semibold text-[#1A1E1D] tabular-nums">
                {Number(stats.liquidityRatio || 0).toFixed(1)}% (Statutory ≥ 20%)
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default HeroDashboardPreview;

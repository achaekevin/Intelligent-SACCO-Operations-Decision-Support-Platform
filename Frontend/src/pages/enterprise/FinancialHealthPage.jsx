import React, { useState, useEffect, useCallback } from 'react';
import { TrendingUp, ShieldCheck, DollarSign, Building2, Users } from 'lucide-react';
import { fetchFinancialHealth } from '../../services/enterpriseApi';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { parseApiError } from '../../utils/apiError';

export default function FinancialHealthPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchFinancialHealth();
      setData(res || {});
    } catch (err) {
      setLoadError(parseApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  if (loading) return <div className="text-[#746C64] dark:text-ink-300">Loading financial metrics...</div>;
  if (loadError) return <div className="max-w-7xl mx-auto"><InlineErrorAlert error={loadError} onRetry={loadHealth} /></div>;
  if (!data) return null;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex flex-col sm:flex-row justify-between sm:items-center gap-4 border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Financial Health &amp; Portfolio Quality Dashboard</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            Portfolio indicators, PAR metrics, liquidity ratios, and branch operational performance.
          </p>
        </div>
        <div className="bg-[#3A281E] border border-[#D7BE9D]/30 px-4 py-2 rounded-xl text-right shrink-0">
          <p className="text-xs text-[#D7BE9D] uppercase font-semibold">Portfolio Quality Rating</p>
          <p className="text-2xl font-display font-bold text-[#FAF7F1] tabular-nums">{data.portfolioAtRisk?.portfolioQualityScore}</p>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-2">
          <div className="flex justify-between items-center text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">
            <span>Portfolio at Risk (PAR &gt; 30)</span>
            <ShieldCheck className="w-4 h-4 text-success" />
          </div>
          <p className="text-3xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">{data.portfolioAtRisk?.par30}%</p>
          <p className="text-xs text-success font-semibold">Target &lt; 5.0%</p>
        </div>

        <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-2">
          <div className="flex justify-between items-center text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">
            <span>Loan Recovery Rate</span>
            <TrendingUp className="w-4 h-4 text-[#493326] dark:text-[#D7BE9D]" />
          </div>
          <p className="text-3xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">{data.loanRecoveryRate}%</p>
          <p className="text-xs text-[#79563F] dark:text-[#D7BE9D] font-semibold">Repayment collection ratio</p>
        </div>

        <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-2">
          <div className="flex justify-between items-center text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">
            <span>Liquidity Ratio</span>
            <DollarSign className="w-4 h-4 text-[#79563F] dark:text-[#D7BE9D]" />
          </div>
          <p className="text-3xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">{data.liquidityRatio}%</p>
          <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold">Statutory floor is 20.0%</p>
        </div>

        <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-2">
          <div className="flex justify-between items-center text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">
            <span>Member Retention</span>
            <Users className="w-4 h-4 text-[#493326] dark:text-[#D7BE9D]" />
          </div>
          <p className="text-3xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">{data.memberRetentionRate}%</p>
          <p className="text-xs text-[#79563F] dark:text-[#D7BE9D] font-semibold">Active monthly retention</p>
        </div>
      </div>

      {/* Branch Performance Matrix */}
      <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
        <h2 className="text-lg font-bold text-[#292521] dark:text-ivory border-b border-[#E8E1D8] dark:border-ink-700 pb-3 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-[#493326] dark:text-[#D7BE9D]" /> Branch Operational Performance Matrix
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse tabular-nums">
            <thead>
              <tr className="border-b border-[#E8E1D8] dark:border-ink-700 text-xs font-semibold uppercase tracking-wide text-[#746C64] dark:text-ink-300 bg-[#FAF7F1] dark:bg-ink-700/40">
                <th className="p-3">Branch Name</th>
                <th className="p-3">Active Loans</th>
                <th className="p-3">Total Savings (KES)</th>
                <th className="p-3">Recovery Rate</th>
                <th className="p-3">Performance Tag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700 text-sm font-medium text-[#292521] dark:text-ink-100">
              {data.branchPerformance?.map((b, idx) => (
                <tr key={idx} className="hover:bg-[#FAF7F1] dark:hover:bg-ink-700/40">
                  <td className="p-3 font-semibold text-[#292521] dark:text-ivory">{b.name}</td>
                  <td className="p-3">{b.activeLoans}</td>
                  <td className="p-3">KES {b.totalSavings?.toLocaleString()}</td>
                  <td className="p-3 text-success">{b.recoveryRate}%</td>
                  <td className="p-3">
                    <span className="px-2.5 py-1 rounded text-xs font-semibold bg-success-light text-success">
                      {b.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

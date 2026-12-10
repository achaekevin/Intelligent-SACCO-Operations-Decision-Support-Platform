import React, { useState, useEffect, useCallback } from 'react';
import { Award, Building2 } from 'lucide-react';
import { fetchAnalyticsOverview } from '../../services/enterpriseApi';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { parseApiError } from '../../utils/apiError';

export default function AnalyticsCenterPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchAnalyticsOverview();
      setData(res || {});
    } catch (err) {
      setLoadError(parseApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading) return <div className="text-[#746C64] dark:text-ink-300">Loading analytics matrix...</div>;
  if (loadError) return <div className="max-w-7xl mx-auto"><InlineErrorAlert error={loadError} onRetry={loadAnalytics} /></div>;
  if (!data) return null;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Executive Analytics Center</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            Product performance, branch growth, profitability matrix, and portfolio risk exposures.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Loan Products */}
        <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
          <h2 className="text-lg font-bold text-[#292521] dark:text-ivory border-b border-[#E8E1D8] dark:border-ink-700 pb-3 flex items-center gap-2">
            <Award className="w-5 h-5 text-[#493326] dark:text-[#D7BE9D]" /> Top Performing Loan Products
          </h2>
          <div className="space-y-3">
            {data.topLoanProducts?.map((p, idx) => (
              <div key={idx} className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 flex justify-between items-center">
                <div>
                  <h4 className="font-bold text-[#292521] dark:text-ivory text-sm">{p.name}</h4>
                  <p className="text-xs text-[#746C64] dark:text-ink-300 font-medium tabular-nums">{p.activeCount} Active Loans</p>
                </div>
                <div className="text-right">
                  <p className="text-base font-bold text-[#493326] dark:text-[#D7BE9D] tabular-nums">KES {p.totalDisbursedKES?.toLocaleString()}</p>
                  <p className="text-xs text-success font-semibold tabular-nums">Default: {p.defaultRate}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Fastest Growing Branches */}
        <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
          <h2 className="text-lg font-bold text-[#292521] dark:text-ivory border-b border-[#E8E1D8] dark:border-ink-700 pb-3 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#79563F] dark:text-[#D7BE9D]" /> Fastest Growing Branches
          </h2>
          <div className="space-y-3">
            {data.fastestGrowingBranches?.map((b, idx) => (
              <div key={idx} className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 flex justify-between items-center">
                <div>
                  <h4 className="font-bold text-[#292521] dark:text-ivory text-sm">{b.name}</h4>
                  <p className="text-xs text-[#746C64] dark:text-ink-300 font-medium tabular-nums">{b.newLoansCount} New Loans Originated</p>
                </div>
                <div className="text-right">
                  <span className="px-2.5 py-1 bg-success-light text-success font-semibold text-xs rounded-full tabular-nums">
                    {b.memberGrowthPct} Growth
                  </span>
                  <p className="text-xs text-[#746C64] dark:text-ink-300 mt-1 tabular-nums">Net Savings: KES {b.netSavingsDepositKES?.toLocaleString()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

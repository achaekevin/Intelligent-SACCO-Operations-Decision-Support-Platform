import React, { useState, useEffect } from 'react';
import { BarChart3, TrendingUp, Award, Building2, Users, PieChart, ArrowUpRight } from 'lucide-react';
import { fetchAnalyticsOverview } from '../../services/enterpriseApi';

export default function AnalyticsCenterPage() {
  const [data, setData] = useState(null);

  useEffect(() => {
    fetchAnalyticsOverview().then(setData);
  }, []);

  if (!data) return <div className="p-6 text-[#746C64]">Loading analytics matrix...</div>;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2 text-[#D7BE9D] font-semibold mb-1 text-sm uppercase">
            <BarChart3 className="w-4 h-4" /> SACCO Intelligence Hub
          </div>
          <h1 className="text-3xl font-extrabold">Executive Analytics Center</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            Data-driven insights into product performance, branch growth, profitability matrix, and risk exposures.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Loan Products */}
        <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
          <h2 className="text-lg font-bold text-[#292521] border-b border-[#E8E1D8] pb-3 flex items-center gap-2">
            <Award className="w-5 h-5 text-[#493326]" /> Top Performing Loan Products
          </h2>
          <div className="space-y-3">
            {data.topLoanProducts?.map((p, idx) => (
              <div key={idx} className="p-4 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] flex justify-between items-center">
                <div>
                  <h4 className="font-extrabold text-[#292521] text-sm">{p.name}</h4>
                  <p className="text-xs text-[#746C64] font-semibold">{p.activeCount} Active Loans</p>
                </div>
                <div className="text-right">
                  <p className="text-md font-black text-[#493326]">KES {p.totalDisbursedKES?.toLocaleString()}</p>
                  <p className="text-xs text-success font-semibold">Default: {p.defaultRate}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Fastest Growing Branches */}
        <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
          <h2 className="text-lg font-bold text-[#292521] border-b border-[#E8E1D8] pb-3 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#79563F]" /> Fastest Growing Branches
          </h2>
          <div className="space-y-3">
            {data.fastestGrowingBranches?.map((b, idx) => (
              <div key={idx} className="p-4 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] flex justify-between items-center">
                <div>
                  <h4 className="font-extrabold text-[#292521] text-sm">{b.name}</h4>
                  <p className="text-xs text-[#746C64] font-semibold">{b.newLoansCount} New Loans Originated</p>
                </div>
                <div className="text-right">
                  <span className="px-2.5 py-1 bg-success-light text-success font-black text-xs rounded-full">
                    {b.memberGrowthPct} Growth
                  </span>
                  <p className="text-xs text-[#746C64] mt-1">Net Savings: KES {b.netSavingsDepositKES?.toLocaleString()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { Activity, TrendingUp, ShieldCheck, DollarSign, Building2, Users, ArrowUpRight, BarChart3 } from 'lucide-react';
import { fetchFinancialHealth } from '../../services/enterpriseApi';

export default function FinancialHealthPage() {
  const [data, setData] = useState(null);

  useEffect(() => {
    fetchFinancialHealth().then(setData);
  }, []);

  if (!data) return <div className="p-6 text-[#746C64]">Loading financial metrics...</div>;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2 text-[#D7BE9D] font-semibold mb-1 text-sm uppercase">
            <Activity className="w-4 h-4" /> Executive Decision-Support Tool
          </div>
          <h1 className="text-3xl font-extrabold">Financial Health & Portfolio Quality Dashboard</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            Real-time portfolio indicators, PAR metrics, liquidity ratios, and branch operational performance.
          </p>
        </div>
        <div className="bg-[#3A281E] border border-[#D7BE9D]/30 px-4 py-2 rounded-xl text-right">
          <p className="text-xs text-[#D7BE9D] uppercase font-semibold">Portfolio Quality Rating</p>
          <p className="text-2xl font-black text-[#FAF7F1]">{data.portfolioAtRisk?.portfolioQualityScore}</p>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-2">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-bold uppercase">
            <span>Portfolio at Risk (PAR &gt; 30)</span>
            <ShieldCheck className="w-4 h-4 text-success" />
          </div>
          <p className="text-3xl font-black text-[#292521]">{data.portfolioAtRisk?.par30}%</p>
          <p className="text-xs text-success font-semibold">Target &lt; 5.0% (Well Managed)</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-2">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-bold uppercase">
            <span>Loan Recovery Rate</span>
            <TrendingUp className="w-4 h-4 text-[#493326]" />
          </div>
          <p className="text-3xl font-black text-[#292521]">{data.loanRecoveryRate}%</p>
          <p className="text-xs text-[#79563F] font-semibold">+1.2% higher than previous quarter</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-2">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-bold uppercase">
            <span>Liquidity Ratio</span>
            <DollarSign className="w-4 h-4 text-[#79563F]" />
          </div>
          <p className="text-3xl font-black text-[#292521]">{data.liquidityRatio}%</p>
          <p className="text-xs text-[#746C64] font-semibold">Statutory floor is 20.0%</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-2">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-bold uppercase">
            <span>Member Retention</span>
            <Users className="w-4 h-4 text-[#493326]" />
          </div>
          <p className="text-3xl font-black text-[#292521]">{data.memberRetentionRate}%</p>
          <p className="text-xs text-[#79563F] font-semibold">Active monthly retention</p>
        </div>
      </div>

      {/* Branch Performance Matrix */}
      <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
        <h2 className="text-lg font-bold text-[#292521] border-b border-[#E8E1D8] pb-3 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-[#493326]" /> Branch Operational Performance Matrix
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E8E1D8] text-xs font-extrabold uppercase text-[#746C64] bg-[#FAF7F1]">
                <th className="p-3">Branch Name</th>
                <th className="p-3">Active Loans</th>
                <th className="p-3">Total Savings (KES)</th>
                <th className="p-3">Recovery Rate</th>
                <th className="p-3">Performance Tag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E1D8] text-sm font-semibold text-[#292521]">
              {data.branchPerformance?.map((b, idx) => (
                <tr key={idx} className="hover:bg-[#FAF7F1]">
                  <td className="p-3 font-bold text-[#292521]">{b.name}</td>
                  <td className="p-3">{b.activeLoans}</td>
                  <td className="p-3">KES {b.totalSavings?.toLocaleString()}</td>
                  <td className="p-3 text-success">{b.recoveryRate}%</td>
                  <td className="p-3">
                    <span className="px-2.5 py-1 rounded text-xs font-extrabold bg-success-light text-success">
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

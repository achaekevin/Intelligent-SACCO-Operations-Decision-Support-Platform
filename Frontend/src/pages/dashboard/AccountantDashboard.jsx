import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Wallet, DollarSign, ArrowUpRight, ArrowDownLeft, FileText,
  BarChart3, Landmark,
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { formatKES, formatDate } from '../../utils/format';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

export default function AccountantDashboard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [cashMetrics, setCashMetrics] = useState({
    totalCashPosition: 0,
    monthlyNetProfit: 0,
    monthlyIncome: 0,
    operatingExpenses: 0,
    liquidityRatio: 0,
  });
  const [cashFlowTrend, setCashFlowTrend] = useState([]);
  const [recentJournals, setRecentJournals] = useState([]);

  useEffect(() => {
    const loadAccountantData = async () => {
      try {
        const token = localStorage.getItem('accessToken');
        const res = await axios.get(`${API_URL}/dashboard/accountant/stats`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = res.data?.data || {};
        if (data.cashMetrics) setCashMetrics(data.cashMetrics);
        setCashFlowTrend(data.cashFlowTrend || []);
        setRecentJournals(data.recentJournals || []);
      } catch (err) {
        window.console.error('Failed to load accountant stats:', err);
      } finally {
        setLoading(false);
      }
    };
    loadAccountantData();
  }, []);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Hero Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border border-[#3A271C]">
        <div>
          <span className="px-3 py-1 bg-[#79563F] text-[#FAF7F1] border border-[#D7BE9D]/40 text-xs font-bold uppercase rounded-full">
            Financial &amp; Accounting Desk
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold mt-2 text-white">Accountant Financial Control Dashboard</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            Cash position monitoring, general ledger journals, liquidity ratios, and revenue analysis.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            onClick={() => navigate('/accounting/journals')}
            className="px-4 py-2 bg-[#FAF7F1] hover:bg-white text-[#493326] font-bold text-xs rounded-xl transition"
          >
            Journals &amp; Reversals
          </button>
          <button
            onClick={() => navigate('/accounting/reconciliations')}
            className="px-4 py-2 bg-[#79563F] hover:bg-[#614432] border border-[#D7BE9D]/40 text-[#FAF7F1] font-bold text-xs rounded-xl transition"
          >
            Bank / M-Pesa Recon
          </button>
          <button
            onClick={() => navigate('/loans')}
            className="px-4 py-2 bg-[#79563F] hover:bg-[#614432] border border-[#D7BE9D]/40 text-[#FAF7F1] font-bold text-xs rounded-xl transition"
          >
            Disburse Approved Loans
          </button>
          <button
            onClick={() => navigate('/accounting/trial-balance')}
            className="px-4 py-2 bg-[#79563F] hover:bg-[#614432] border border-[#D7BE9D]/40 text-[#FAF7F1] font-bold text-xs rounded-xl transition"
          >
            Trial Balance
          </button>
        </div>
      </div>

      {/* Financial Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-extrabold uppercase">
            <span>Net Cash Position</span>
            <Wallet className="w-4 h-4 text-[#493326]" />
          </div>
          <p className="text-2xl font-black text-[#292521]">
            {loading ? '—' : formatKES(cashMetrics.totalCashPosition || 0)}
          </p>
          <p className="text-xs text-[#746C64] font-semibold flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5 text-[#79563F]" /> Savings minus active loan book
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-extrabold uppercase">
            <span>Monthly Net Surplus</span>
            <DollarSign className="w-4 h-4 text-[#287A52]" />
          </div>
          <p className="text-2xl font-black text-[#292521]">
            {loading ? '—' : formatKES(cashMetrics.monthlyNetProfit || 0)}
          </p>
          <p className="text-xs text-[#746C64] font-semibold">
            Income: {formatKES(cashMetrics.monthlyIncome || 0)}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-extrabold uppercase">
            <span>Operating Expenses (MTD)</span>
            <ArrowDownLeft className="w-4 h-4 text-[#B42318]" />
          </div>
          <p className="text-2xl font-black text-[#292521]">
            {loading ? '—' : formatKES(cashMetrics.operatingExpenses || 0)}
          </p>
          <p className="text-xs text-[#746C64] font-semibold">Recorded expenses this month</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-extrabold uppercase">
            <span>Liquidity Ratio</span>
            <Landmark className="w-4 h-4 text-[#79563F]" />
          </div>
          <p className="text-2xl font-black text-[#292521]">
            {loading ? '—' : `${Number(cashMetrics.liquidityRatio || 0)}%`}
          </p>
          <p className="text-xs text-[#79563F] font-semibold">Statutory floor &gt;= 20.0%</p>
        </div>
      </div>

      {/* Cash Flow Chart & Journal Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
          <h3 className="text-md font-bold text-[#292521] border-b border-[#E8E1D8] pb-2 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#79563F]" /> Income vs Expenses Monthly Performance
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={cashFlowTrend}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8E1D8" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#746C64' }} />
                <YAxis tick={{ fontSize: 12, fill: '#746C64' }} />
                <Tooltip formatter={(value) => formatKES(value)} contentStyle={{ borderColor: '#E8E1D8', backgroundColor: '#FFFFFF', color: '#292521' }} />
                <Area type="monotone" dataKey="Income" stroke="#493326" fill="#D7BE9D" fillOpacity={0.35} />
                <Area type="monotone" dataKey="Expenses" stroke="#B42318" fill="#FDECEC" fillOpacity={0.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Ledger Summary Card */}
        <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
          <h3 className="text-md font-bold text-[#292521] border-b border-[#E8E1D8] pb-2 flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#79563F]" /> Recent General Ledger Postings
          </h3>
          {recentJournals.length === 0 ? (
            <p className="text-xs text-[#746C64] py-6 text-center">No journal entries posted yet.</p>
          ) : (
            <div className="space-y-3">
              {recentJournals.map((j) => (
                <div key={j.id} className="p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] space-y-1">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-mono text-[#746C64]">{j.reference || j.id}</span>
                    <span className="text-[11px] text-[#746C64]">{formatDate(j.date)}</span>
                  </div>
                  <p className="text-xs font-bold text-[#292521]">{j.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

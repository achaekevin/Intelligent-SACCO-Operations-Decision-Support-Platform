import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Users, DollarSign, Award, UserCheck, HandCoins } from 'lucide-react';
import { formatKES } from '../../utils/format';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

export default function BranchManagerDashboard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [branchKPIs, setBranchKPIs] = useState({
    branchName: 'Branch Operations',
    branchLocation: '',
    activeMembers: 0,
    totalMembers: 0,
    totalSavings: 0,
    activeLoans: 0,
    recoveryRate: 0,
  });
  const [staffPerformance, setStaffPerformance] = useState([]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const token = localStorage.getItem('accessToken');
        const res = await axios.get(`${API_URL}/dashboard/branch-manager/stats`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = res.data?.data || {};
        if (data.branchKPIs) setBranchKPIs(data.branchKPIs);
        setStaffPerformance(data.staffPerformance || []);
      } catch (err) {
        window.console.error('Failed to load branch stats:', err);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Hero Header */}
      <div className="bg-gradient-to-r from-blue-950 via-cyan-900 to-slate-900 p-6 rounded-2xl text-white shadow-xl flex justify-between items-center border border-cyan-800/40">
        <div>
          <span className="px-3 py-1 bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 text-xs font-bold uppercase rounded-full">
            Branch Operations Control
          </span>
          <h1 className="text-3xl font-extrabold mt-2">{branchKPIs.branchName}</h1>
          <p className="text-cyan-100 text-sm mt-1">
            {branchKPIs.branchLocation
              ? `${branchKPIs.branchLocation} · Live branch metrics and staff directory.`
              : 'Live branch operational metrics and staff directory.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => navigate('/enterprise/approvals')}
            className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs rounded-xl shadow transition"
          >
            Branch Approvals Desk
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-cyan-100 shadow-sm space-y-1">
          <div className="flex justify-between items-center text-xs text-slate-500 font-extrabold uppercase">
            <span>Branch Active Members</span>
            <Users className="w-4 h-4 text-cyan-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loading ? '—' : Number(branchKPIs.activeMembers || 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 font-semibold">
            Total registered: {Number(branchKPIs.totalMembers || 0).toLocaleString()}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-cyan-100 shadow-sm space-y-1">
          <div className="flex justify-between items-center text-xs text-slate-500 font-extrabold uppercase">
            <span>Branch Savings Balance</span>
            <DollarSign className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loading ? '—' : formatKES(branchKPIs.totalSavings || 0)}
          </p>
          <p className="text-xs text-slate-500 font-semibold">Active savings accounts</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-cyan-100 shadow-sm space-y-1">
          <div className="flex justify-between items-center text-xs text-slate-500 font-extrabold uppercase">
            <span>Active Loans</span>
            <HandCoins className="w-4 h-4 text-cyan-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loading ? '—' : Number(branchKPIs.activeLoans || 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 font-semibold">Disbursed facilities</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-cyan-100 shadow-sm space-y-1">
          <div className="flex justify-between items-center text-xs text-slate-500 font-extrabold uppercase">
            <span>Loan Recovery Rate</span>
            <Award className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loading ? '—' : `${Number(branchKPIs.recoveryRate || 0)}%`}
          </p>
          <p className="text-xs text-slate-500 font-semibold">Based on recorded repayments</p>
        </div>
      </div>

      {/* Staff Directory Table */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <h3 className="text-md font-bold text-slate-800 border-b pb-3 flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-cyan-600" /> Branch Staff Directory
        </h3>

        <div className="overflow-x-auto">
          {staffPerformance.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">No staff accounts found.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-extrabold uppercase text-slate-500 bg-slate-50">
                  <th className="p-3">Staff Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm font-semibold text-slate-800">
                {staffPerformance.map((s, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="p-3 font-bold text-slate-900">{s.name}</td>
                    <td className="p-3 text-xs text-slate-600">{s.email}</td>
                    <td className="p-3 text-xs text-slate-500 uppercase">{s.role}</td>
                    <td className="p-3">
                      <span className="px-2.5 py-1 rounded text-xs font-extrabold bg-cyan-100 text-cyan-800">
                        {s.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

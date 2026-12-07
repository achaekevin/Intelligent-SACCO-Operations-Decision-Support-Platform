import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Users, DollarSign, Award, UserCheck, HandCoins } from 'lucide-react';
import { formatKES } from '../../utils/format';
import { ROLE_LABELS } from '../../constants/roles';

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
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border border-[#3A271C]">
        <div>
          <span className="px-3 py-1 bg-[#79563F] text-[#FAF7F1] border border-[#D7BE9D]/40 text-xs font-bold uppercase rounded-full">
            Manager Operations Control
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold mt-2 text-white">{branchKPIs.branchName}</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            {branchKPIs.branchLocation
              ? `${branchKPIs.branchLocation} · Live operational metrics, loan approvals, and staff directory.`
              : 'Live operational metrics, loan approvals, and staff directory.'}
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={() => navigate('/loans')}
            className="px-4 py-2 bg-[#79563F] hover:bg-[#614432] border border-[#D7BE9D]/40 text-[#FAF7F1] font-bold text-xs rounded-xl transition"
          >
            Loan Approvals
          </button>
          <button
            onClick={() => navigate('/enterprise/approvals')}
            className="px-4 py-2 bg-[#FAF7F1] hover:bg-white text-[#493326] font-bold text-xs rounded-xl transition"
          >
            Central Approvals Desk
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-extrabold uppercase">
            <span>Branch Active Members</span>
            <Users className="w-4 h-4 text-[#493326]" />
          </div>
          <p className="text-2xl font-black text-[#292521]">
            {loading ? '—' : Number(branchKPIs.activeMembers || 0).toLocaleString()}
          </p>
          <p className="text-xs text-[#746C64] font-semibold">
            Total registered: {Number(branchKPIs.totalMembers || 0).toLocaleString()}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-extrabold uppercase">
            <span>Branch Savings Balance</span>
            <DollarSign className="w-4 h-4 text-[#79563F]" />
          </div>
          <p className="text-2xl font-black text-[#292521]">
            {loading ? '—' : formatKES(branchKPIs.totalSavings || 0)}
          </p>
          <p className="text-xs text-[#746C64] font-semibold">Active savings accounts</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-extrabold uppercase">
            <span>Active Loans</span>
            <HandCoins className="w-4 h-4 text-[#52677A]" />
          </div>
          <p className="text-2xl font-black text-[#292521]">
            {loading ? '—' : Number(branchKPIs.activeLoans || 0).toLocaleString()}
          </p>
          <p className="text-xs text-[#746C64] font-semibold">Disbursed facilities</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] font-extrabold uppercase">
            <span>Loan Recovery Rate</span>
            <Award className="w-4 h-4 text-[#287A52]" />
          </div>
          <p className="text-2xl font-black text-[#292521]">
            {loading ? '—' : `${Number(branchKPIs.recoveryRate || 0)}%`}
          </p>
          <p className="text-xs text-[#746C64] font-semibold">Based on recorded repayments</p>
        </div>
      </div>

      {/* Staff Directory Table */}
      <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
        <h3 className="text-md font-bold text-[#292521] border-b border-[#E8E1D8] pb-3 flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-[#79563F]" /> Branch Staff Directory
        </h3>

        <div className="overflow-x-auto">
          {staffPerformance.length === 0 ? (
            <p className="text-sm text-[#746C64] py-4 text-center">No staff accounts found.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E1D8] text-xs font-extrabold uppercase text-[#746C64] bg-[#FAF7F1]">
                  <th className="p-3">Staff Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E1D8] text-sm font-semibold text-[#292521]">
                {staffPerformance.map((s, idx) => (
                  <tr key={idx} className="hover:bg-[#FAF7F1]">
                    <td className="p-3 font-bold text-[#292521]">{s.name}</td>
                    <td className="p-3 text-xs text-[#746C64]">{s.email}</td>
                    <td className="p-3 text-xs text-[#746C64]">{ROLE_LABELS[s.role] || s.role}</td>
                    <td className="p-3">
                      <span className="px-2.5 py-1 rounded text-xs font-extrabold bg-[#EAF5EF] text-[#287A52]">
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

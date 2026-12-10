import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import {
  Users, DollarSign, Award, UserCheck, HandCoins,
  Building2, ShieldAlert, MessageSquareWarning, CalendarCheck,
} from 'lucide-react';
import { formatKES } from '../../utils/format';
import { ROLE_LABELS } from '../../constants/roles';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { formatErrorMessage, parseApiError } from '../../utils/apiError';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

export default function BranchManagerDashboard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [branchKPIs, setBranchKPIs] = useState({
    branchName: 'Manager Operations Control',
    branchLocation: '',
    activeMembers: 0,
    totalMembers: 0,
    totalSavings: 0,
    activeLoans: 0,
    recoveryRate: 0,
  });
  const [staffPerformance, setStaffPerformance] = useState([]);
  const [overview, setOverview] = useState({
    branchPerformance: [],
    dailySummary: { depositsToday: 0, withdrawalsToday: 0, disbursementsToday: 0, repaymentsToday: 0, newMembersToday: 0 },
    staffActivity: [],
    operationalRisks: { pendingApprovalsCount: 0, openTicketsCount: 0, highValueQueueCount: 0, loansWithOverdueInstallments: 0 },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const token = localStorage.getItem('accessToken');
      const headers = { Authorization: `Bearer ${token}` };
      const [dashRes, opsRes] = await Promise.all([
        axios.get(`${API_URL}/dashboard/branch-manager/stats`, { headers }),
        axios.get(`${API_URL}/operations/manager-overview`, { headers }).catch(() => ({ data: { data: null } })),
      ]);
      const data = dashRes.data?.data || {};
      if (data.branchKPIs) setBranchKPIs(data.branchKPIs);
      setStaffPerformance(data.staffPerformance || []);
      if (opsRes.data?.data) setOverview(opsRes.data.data);
    } catch (err) {
      const parsed = parseApiError(err);
      setLoadError(parsed);
      toast.error(formatErrorMessage(parsed, 'Failed to load branch operational stats'), { toastId: 'manager-dash-err' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">{branchKPIs.branchName}</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            {branchKPIs.branchLocation
              ? `${branchKPIs.branchLocation} · Live operational metrics, loan approvals, and staff directory.`
              : 'Live operational metrics, loan approvals, and staff directory.'}
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={() => navigate('/loans')}
            className="px-4 py-2 bg-[#79563F] hover:bg-[#614432] border border-[#D7BE9D]/40 text-[#FAF7F1] font-semibold text-xs rounded-xl transition-colors"
          >
            Loan Approvals
          </button>
          <button
            onClick={() => navigate('/enterprise/approvals')}
            className="px-4 py-2 bg-[#FAF7F1] hover:bg-white text-[#493326] font-semibold text-xs rounded-xl transition-colors"
          >
            Central Approvals Desk
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadData} />}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase tracking-wide">
            <span>Branch Active Members</span>
            <Users className="w-4 h-4 text-[#493326] dark:text-[#D7BE9D]" />
          </div>
          <p className="text-2xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">
            {loading ? '—' : Number(branchKPIs.activeMembers || 0).toLocaleString()}
          </p>
          <p className="text-xs text-[#746C64] dark:text-ink-300 font-medium tabular-nums">
            Total registered: {Number(branchKPIs.totalMembers || 0).toLocaleString()}
          </p>
        </div>

        <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase tracking-wide">
            <span>Branch Savings Balance</span>
            <DollarSign className="w-4 h-4 text-[#79563F] dark:text-[#D7BE9D]" />
          </div>
          <p className="text-2xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">
            {loading ? '—' : formatKES(branchKPIs.totalSavings || 0)}
          </p>
          <p className="text-xs text-[#746C64] dark:text-ink-300 font-medium">Active savings accounts</p>
        </div>

        <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase tracking-wide">
            <span>Active Loans</span>
            <HandCoins className="w-4 h-4 text-[#52677A] dark:text-[#93B4D1]" />
          </div>
          <p className="text-2xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">
            {loading ? '—' : Number(branchKPIs.activeLoans || 0).toLocaleString()}
          </p>
          <p className="text-xs text-[#746C64] dark:text-ink-300 font-medium">Disbursed facilities</p>
        </div>

        <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-1">
          <div className="flex justify-between items-center text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase tracking-wide">
            <span>Loan Recovery Rate</span>
            <Award className="w-4 h-4 text-[#287A52] dark:text-[#4ADE80]" />
          </div>
          <p className="text-2xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">
            {loading ? '—' : `${Number(branchKPIs.recoveryRate || 0)}%`}
          </p>
          <p className="text-xs text-[#746C64] dark:text-ink-300 font-medium">Based on recorded repayments</p>
        </div>
      </div>

      {/* Operational Risk & Daily Summary Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
          <div className="flex justify-between items-center border-b border-[#E8E1D8] dark:border-ink-700 pb-3">
            <h3 className="text-base font-bold text-[#292521] dark:text-ivory flex items-center gap-2">
              <CalendarCheck className="w-5 h-5 text-[#79563F] dark:text-[#D7BE9D]" /> Daily Operational Summary
            </h3>
            <span className="text-xs font-mono text-[#746C64] dark:text-ink-300">{overview.dailySummary?.date || 'Today'}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
            <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700">
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold">Deposits Today</p>
              <p className="text-base font-display font-bold text-[#292521] dark:text-ivory mt-1 tabular-nums">{formatKES(overview.dailySummary?.depositsToday || 0)}</p>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700">
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold">Withdrawals Today</p>
              <p className="text-base font-display font-bold text-[#292521] dark:text-ivory mt-1 tabular-nums">{formatKES(overview.dailySummary?.withdrawalsToday || 0)}</p>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700">
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold">Loan Repayments</p>
              <p className="text-base font-display font-bold text-[#292521] dark:text-ivory mt-1 tabular-nums">{formatKES(overview.dailySummary?.repaymentsToday || 0)}</p>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700">
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold">Disbursements</p>
              <p className="text-base font-display font-bold text-[#292521] dark:text-ivory mt-1 tabular-nums">{formatKES(overview.dailySummary?.disbursementsToday || 0)}</p>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700">
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold">New Members</p>
              <p className="text-base font-display font-bold text-[#292521] dark:text-ivory mt-1 tabular-nums">{Number(overview.dailySummary?.newMembersToday || 0)}</p>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
          <div className="flex justify-between items-center border-b border-[#E8E1D8] dark:border-ink-700 pb-3">
            <h3 className="text-base font-bold text-[#292521] dark:text-ivory flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-[#B42318] dark:text-[#F87171]" /> Operational Risk &amp; Action Queue
            </h3>
            <button onClick={() => navigate('/operations/complaints')} className="text-xs font-semibold text-[#79563F] dark:text-[#D7BE9D] hover:underline">
              Open Escalations Desk &rarr;
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <button onClick={() => navigate('/enterprise/approvals')} className="p-3 text-left rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 hover:border-[#79563F] dark:hover:border-[#D7BE9D] transition-colors">
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold">Pending Authorizations</p>
              <p className="text-xl font-display font-bold text-[#292521] dark:text-ivory mt-1 tabular-nums">{overview.operationalRisks?.pendingApprovalsCount || 0}</p>
            </button>
            <button onClick={() => navigate('/operations/complaints')} className="p-3 text-left rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 hover:border-[#79563F] dark:hover:border-[#D7BE9D] transition-colors">
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold flex items-center gap-1"><MessageSquareWarning className="w-3.5 h-3.5" /> Open Complaints</p>
              <p className="text-xl font-display font-bold text-[#292521] dark:text-ivory mt-1 tabular-nums">{overview.operationalRisks?.openTicketsCount || 0}</p>
            </button>
            <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700">
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold">High-Value / Reversal Queue</p>
              <p className="text-xl font-display font-bold text-[#292521] dark:text-ivory mt-1 tabular-nums">{overview.operationalRisks?.highValueQueueCount || 0}</p>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700">
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold">Overdue Loan Facilities</p>
              <p className="text-xl font-display font-bold text-[#B42318] dark:text-[#FCA5A5] mt-1 tabular-nums">{overview.operationalRisks?.loansWithOverdueInstallments || 0}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Branch Performance Comparison */}
      <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
        <h3 className="text-base font-bold text-[#292521] dark:text-ivory border-b border-[#E8E1D8] dark:border-ink-700 pb-3 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-[#79563F] dark:text-[#D7BE9D]" /> Branch-Level Performance Comparison
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse tabular-nums">
            <thead>
              <tr className="border-b border-[#E8E1D8] dark:border-ink-700 text-xs font-semibold uppercase tracking-wide text-[#746C64] dark:text-ink-300 bg-[#FAF7F1] dark:bg-ink-700/40">
                <th className="p-3">Branch</th>
                <th className="p-3">Manager</th>
                <th className="p-3">Members</th>
                <th className="p-3">Savings Pool</th>
                <th className="p-3">Outstanding Loans</th>
                <th className="p-3">Defaulted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700 text-sm text-[#292521] dark:text-ink-100">
              {(overview.branchPerformance || []).length === 0 ? (
                <tr><td colSpan="6" className="p-4 text-center text-[#746C64] dark:text-ink-300">No branch performance data available.</td></tr>
              ) : overview.branchPerformance.map((b) => (
                <tr key={b.id} className="hover:bg-[#FAF7F1] dark:hover:bg-ink-700/40">
                  <td className="p-3 font-semibold">{b.name} <span className="text-xs font-mono text-[#746C64] dark:text-ink-300">({b.code})</span></td>
                  <td className="p-3 text-xs text-[#746C64] dark:text-ink-300">{b.manager_name || 'Assigned Manager'}</td>
                  <td className="p-3 font-semibold">{b.totalMembers}</td>
                  <td className="p-3 font-semibold">{formatKES(b.totalSavings)}</td>
                  <td className="p-3 font-semibold">{formatKES(b.outstandingLoans)}</td>
                  <td className="p-3 font-bold text-[#B42318] dark:text-[#FCA5A5]">{b.defaultedLoans}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Staff Directory & Activity Table */}
      <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
        <h3 className="text-base font-bold text-[#292521] dark:text-ivory border-b border-[#E8E1D8] dark:border-ink-700 pb-3 flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-[#79563F] dark:text-[#D7BE9D]" /> Staff Directory &amp; Activity Monitoring
        </h3>

        <div className="overflow-x-auto">
          {(overview.staffActivity?.length ? overview.staffActivity : staffPerformance).length === 0 ? (
            <p className="text-sm text-[#746C64] dark:text-ink-300 py-4 text-center">No staff accounts found.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E1D8] dark:border-ink-700 text-xs font-semibold uppercase tracking-wide text-[#746C64] dark:text-ink-300 bg-[#FAF7F1] dark:bg-ink-700/40">
                  <th className="p-3">Staff Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">7-Day Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700 text-sm font-medium text-[#292521] dark:text-ink-100">
                {(overview.staffActivity?.length ? overview.staffActivity : staffPerformance).map((s, idx) => (
                  <tr key={s.id || idx} className="hover:bg-[#FAF7F1] dark:hover:bg-ink-700/40">
                    <td className="p-3 font-semibold text-[#292521] dark:text-ivory">{s.name || `${s.first_name || ''} ${s.last_name || ''}`.trim()}</td>
                    <td className="p-3 text-xs text-[#746C64] dark:text-ink-300">{s.email}</td>
                    <td className="p-3 text-xs text-[#746C64] dark:text-ink-300">{ROLE_LABELS[s.role] || s.role}</td>
                    <td className="p-3">
                      <span className="px-2.5 py-1 rounded text-xs font-semibold bg-[#EAF5EF] dark:bg-[#287A52]/25 text-[#287A52] dark:text-[#4ADE80]">
                        {s.actionsLast7Days !== undefined ? `${s.actionsLast7Days} logged actions` : (s.status || 'ACTIVE')}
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

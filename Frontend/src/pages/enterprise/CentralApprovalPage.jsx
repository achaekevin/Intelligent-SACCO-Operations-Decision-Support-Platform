import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import { CheckCircle2, XCircle, RotateCcw, ShieldAlert, ExternalLink } from 'lucide-react';
import { formatKES, formatDateTime } from '../../utils/format';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { formatErrorMessage, parseApiError } from '../../utils/apiError';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } });

const CATEGORIES = [
  { key: 'ALL', label: 'All Requests' },
  { key: 'LOAN_APPROVAL', label: 'Loan Approvals' },
  { key: 'HIGH_VALUE_WITHDRAWAL', label: 'High-Value Withdrawals' },
  { key: 'LOAN_RESTRUCTURE', label: 'Loan Restructures' },
  { key: 'TRANSACTION_REVERSAL', label: 'Reversals' },
  { key: 'PERIOD_CLOSE', label: 'Period Close' },
];

export default function CentralApprovalPage() {
  const navigate = useNavigate();
  const [approvals, setApprovals] = useState([]);
  const [activeTab, setActiveTab] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [selectedItem, setSelectedItem] = useState(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const loadApprovals = useCallback(async () => {
    setLoadError(null);
    try {
      const params = new window.URLSearchParams();
      if (statusFilter !== 'ALL') params.set('decision', statusFilter);
      if (activeTab !== 'ALL') params.set('requestType', activeTab);
      const res = await axios.get(`${API_URL}/operations/approvals?${params.toString()}`, authHeader());
      const rows = res.data?.data || [];
      setApprovals(rows);
      setSelectedItem((prev) => (prev ? rows.find((r) => r.id === prev.id) || null : null));
    } catch (err) {
      setLoadError(parseApiError(err));
      setApprovals([]);
    }
  }, [activeTab, statusFilter]);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  const handleDecide = async (decision) => {
    if (!selectedItem || submitting) return;
    setSubmitting(true);
    try {
      await axios.post(
        `${API_URL}/operations/approvals/${selectedItem.id}/decide`,
        { decision, decisionNotes: notes || `${decision} via Manager Approval Desk` },
        authHeader()
      );
      toast.success(`Request ${selectedItem.reference_no} ${decision.toLowerCase()}.`);
      setNotes('');
      setSelectedItem(null);
      loadApprovals();
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Maker-Checker enforcement blocked this action'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadApprovals} />}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex flex-col sm:flex-row justify-between sm:items-center gap-4 border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Central Approval Center</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            Review and authorize loans, high-value withdrawals, restructures, and reversals (maker cannot self-approve).
          </p>
        </div>
        <div className="bg-[#3A281E] border border-[#D7BE9D]/30 px-4 py-2 rounded-xl text-right shrink-0">
          <p className="text-xs text-[#D7BE9D] uppercase font-semibold">Queue Count</p>
          <p className="text-2xl font-display font-bold text-[#FAF7F1] tabular-nums">{approvals.length} Items</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 justify-between items-center border-b border-[#E8E1D8] dark:border-ink-700 pb-3">
        <div className="flex gap-2 overflow-x-auto">
          {CATEGORIES.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === tab.key
                  ? 'bg-[#493326] text-white'
                  : 'bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 text-[#292521] dark:text-ink-200 hover:bg-[#FAF7F1] dark:hover:bg-ink-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-800 text-[#292521] dark:text-ivory rounded-xl text-xs font-semibold"
        >
          <option value="PENDING">Pending Decision</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="ALL">All Decisions</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {approvals.length === 0 ? (
            <div className="bg-white dark:bg-ink-800 p-10 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 text-center text-[#746C64] dark:text-ink-300">
              No approval requests match the selected filter.
            </div>
          ) : approvals.map((item) => (
            <div
              key={item.id}
              onClick={() => setSelectedItem(item)}
              className={`p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 bg-white dark:bg-ink-800 shadow-card hover:border-[#79563F] dark:hover:border-[#D7BE9D] cursor-pointer transition-colors ${
                selectedItem?.id === item.id ? 'ring-2 ring-[#79563F] border-[#493326] dark:border-[#D7BE9D] bg-[#FAF7F1] dark:bg-ink-900/60' : ''
              }`}
            >
              <div className="flex justify-between items-start mb-2">
                <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-[#F1ECE4] dark:bg-ink-700 text-[#493326] dark:text-[#D7BE9D] uppercase">
                  {item.request_type}
                </span>
                <span className="text-xs text-[#746C64] dark:text-ink-300 font-mono">{item.reference_no || item.id.slice(0, 8)}</span>
              </div>

              <h3 className="text-lg font-bold text-[#292521] dark:text-ivory">{item.title}</h3>
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-medium mt-0.5">
                Initiated by: <span className="font-semibold text-[#292521] dark:text-ink-100">{item.maker_name || 'Staff'}</span> ({item.maker_role || 'initiator'}) · {formatDateTime(item.created_at)}
              </p>

              <div className="flex justify-between items-center mt-4 pt-3 border-t border-[#E8E1D8] dark:border-ink-700">
                <span className="text-xs font-semibold uppercase text-[#79563F] dark:text-[#D7BE9D]">{item.decision}</span>
                {parseFloat(item.amount || 0) > 0 && (
                  <span className="text-base font-bold text-[#292521] dark:text-ivory tabular-nums">{formatKES(item.amount)}</span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-5 h-fit">
          {!selectedItem ? (
            <div className="text-center text-[#746C64] dark:text-ink-300 py-8 text-sm">
              Select a request from the queue to inspect details and record your decision.
            </div>
          ) : (
            <>
              <div className="border-b border-[#E8E1D8] dark:border-ink-700 pb-4">
                <span className="text-xs font-bold text-[#79563F] dark:text-[#D7BE9D] uppercase">{selectedItem.request_type}</span>
                <h3 className="text-xl font-bold text-[#292521] dark:text-ivory mt-1">{selectedItem.title}</h3>
                <p className="text-xs text-[#746C64] dark:text-ink-300 font-mono">Ref: {selectedItem.reference_no}</p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#746C64] dark:text-ink-300">Maker:</span>
                  <span className="font-semibold text-[#292521] dark:text-ivory">{selectedItem.maker_name} ({selectedItem.maker_role})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#746C64] dark:text-ink-300">Amount:</span>
                  <span className="font-semibold text-[#292521] dark:text-ivory tabular-nums">{formatKES(selectedItem.amount || 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#746C64] dark:text-ink-300">Decision Status:</span>
                  <span className="font-semibold text-[#292521] dark:text-ivory">{selectedItem.decision}</span>
                </div>
                {(() => {
                  let meta = {};
                  try {
                    meta = typeof selectedItem.metadata === 'string'
                      ? JSON.parse(selectedItem.metadata)
                      : (selectedItem.metadata || {});
                  } catch {
                    meta = {};
                  }
                  if (!meta || (!meta.nationalId && !meta.kraPin && !meta.productName && !meta.memberNumber)) return null;
                  return (
                    <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 space-y-1">
                      {meta.memberNumber && (
                        <p className="text-[#292521] dark:text-ivory">
                          Member: <strong>{meta.memberName || selectedItem.maker_name}</strong> ({meta.memberNumber})
                        </p>
                      )}
                      {meta.productName && (
                        <p className="text-[#746C64] dark:text-ink-300">
                          Product: <strong>{meta.productName}</strong>{meta.termMonths ? ` · ${meta.termMonths} months` : ''}
                        </p>
                      )}
                      {(meta.nationalId || meta.kraPin) && (
                        <p className="font-mono text-[#493326] dark:text-[#D7BE9D]">
                          {meta.nationalId ? `ID: ${meta.nationalId}` : ''}
                          {meta.nationalId && meta.kraPin ? ' · ' : ''}
                          {meta.kraPin ? `KRA: ${meta.kraPin}` : ''}
                        </p>
                      )}
                    </div>
                  );
                })()}
                {selectedItem.request_type === 'LOAN_APPROVAL' && selectedItem.entity_id && (
                  <button
                    type="button"
                    onClick={() => navigate(`/loans/${selectedItem.entity_id}`)}
                    className="w-full mt-2 px-3 py-2 rounded-xl border border-[#E8E1D8] bg-[#FAF7F1] hover:border-[#79563F] text-[#493326] font-semibold text-xs flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink size={13} /> Open Loan &amp; Uploaded ID/KRA Docs
                  </button>
                )}
                {selectedItem.reason && (
                  <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 text-[#292521] dark:text-ink-100 mt-2">
                    <p className="font-semibold text-[11px] uppercase text-[#746C64] dark:text-ink-300 mb-1">Justification / Notes</p>
                    {selectedItem.reason}
                  </div>
                )}
              </div>

              {selectedItem.decision === 'PENDING' ? (
                <div className="space-y-3 pt-2 border-t border-[#E8E1D8] dark:border-ink-700">
                  <div className="p-2.5 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 text-[11px] text-[#7A4B00] dark:text-[#FCD34D] flex gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>Maker-Checker enforced: You cannot authorize your own submitted request.</span>
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Enter authorization / rejection notes..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 text-[#292521] dark:text-ivory rounded-xl text-xs outline-none focus:ring-2 focus:ring-[#79563F]"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      disabled={submitting}
                      onClick={() => handleDecide('APPROVED')}
                      className="px-3 py-2 rounded-xl bg-[#287A52] hover:bg-[#1E5F40] text-white font-semibold text-xs flex items-center justify-center gap-1 transition-colors"
                    >
                      <CheckCircle2 size={14} /> Approve
                    </button>
                    <button
                      disabled={submitting}
                      onClick={() => handleDecide('RETURNED')}
                      className="px-3 py-2 rounded-xl bg-[#B7791F] hover:bg-[#975A16] text-white font-semibold text-xs flex items-center justify-center gap-1 transition-colors"
                    >
                      <RotateCcw size={14} /> Return
                    </button>
                    <button
                      disabled={submitting}
                      onClick={() => handleDecide('REJECTED')}
                      className="px-3 py-2 rounded-xl bg-[#B42318] hover:bg-[#8E1B12] text-white font-semibold text-xs flex items-center justify-center gap-1 transition-colors"
                    >
                      <XCircle size={14} /> Reject
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 text-xs text-[#292521] dark:text-ink-200">
                  Decided by <span className="font-semibold">{selectedItem.checker_name || 'Checker'}</span> on {formatDateTime(selectedItem.decided_at)}.
                  {selectedItem.decision_notes && <p className="mt-1 text-[#746C64] dark:text-ink-300">&ldquo;{selectedItem.decision_notes}&rdquo;</p>}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

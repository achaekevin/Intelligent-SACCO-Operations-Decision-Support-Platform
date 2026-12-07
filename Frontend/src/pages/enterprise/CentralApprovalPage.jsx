import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { toast } from 'react-toastify';
import { CheckSquare, CheckCircle2, XCircle, RotateCcw, ShieldAlert } from 'lucide-react';
import { formatKES, formatDateTime } from '../../utils/format';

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
  const [approvals, setApprovals] = useState([]);
  const [activeTab, setActiveTab] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [selectedItem, setSelectedItem] = useState(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadApprovals = async () => {
    try {
      const params = new window.URLSearchParams();
      if (statusFilter !== 'ALL') params.set('decision', statusFilter);
      if (activeTab !== 'ALL') params.set('requestType', activeTab);
      const res = await axios.get(`${API_URL}/operations/approvals?${params.toString()}`, authHeader());
      const rows = res.data?.data || [];
      setApprovals(rows);
      if (selectedItem) {
        const refreshed = rows.find((r) => r.id === selectedItem.id);
        setSelectedItem(refreshed || null);
      }
    } catch {
      setApprovals([]);
    }
  };

  useEffect(() => {
    loadApprovals();
  }, [activeTab, statusFilter]);

  const handleDecide = async (decision) => {
    if (!selectedItem) return;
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
      toast.error(err.response?.data?.message || 'Maker-Checker enforcement blocked this action');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex flex-col sm:flex-row justify-between sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#D7BE9D] font-semibold mb-1 text-sm uppercase">
            <CheckSquare className="w-4 h-4" /> Dual-Control Maker-Checker Desk
          </div>
          <h1 className="text-3xl font-extrabold">Central Approval Center</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            Review and authorize loans, high-value withdrawals, restructures, and reversals (maker cannot self-approve).
          </p>
        </div>
        <div className="bg-[#3A281E] border border-[#D7BE9D]/30 px-4 py-2 rounded-xl text-right">
          <p className="text-xs text-[#D7BE9D] uppercase font-semibold">Queue Count</p>
          <p className="text-2xl font-black text-[#FAF7F1]">{approvals.length} Items</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 justify-between items-center border-b pb-3">
        <div className="flex gap-2 overflow-x-auto">
          {CATEGORIES.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap ${
                activeTab === tab.key
                  ? 'bg-[#493326] text-white shadow-sm'
                  : 'bg-white border border-[#E8E1D8] text-[#292521] hover:bg-[#FAF7F1]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 border border-[#E8E1D8] bg-white rounded-xl text-xs font-bold"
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
            <div className="bg-white p-10 rounded-2xl border border-[#E8E1D8] text-center text-[#746C64]">
              No approval requests match the selected filter.
            </div>
          ) : approvals.map((item) => (
            <div
              key={item.id}
              onClick={() => setSelectedItem(item)}
              className={`p-5 rounded-2xl border border-[#E8E1D8] bg-white shadow-card hover:border-[#79563F] cursor-pointer transition ${
                selectedItem?.id === item.id ? 'ring-2 ring-[#79563F] border-[#493326] bg-[#FAF7F1]' : ''
              }`}
            >
              <div className="flex justify-between items-start mb-2">
                <span className="px-2.5 py-0.5 rounded text-xs font-black bg-[#F1ECE4] text-[#493326] uppercase">
                  {item.request_type}
                </span>
                <span className="text-xs text-[#746C64] font-mono">{item.reference_no || item.id.slice(0, 8)}</span>
              </div>

              <h3 className="text-lg font-bold text-[#292521]">{item.title}</h3>
              <p className="text-xs text-[#746C64] font-medium mt-0.5">
                Initiated by: <span className="font-bold">{item.maker_name || 'Staff'}</span> ({item.maker_role || 'initiator'}) · {formatDateTime(item.created_at)}
              </p>

              <div className="flex justify-between items-center mt-4 pt-3 border-t border-[#E8E1D8]">
                <span className="text-xs font-bold uppercase text-[#79563F]">{item.decision}</span>
                {parseFloat(item.amount || 0) > 0 && (
                  <span className="text-md font-extrabold text-[#292521]">{formatKES(item.amount)}</span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-5 h-fit">
          {!selectedItem ? (
            <div className="text-center text-[#746C64] py-8 text-sm">
              Select a request from the queue to inspect details and record your decision.
            </div>
          ) : (
            <>
              <div className="border-b pb-4">
                <span className="text-xs font-bold text-[#79563F] uppercase">{selectedItem.request_type}</span>
                <h3 className="text-xl font-black text-[#292521] mt-1">{selectedItem.title}</h3>
                <p className="text-xs text-[#746C64]">Ref: {selectedItem.reference_no}</p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#746C64]">Maker:</span>
                  <span className="font-bold">{selectedItem.maker_name} ({selectedItem.maker_role})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#746C64]">Amount:</span>
                  <span className="font-bold">{formatKES(selectedItem.amount || 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#746C64]">Decision Status:</span>
                  <span className="font-bold">{selectedItem.decision}</span>
                </div>
                {selectedItem.reason && (
                  <div className="p-3 rounded-xl bg-[#FAF7F1] border text-[#292521] mt-2">
                    <p className="font-bold text-[11px] uppercase text-[#746C64] mb-1">Justification / Notes</p>
                    {selectedItem.reason}
                  </div>
                )}
              </div>

              {selectedItem.decision === 'PENDING' ? (
                <div className="space-y-3 pt-2 border-t">
                  <div className="p-2.5 rounded-xl bg-[#FEF6EB] border border-[#F2D3A0] text-[11px] text-[#7A4B00] flex gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>Maker-Checker enforced: You cannot authorize your own submitted request.</span>
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Enter authorization / rejection notes..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 border rounded-xl text-xs"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      disabled={submitting}
                      onClick={() => handleDecide('APPROVED')}
                      className="px-3 py-2 rounded-xl bg-[#287A52] hover:bg-[#1E5F40] text-white font-bold text-xs flex items-center justify-center gap-1"
                    >
                      <CheckCircle2 size={14} /> Approve
                    </button>
                    <button
                      disabled={submitting}
                      onClick={() => handleDecide('RETURNED')}
                      className="px-3 py-2 rounded-xl bg-[#B7791F] hover:bg-[#975A16] text-white font-bold text-xs flex items-center justify-center gap-1"
                    >
                      <RotateCcw size={14} /> Return
                    </button>
                    <button
                      disabled={submitting}
                      onClick={() => handleDecide('REJECTED')}
                      className="px-3 py-2 rounded-xl bg-[#B42318] hover:bg-[#8E1B12] text-white font-bold text-xs flex items-center justify-center gap-1"
                    >
                      <XCircle size={14} /> Reject
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-[#FAF7F1] border text-xs">
                  Decided by <span className="font-bold">{selectedItem.checker_name || 'Checker'}</span> on {formatDateTime(selectedItem.decided_at)}.
                  {selectedItem.decision_notes && <p className="mt-1 italic">&ldquo;{selectedItem.decision_notes}&rdquo;</p>}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { ShieldAlert, AlertOctagon, Lock, Eye, CheckCircle, RefreshCw } from 'lucide-react';
import { fetchFraudFlags } from '../../services/enterpriseApi';

export default function FraudMonitoringPage() {
  const [flags, setFlags] = useState([]);

  useEffect(() => {
    fetchFraudFlags().then((data) => setFlags(data || []));
  }, []);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2 text-[#D7BE9D] font-semibold mb-1 text-sm uppercase">
            <ShieldAlert className="w-4 h-4" /> Anomaly & Financial Crime Scanner
          </div>
          <h1 className="text-3xl font-extrabold">Fraud Detection & Anomaly Rules Engine</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            Real-time automated flagging for duplicate IDs, self-approvals, unusual withdrawals, and off-hour activity.
          </p>
        </div>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
        <h2 className="text-lg font-bold text-[#292521] border-b border-[#E8E1D8] pb-3 flex items-center gap-2">
          <AlertOctagon className="w-5 h-5 text-danger" /> Detected Anomaly Alerts
        </h2>

        <div className="space-y-4">
          {flags.length === 0 ? (
            <p className="text-sm text-[#746C64] py-6 text-center">
              No fraud or security anomaly events detected.
            </p>
          ) : (
            flags.map((f) => (
            <div key={f.id} className="p-4 rounded-xl border border-[#B42318]/25 bg-danger-light/40 space-y-2">
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded text-xs font-black bg-danger text-white uppercase">
                    {f.riskScore} RISK
                  </span>
                  <span className="text-xs text-[#746C64] font-mono">ID: {f.id}</span>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-[#493326] text-white">
                  {f.status}
                </span>
              </div>

              <h3 className="text-md font-extrabold text-[#292521] mt-1">{f.ruleName}</h3>
              <p className="text-xs text-[#746C64] font-medium">{f.details}</p>
              <div className="flex justify-between items-center text-xs text-[#746C64] font-mono mt-2 pt-2 border-t border-[#E8E1D8]">
                <span>Triggered By: {f.triggeredBy}</span>
                <span>{new Date(f.timestamp).toLocaleString()}</span>
              </div>
            </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

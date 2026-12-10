import React, { useState, useEffect, useCallback } from 'react';
import { AlertOctagon } from 'lucide-react';
import { fetchFraudFlags } from '../../services/enterpriseApi';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { parseApiError } from '../../utils/apiError';

export default function FraudMonitoringPage() {
  const [flags, setFlags] = useState([]);
  const [loadError, setLoadError] = useState(null);

  const loadFlags = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await fetchFraudFlags();
      setFlags(data || []);
    } catch (err) {
      setLoadError(parseApiError(err));
    }
  }, []);

  useEffect(() => {
    loadFlags();
  }, [loadFlags]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadFlags} />}
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Fraud Detection &amp; Anomaly Rules Engine</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            Automated flagging for duplicate IDs, self-approvals, unusual withdrawals, and off-hour activity.
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
        <h2 className="text-lg font-bold text-[#292521] dark:text-ivory border-b border-[#E8E1D8] dark:border-ink-700 pb-3 flex items-center gap-2">
          <AlertOctagon className="w-5 h-5 text-danger" /> Detected Anomaly Alerts
        </h2>

        <div className="space-y-4">
          {flags.length === 0 ? (
            <p className="text-sm text-[#746C64] dark:text-ink-300 py-6 text-center">
              No fraud or security anomaly events detected.
            </p>
          ) : (
            flags.map((f) => (
            <div key={f.id} className="p-4 rounded-xl border border-[#E8E1D8] dark:border-ink-700 bg-[#FAF7F1] dark:bg-ink-900/60 space-y-2">
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-danger text-white uppercase">
                    {f.riskScore} RISK
                  </span>
                  <span className="text-xs text-[#746C64] dark:text-ink-300 font-mono">ID: {f.id}</span>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#493326] text-white">
                  {f.status}
                </span>
              </div>

              <h3 className="text-base font-bold text-[#292521] dark:text-ivory mt-1">{f.ruleName}</h3>
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-medium">{f.details}</p>
              <div className="flex justify-between items-center text-xs text-[#746C64] dark:text-ink-300 font-mono mt-2 pt-2 border-t border-[#E8E1D8] dark:border-ink-700">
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

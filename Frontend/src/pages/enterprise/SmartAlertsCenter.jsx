import React, { useState, useEffect, useCallback } from 'react';
import { toast } from 'react-toastify';
import { CheckCircle2 } from 'lucide-react';
import { fetchSmartAlerts, resolveSmartAlert } from '../../services/enterpriseApi';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { formatErrorMessage, parseApiError } from '../../utils/apiError';

export default function SmartAlertsCenter() {
  const [alerts, setAlerts] = useState([]);
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [loadError, setLoadError] = useState(null);

  const loadAlerts = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await fetchSmartAlerts();
      setAlerts(data || []);
    } catch (err) {
      setLoadError(parseApiError(err));
    }
  }, []);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleResolve = async (id) => {
    try {
      await resolveSmartAlert(id, 'Staff reviewed and took corrective action');
      toast.success('Alert resolved');
      loadAlerts();
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to resolve alert'));
    }
  };

  const filtered = severityFilter === 'ALL' ? alerts : alerts.filter((a) => a.severity === severityFilter);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadAlerts} />}
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Smart Alerts &amp; Early Risk Warning Center</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            Automated scanning to flag early default risks, savings declines, and policy breaches before escalation.
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 border-b border-[#E8E1D8] dark:border-ink-700 pb-3">
        {['ALL', 'CRITICAL', 'WARNING', 'INFO'].map((sev) => (
          <button
            key={sev}
            onClick={() => setSeverityFilter(sev)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
              severityFilter === sev
                ? 'bg-[#493326] text-white'
                : 'bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 text-[#292521] dark:text-ink-200 hover:bg-[#FAF7F1] dark:hover:bg-ink-700'
            }`}
          >
            {sev}
          </button>
        ))}
      </div>

      {/* Alerts Feed */}
      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="p-8 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 bg-white dark:bg-ink-800 text-center text-sm text-[#746C64] dark:text-ink-300">
            No active risk alerts detected.
          </div>
        ) : (
          filtered.map((alt) => (
          <div
            key={alt.id}
            className="p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 bg-white dark:bg-ink-800 shadow-card flex flex-col md:flex-row justify-between items-start md:items-center gap-4"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded text-xs font-semibold uppercase ${
                    alt.severity === 'CRITICAL'
                      ? 'bg-danger-light text-danger'
                      : alt.severity === 'WARNING'
                      ? 'bg-warning-light text-warning'
                      : 'bg-info-light text-info'
                  }`}
                >
                  {alt.severity}
                </span>
                <span className="text-xs text-[#746C64] dark:text-ink-300 font-medium tabular-nums">
                  {new Date(alt.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <h3 className="text-lg font-bold text-[#292521] dark:text-ivory">{alt.title}</h3>
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-medium">{alt.details}</p>
              <p className="text-xs text-[#746C64] dark:text-ink-300 mt-1">
                <span className="font-semibold text-[#292521] dark:text-ink-100">Suggested Action:</span> {alt.suggestedAction}
              </p>
            </div>

            <div className="flex items-center gap-3">
              {alt.status === 'RESOLVED' ? (
                <span className="px-3 py-1 bg-success-light text-success rounded-full text-xs font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> RESOLVED
                </span>
              ) : (
                <button
                  onClick={() => handleResolve(alt.id)}
                  className="px-4 py-2 bg-[#493326] hover:bg-[#5E4232] text-white font-semibold text-xs rounded-xl transition-colors"
                >
                  Take Action / Resolve
                </button>
              )}
            </div>
          </div>
          ))
        )}
      </div>
    </div>
  );
}

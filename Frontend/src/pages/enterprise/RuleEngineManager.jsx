import React, { useState, useEffect, useCallback } from 'react';
import { Sliders, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { fetchRules, fetchComplianceSummary } from '../../services/enterpriseApi';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { parseApiError } from '../../utils/apiError';

export default function RuleEngineManager() {
  const [rules, setRules] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const loadRules = useCallback(async () => {
    setLoadError(null);
    try {
      const [rulesData, summaryData] = await Promise.all([
        fetchRules(),
        fetchComplianceSummary(),
      ]);
      setRules(rulesData || []);
      setSummary(summaryData || null);
    } catch (err) {
      setLoadError(parseApiError(err));
    }
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadRules} />}
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Rule Engine &amp; Compliance Dashboard</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            Define and configure SACCO credit and compliance rules from policy settings.
          </p>
        </div>
      </div>

      {/* Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card flex items-center gap-4">
            <div className="p-3 bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 text-[#493326] dark:text-[#D7BE9D] rounded-xl">
              <Sliders className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">Active Policy Rules</p>
              <p className="text-2xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">{summary.activeRulesCount} / {summary.totalRulesCount}</p>
            </div>
          </div>

          <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card flex items-center gap-4">
            <div className="p-3 bg-success-light text-success rounded-xl">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">Policy Compliance Rate</p>
              <p className="text-2xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">{Number(summary.complianceRate ?? 0).toFixed(1)}%</p>
            </div>
          </div>

          <div className="bg-white dark:bg-ink-800 p-5 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card flex items-center gap-4">
            <div className="p-3 bg-warning-light text-warning rounded-xl">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">Prevented Violations</p>
              <p className="text-2xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">{summary.recentViolationsCount}</p>
            </div>
          </div>
        </div>
      )}

      {/* Main Policy Rules Table */}
      <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
        <h2 className="text-lg font-bold text-[#292521] dark:text-ivory border-b border-[#E8E1D8] dark:border-ink-700 pb-3">Active Policy Rules Configurator</h2>

        <div className="space-y-4">
          {rules.map((r) => (
            <div key={r.id} className="p-4 rounded-xl border border-[#E8E1D8] dark:border-ink-700 bg-[#FAF7F1] dark:bg-ink-900/60 space-y-2">
              <div className="flex justify-between items-start">
                <div>
                  <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-[#F1ECE4] dark:bg-ink-700 text-[#493326] dark:text-[#D7BE9D] uppercase">
                    {r.category}
                  </span>
                  <h3 className="text-lg font-bold text-[#292521] dark:text-ivory mt-1">{r.name}</h3>
                  <p className="text-xs text-[#746C64] dark:text-ink-300 mt-0.5">{r.description}</p>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-success-light text-success">
                  ACTIVE
                </span>
              </div>

              {/* IF-THEN Visual Block */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2 bg-white dark:bg-ink-800 p-3 rounded-lg border border-[#E8E1D8] dark:border-ink-700 font-mono text-xs">
                <div className="p-2 rounded bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 text-[#292521] dark:text-ink-100">
                  <span className="font-bold text-[#493326] dark:text-[#D7BE9D] uppercase block mb-1">IF Condition</span>
                  {r.condition}
                </div>
                <div className="p-2 rounded bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 text-[#292521] dark:text-ink-100">
                  <span className="font-bold text-success uppercase block mb-1">THEN Action</span>
                  {r.actionType}: {r.actionValue}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

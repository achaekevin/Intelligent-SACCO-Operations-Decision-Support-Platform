import React, { useState, useEffect } from 'react';
import { Sliders, ShieldAlert, CheckCircle2, Plus, Play, RefreshCw, AlertTriangle } from 'lucide-react';
import { fetchRules, fetchComplianceSummary } from '../../services/enterpriseApi';

export default function RuleEngineManager() {
  const [rules, setRules] = useState([]);
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    fetchRules().then(setRules);
    fetchComplianceSummary().then(setSummary);
  }, []);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2 text-[#D7BE9D] font-semibold mb-1 text-sm uppercase">
            <Sliders className="w-4 h-4" /> Dynamic Policy Rules Engine
          </div>
          <h1 className="text-3xl font-extrabold">Rule Engine & Compliance Dashboard</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            Define and modify SACCO business rules without developer code changes.
          </p>
        </div>
      </div>

      {/* Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card flex items-center gap-4">
            <div className="p-3 bg-[#FAF7F1] border border-[#E8E1D8] text-[#493326] rounded-xl">
              <Sliders className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#746C64] font-semibold uppercase">Active Policy Rules</p>
              <p className="text-2xl font-black text-[#292521]">{summary.activeRulesCount} / {summary.totalRulesCount}</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card flex items-center gap-4">
            <div className="p-3 bg-success-light text-success rounded-xl">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#746C64] font-semibold uppercase">Policy Compliance Rate</p>
              <p className="text-2xl font-black text-[#292521]">{Number(summary.complianceRate ?? 0).toFixed(1)}%</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-[#E8E1D8] shadow-card flex items-center gap-4">
            <div className="p-3 bg-warning-light text-warning rounded-xl">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#746C64] font-semibold uppercase">Prevented Violations</p>
              <p className="text-2xl font-black text-[#292521]">{summary.recentViolationsCount}</p>
            </div>
          </div>
        </div>
      )}

      {/* Main Policy Rules Table */}
      <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
        <h2 className="text-lg font-bold text-[#292521] border-b border-[#E8E1D8] pb-3">Active Policy Rules Configurator</h2>

        <div className="space-y-4">
          {rules.map((r) => (
            <div key={r.id} className="p-4 rounded-xl border border-[#E8E1D8] bg-[#FAF7F1]/60 space-y-2">
              <div className="flex justify-between items-start">
                <div>
                  <span className="px-2.5 py-0.5 rounded text-xs font-extrabold bg-[#F1ECE4] text-[#493326] uppercase">
                    {r.category}
                  </span>
                  <h3 className="text-lg font-bold text-[#292521] mt-1">{r.name}</h3>
                  <p className="text-xs text-[#746C64] mt-0.5">{r.description}</p>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-success-light text-success">
                  ACTIVE
                </span>
              </div>

              {/* IF-THEN Visual Block */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2 bg-white p-3 rounded-lg border border-[#E8E1D8] font-mono text-xs">
                <div className="p-2 rounded bg-[#FAF7F1] border border-[#E8E1D8] text-[#292521]">
                  <span className="font-bold text-[#493326] uppercase block mb-1">IF Condition</span>
                  {r.condition}
                </div>
                <div className="p-2 rounded bg-success-light border border-[#287A52]/20 text-[#292521]">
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

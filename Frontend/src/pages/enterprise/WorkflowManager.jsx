import React, { useState, useEffect, useCallback } from 'react';
import { Layers, ArrowRight } from 'lucide-react';
import { fetchWorkflows } from '../../services/enterpriseApi';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { parseApiError } from '../../utils/apiError';

export default function WorkflowManager() {
  const [workflows, setWorkflows] = useState([]);
  const [selectedWf, setSelectedWf] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const loadWorkflows = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await fetchWorkflows();
      setWorkflows(data || []);
      if (data && data.length > 0) setSelectedWf(data[0]);
    } catch (err) {
      setLoadError(parseApiError(err));
    }
  }, []);

  useEffect(() => {
    loadWorkflows();
  }, [loadWorkflows]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadWorkflows} />}
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Workflow Automation Engine</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            Configure multi-tier approval chains for loans, withdrawals, and account changes.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Workflow List */}
        <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
          <div className="flex justify-between items-center border-b border-[#E8E1D8] dark:border-ink-700 pb-3">
            <h2 className="text-lg font-bold text-[#292521] dark:text-ivory flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#493326] dark:text-[#D7BE9D]" /> Configured Workflows
            </h2>
          </div>

          <div className="space-y-3">
            {workflows.map((wf) => (
              <button
                key={wf.id}
                onClick={() => setSelectedWf(wf)}
                className={`w-full text-left p-4 rounded-xl border transition-colors ${
                  selectedWf?.id === wf.id
                    ? 'border-[#493326] dark:border-[#D7BE9D] bg-[#FAF7F1] dark:bg-ink-900/60'
                    : 'border-[#E8E1D8] dark:border-ink-700 hover:bg-[#FAF7F1] dark:hover:bg-ink-700/40'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded bg-[#F1ECE4] dark:bg-ink-700 text-[#493326] dark:text-[#D7BE9D]">
                    {wf.entityType}
                  </span>
                  <span className="text-xs text-[#746C64] dark:text-ink-300 font-medium tabular-nums">{wf.steps?.length} Steps</span>
                </div>
                <p className="font-bold text-[#292521] dark:text-ivory mt-2 text-base">{wf.name}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Selected Workflow Detail & Step Visualizer */}
        {selectedWf && (
          <div className="lg:col-span-2 bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-6">
            <div className="border-b border-[#E8E1D8] dark:border-ink-700 pb-4">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 bg-[#493326] text-white font-semibold text-xs rounded-full">
                  {selectedWf.entityType}
                </span>
                <h3 className="text-2xl font-bold text-[#292521] dark:text-ivory">{selectedWf.name}</h3>
              </div>
              {selectedWf.minAmountForCeo && (
                <p className="text-sm text-[#746C64] dark:text-ink-300 mt-2 font-medium tabular-nums">
                  Rule Condition: Loans &gt; KES {selectedWf.minAmountForCeo.toLocaleString()} trigger executive CEO sanction step.
                </p>
              )}
            </div>

            {/* Steps Timeline Visualizer */}
            <div>
              <h4 className="text-base font-bold text-[#292521] dark:text-ivory mb-4">Approval Chain Sequence</h4>
              <div className="space-y-4">
                {selectedWf.steps?.map((step, idx) => (
                  <div key={idx} className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-[#493326] text-white font-bold flex items-center justify-center shrink-0">
                      {step.level}
                    </div>
                    <div className="flex-1 p-4 rounded-xl border border-[#E8E1D8] dark:border-ink-700 bg-[#FAF7F1] dark:bg-ink-900/60 flex justify-between items-center">
                      <div>
                        <p className="text-xs text-[#79563F] dark:text-[#D7BE9D] font-bold uppercase">{step.role}</p>
                        <p className="text-base font-bold text-[#292521] dark:text-ivory">{step.label}</p>
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded bg-[#F1ECE4] dark:bg-ink-700 text-[#493326] dark:text-[#D7BE9D]">
                        Required
                      </span>
                    </div>
                    {idx < selectedWf.steps.length - 1 && (
                      <ArrowRight className="w-5 h-5 text-[#79563F] dark:text-[#D7BE9D] hidden sm:block" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

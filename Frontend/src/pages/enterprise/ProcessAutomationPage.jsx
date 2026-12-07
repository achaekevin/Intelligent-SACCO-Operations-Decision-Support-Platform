import React, { useState, useEffect } from 'react';
import { Cpu, Play, CheckCircle2, Clock, RotateCw, Terminal } from 'lucide-react';
import { fetchAutomationJobs, runAutomationJob } from '../../services/enterpriseApi';

export default function ProcessAutomationPage() {
  const [jobs, setJobs] = useState([]);
  const [logs, setLogs] = useState([]);
  const [runningId, setRunningId] = useState(null);

  const loadData = () => {
    fetchAutomationJobs().then((res) => {
      setJobs(res?.data || []);
      setLogs(res?.logs || []);
    });
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRun = async (jobId) => {
    setRunningId(jobId);
    try {
      await runAutomationJob(jobId);
      loadData();
    } catch (err) {
      window.console.error(err);
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2 text-[#D7BE9D] font-semibold mb-1 text-sm uppercase">
            <Cpu className="w-4 h-4" /> Autonomous Operations Daemon
          </div>
          <h1 className="text-3xl font-extrabold">Process Automation Engine</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            Automated background runner for interest calculation, penalties, reminders, account archiving, and dividends.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Jobs List */}
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-lg font-bold text-[#292521] border-b border-[#E8E1D8] pb-2">Scheduled Operational Jobs</h2>
          {jobs.map((j) => (
            <div key={j.id} className="p-5 rounded-2xl border border-[#E8E1D8] bg-white shadow-card flex justify-between items-center">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded text-xs font-black bg-[#F1ECE4] text-[#493326] uppercase">
                    {j.frequency}
                  </span>
                  <span className="text-xs text-[#746C64] font-mono">Last run: {j.lastRun}</span>
                </div>
                <h3 className="text-lg font-bold text-[#292521]">{j.name}</h3>
                <p className="text-xs text-[#746C64] font-medium">{j.description}</p>
              </div>

              <button
                onClick={() => handleRun(j.id)}
                disabled={runningId === j.id}
                className="px-4 py-2.5 bg-[#493326] hover:bg-[#3A281E] text-white font-bold text-xs rounded-xl shadow flex items-center gap-2 transition whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                {runningId === j.id ? 'Executing...' : 'Trigger Now'}
              </button>
            </div>
          ))}
        </div>

        {/* Execution Terminal Logs */}
        <div className="bg-[#292521] text-white p-6 rounded-2xl border border-[#493326] shadow-card space-y-4 font-mono text-xs">
          <h3 className="text-sm font-bold text-[#D7BE9D] uppercase flex items-center gap-2 border-b border-[#79563F]/40 pb-2">
            <Terminal className="w-4 h-4" /> Automation Execution Logs
          </h3>

          <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
            {logs.length === 0 ? (
              <p className="text-[#D7BE9D]/70 py-4 text-center">No automation executions recorded yet.</p>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="p-3 rounded bg-[#1E1B18] border border-[#79563F]/30 space-y-1">
                  <div className="flex justify-between text-[#D7BE9D]/80 text-[10px]">
                    <span>{l.timestamp}</span>
                    <span className="text-[#6EE7B7] font-bold">{l.status}</span>
                  </div>
                  <p className="text-[#FAF7F1]">{l.details}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

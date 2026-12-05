import React, { useState, useEffect } from 'react';
import { ShieldCheck, CheckCircle2, XCircle, AlertTriangle, Calculator, Sparkles, User, DollarSign, Award, CreditCard, Building } from 'lucide-react';
import { evaluateLoanEligibility } from '../../services/enterpriseApi';

export default function LoanEligibilityEvaluator() {
  const [memberId, setMemberId] = useState(1);
  const [requestedAmount, setRequestedAmount] = useState(450000);
  const [monthlyIncome, setMonthlyIncome] = useState(80000);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const handleEvaluate = async (e) => {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const data = await evaluateLoanEligibility({
        memberId,
        requestedAmount: parseFloat(requestedAmount),
        monthlyIncome: parseFloat(monthlyIncome),
      });
      setResult(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    handleEvaluate();
  }, []);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2 text-[#D7BE9D] font-semibold mb-1 text-sm tracking-wide uppercase">
            <Sparkles className="w-4 h-4" /> AI-Powered Decision Support
          </div>
          <h1 className="text-3xl font-extrabold">Intelligent Loan Eligibility Engine</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            Automated multi-factor evaluation replacement for manual officer credit calculations.
          </p>
        </div>
        <div className="bg-[#3A281E] border border-[#D7BE9D]/30 px-4 py-2 rounded-xl text-right">
          <p className="text-xs text-[#D7BE9D] uppercase font-semibold">Engine Status</p>
          <p className="text-lg font-bold text-[#FAF7F1]">Policy v4.2 Active</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Input Panel */}
        <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
          <h2 className="text-lg font-bold text-[#292521] flex items-center gap-2">
            <Calculator className="w-5 h-5 text-[#493326]" /> Evaluation Inputs
          </h2>

          <form onSubmit={handleEvaluate} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-[#292521] mb-1">Select Member ID</label>
              <select
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl focus:ring-2 focus:ring-[#79563F] outline-none text-[#292521]"
              >
                <option value={1}>John Kamau (MEM-00124) - Standard</option>
                <option value={2}>Jane Mutua (MEM-00202) - High Savings</option>
                <option value={3}>Peter Ochieng (MEM-00104) - Irregular Savings</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#292521] mb-1">Requested Loan Amount (KES)</label>
              <input
                type="number"
                value={requestedAmount}
                onChange={(e) => setRequestedAmount(e.target.value)}
                className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl focus:ring-2 focus:ring-[#79563F] outline-none text-[#292521] font-bold"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#292521] mb-1">Declared Monthly Gross Income (KES)</label>
              <input
                type="number"
                value={monthlyIncome}
                onChange={(e) => setMonthlyIncome(e.target.value)}
                className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl focus:ring-2 focus:ring-[#79563F] outline-none text-[#292521]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-[#493326] hover:bg-[#3A281E] text-white font-bold rounded-xl shadow transition duration-200 flex justify-center items-center gap-2"
            >
              {loading ? 'Evaluating...' : 'Run Automated Eligibility Engine'}
            </button>
          </form>
        </div>

        {/* Results Panel */}
        {result && (
          <div className="lg:col-span-2 space-y-6">
            {/* Main Verdict Card */}
            <div className={`p-6 rounded-2xl border ${result.isEligible ? 'bg-success-light border-[#287A52]/30' : 'bg-warning-light border-[#B7791F]/30'} shadow-card`}>
              <div className="flex justify-between items-start">
                <div>
                  <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${result.isEligible ? 'bg-[#287A52] text-white' : 'bg-[#B7791F] text-white'}`}>
                    {result.isEligible ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                    {result.isEligible ? 'FULLY ELIGIBLE' : 'CONDITIONAL / REVIEW REQUIRED'}
                  </span>
                  <h3 className="text-2xl font-black text-[#292521] mt-2">
                    Eligible Amount: <span className="text-success">KES {result.eligibleAmount?.toLocaleString()}</span>
                  </h3>
                  <p className="text-sm text-[#746C64] mt-1 font-medium">{result.recommendation}</p>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-black text-[#292521]">{result.score}/100</div>
                  <div className="text-xs text-[#746C64] uppercase font-semibold">Credit Score</div>
                </div>
              </div>
            </div>

            {/* Metrics Breakdown Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-xl border border-[#E8E1D8]">
                <p className="text-xs text-[#746C64] font-semibold uppercase">Total Savings</p>
                <p className="text-lg font-extrabold text-[#292521]">KES {result.totalSavings?.toLocaleString()}</p>
              </div>
              <div className="bg-white p-4 rounded-xl border border-[#E8E1D8]">
                <p className="text-xs text-[#746C64] font-semibold uppercase">Share Capital</p>
                <p className="text-lg font-extrabold text-[#292521]">KES {result.shareCapital?.toLocaleString()}</p>
              </div>
              <div className="bg-white p-4 rounded-xl border border-[#E8E1D8]">
                <p className="text-xs text-[#746C64] font-semibold uppercase">Existing Loans</p>
                <p className="text-lg font-extrabold text-[#292521]">KES {result.existingLoanBalance?.toLocaleString()}</p>
              </div>
              <div className="bg-white p-4 rounded-xl border border-[#E8E1D8]">
                <p className="text-xs text-[#746C64] font-semibold uppercase">DTI Ratio</p>
                <p className="text-lg font-extrabold text-[#292521]">{result.dtiRatio}%</p>
              </div>
            </div>

            {/* Structured Reasons Checklist */}
            <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-3">
              <h4 className="text-md font-bold text-[#292521] mb-3 border-b border-[#E8E1D8] pb-2">Policy Evaluation Checklist</h4>
              <div className="space-y-2">
                {result.reasons?.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-2.5 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8]">
                    {item.pass ? (
                      <CheckCircle2 className="w-5 h-5 text-success flex-shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 text-danger flex-shrink-0" />
                    )}
                    <span className={`text-sm font-semibold ${item.pass ? 'text-[#292521]' : 'text-danger'}`}>
                      {item.text}
                    </span>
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

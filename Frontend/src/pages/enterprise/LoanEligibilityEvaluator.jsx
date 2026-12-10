import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calculator,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  RefreshCw,
  ArrowRight,
  UserCheck,
} from 'lucide-react';
import { toast } from 'react-toastify';
import api from '../../services/api';
import { evaluateLoanEligibility } from '../../services/enterpriseApi';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { formatErrorMessage, parseApiError } from '../../utils/apiError';

export default function LoanEligibilityEvaluator() {
  const navigate = useNavigate();
  const [members, setMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [memberSearch, setMemberSearch] = useState('');
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [loanProductId, setLoanProductId] = useState('');
  const [memberId, setMemberId] = useState('');
  const [requestedAmount, setRequestedAmount] = useState('450000');
  const [monthlyIncome, setMonthlyIncome] = useState('80000');
  const [loading, setLoading] = useState(false);
  const [evalError, setEvalError] = useState(null);
  const [fieldError, setFieldError] = useState('');
  const [result, setResult] = useState(null);
  const searchMountedRef = useRef(false);

    const runAssessment = useCallback(async ({
      targetMemberId = memberId,
      targetProductId = loanProductId,
      targetRequested = requestedAmount,
      targetIncome = monthlyIncome,
      silentValidation = false,
    } = {}) => {
      setFieldError('');

      if (!targetMemberId) {
        if (!silentValidation) {
          const msg = 'Please select a member before running the eligibility assessment.';
          setFieldError(msg);
          toast.error(msg);
        }
        return null;
      }

      const parsedRequested = targetRequested === '' || targetRequested === null || targetRequested === undefined
        ? 0
        : Number(targetRequested);
      const parsedIncome = targetIncome === '' || targetIncome === null || targetIncome === undefined
        ? 0
        : Number(targetIncome);

      if (!Number.isFinite(parsedRequested) || parsedRequested < 0) {
        const msg = 'Please enter a valid non-negative requested loan amount.';
        setFieldError(msg);
        toast.error(msg);
        return null;
      }

      if (!Number.isFinite(parsedIncome) || parsedIncome < 0) {
        const msg = 'Please enter a valid non-negative monthly income.';
        setFieldError(msg);
        toast.error(msg);
        return null;
      }

      setLoading(true);
      setEvalError(null);
      try {
          const payload = {
            memberId: targetMemberId,
        requestedAmount: parsedRequested,
          monthlyIncome: parsedIncome,
      };
      if (targetProductId) {
        payload.loanProductId = targetProductId;
      }
      const data = await evaluateLoanEligibility(payload);
      setResult(data);
      return data;
    } catch (err) {
      const parsed = parseApiError(err);
      setEvalError(parsed);
      toast.error(formatErrorMessage(parsed, 'Eligibility evaluation failed'));
      return null;
    } finally {
      setLoading(false);
    }
}, [memberId, loanProductId, requestedAmount, monthlyIncome]);

const fetchMembers = useCallback(async (searchTerm = '') => {
  setMembersLoading(true);
  try {
    const params = { limit: 100 };
    if (searchTerm.trim()) {
      params.search = searchTerm.trim();
    }
    const res = await api.get('/api/v1/members', { params });
    const list = Array.isArray(res.data?.data) ? res.data.data : [];
    setMembers(list);
    return list;
  } catch (err) {
    const parsed = parseApiError(err);
    setEvalError(parsed);
    toast.error(formatErrorMessage(parsed, 'Failed to load members'));
    return [];
  } finally {
    setMembersLoading(false);
  }
}, []);

const fetchProducts = useCallback(async () => {
  setProductsLoading(true);
  try {
    const res = await api.get('/api/v1/loans/products');
    const list = Array.isArray(res.data?.data) ? res.data.data : [];
    setProducts(list);
    return list;
  } catch {
    setProducts([]);
    return [];
  } finally {
    setProductsLoading(false);
  }
}, []);

useEffect(() => {
  let active = true;
  const init = async () => {
    const [memberList] = await Promise.all([
      fetchMembers(''),
      fetchProducts(),
    ]);
    if (!active) return;
    if (memberList.length > 0) {
      const firstId = memberList[0].id;
      setMemberId(firstId);
      await runAssessment({
        targetMemberId: firstId,
        targetProductId: '',
        targetRequested: '450000',
        targetIncome: '80000',
        silentValidation: true,
      });
    }
  };
  init();
  return () => {
    active = false;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

useEffect(() => {
  if (!searchMountedRef.current) {
    searchMountedRef.current = true;
    return undefined;
  }
  const timer = window.setTimeout(async () => {
    const list = await fetchMembers(memberSearch);
    if (list.length > 0 && !list.some((m) => m.id === memberId)) {
      setMemberId(list[0].id);
    } else if (list.length === 0) {
      setMemberId('');
    }
  }, 300);
  return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [memberSearch]);

const handleSubmit = (e) => {
  e.preventDefault();
  runAssessment();
};

const selectedProduct = products.find((p) => String(p.id) === String(loanProductId)) || null;

return (
  <div className="max-w-7xl mx-auto space-y-6">
    {evalError && (
      <InlineErrorAlert
        error={evalError}
        onRetry={memberId ? () => runAssessment() : () => fetchMembers(memberSearch)}
      />
    )}

    <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex flex-col sm:flex-row justify-between sm:items-center gap-4 border border-[#3A271C]">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white">Loan Eligibility &amp; Affordability Engine</h1>
        <p className="text-[#FAF7F1] text-sm mt-1">
          Multi-factor credit check against member savings, share capital, and debt-to-income ratio.
        </p>
      </div>
      <div className="bg-[#3A281E] border border-[#D7BE9D]/30 px-4 py-2 rounded-xl text-right shrink-0">
        <p className="text-xs text-[#D7BE9D] uppercase font-semibold">Engine Status</p>
        <p className="text-lg font-bold text-[#FAF7F1]">Policy Active</p>
      </div>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[#292521] dark:text-ivory flex items-center gap-2">
            <Calculator className="w-5 h-5 text-[#493326] dark:text-[#D7BE9D]" /> Evaluation Inputs
          </h2>
          <button
            type="button"
            onClick={() => fetchMembers(memberSearch)}
            disabled={membersLoading}
            title="Refresh member list"
            className="p-2 rounded-lg text-[#746C64] hover:text-[#292521] hover:bg-[#FAF7F1] dark:hover:bg-ink-700 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${membersLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="member-search" className="block text-sm font-semibold text-[#292521] dark:text-ink-200 mb-1">
                Find Member
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#746C64] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="member-search"
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search name, member number, or phone..."
                  className="w-full pl-9 pr-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl focus:ring-2 focus:ring-[#79563F] outline-none text-sm text-[#292521] dark:text-ivory"
                />
              </div>
            </div>

            <div>
              <label htmlFor="member-select" className="block text-sm font-semibold text-[#292521] dark:text-ink-200 mb-1">
                Select Member
              </label>
              <select
                id="member-select"
                value={memberId}
                onChange={(e) => {
                  setFieldError('');
                  setMemberId(e.target.value);
                }}
                disabled={membersLoading}
                className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl focus:ring-2 focus:ring-[#79563F] outline-none text-[#292521] dark:text-ivory disabled:opacity-60"
              >
                  {
                    membersLoading?(
                  <option value = "" > Loading members...</option>
              ) : members.length === 0 ? (
              <option value="">No matching members found</option>
              ) : (
                  members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.firstName} {m.lastName} ({m.memberNumber})
              </option>
              ))
                )}
            </select>
          </div>

          <div>
            <label htmlFor="product-select" className="block text-sm font-semibold text-[#292521] dark:text-ink-200 mb-1">
              Loan Product Policy
            </label>
            <select
              id="product-select"
              value={loanProductId}
              onChange={(e) => {
                setFieldError('');
                setLoanProductId(e.target.value);
              }}
              disabled={productsLoading}
              className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl focus:ring-2 focus:ring-[#79563F] outline-none text-[#292521] dark:text-ivory disabled:opacity-60"
            >
              <option value="">Standard Policy (3x Savings Multiplier)</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({Number(p.multiplierOfSavings) > 0 ? `${p.multiplierOfSavings}x Savings` : 'Open Access'}, {p.interestRate || 12}% p.a.)
                  </option>
                ))}
            </select>
            {selectedProduct && (
              <p className="text-xs text-[#746C64] dark:text-ink-300 mt-1">
                Product range: KES {Number(selectedProduct.minAmount || 0).toLocaleString()} - KES {Number(selectedProduct.maxAmount || 0).toLocaleString()}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="requested-amount" className="block text-sm font-semibold text-[#292521] dark:text-ink-200 mb-1">
              Requested Loan Amount (KES)
            </label>
            <input
              id="requested-amount"
              type="number"
              min="0"
              step="100"
              value={requestedAmount}
              onChange={(e) => {
                setFieldError('');
                setRequestedAmount(e.target.value);
              }}
              className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl focus:ring-2 focus:ring-[#79563F] outline-none text-[#292521] dark:text-ivory font-semibold tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="monthly-income" className="block text-sm font-semibold text-[#292521] dark:text-ink-200 mb-1">
              Declared Monthly Gross Income (KES)
            </label>
            <input
              id="monthly-income"
              type="number"
              min="0"
              step="100"
              value={monthlyIncome}
              onChange={(e) => {
                setFieldError('');
                setMonthlyIncome(e.target.value);
              }}
              className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl focus:ring-2 focus:ring-[#79563F] outline-none text-[#292521] dark:text-ivory tabular-nums"
            />
          </div>

          {fieldError && (
            <p className="text-xs font-medium text-danger dark:text-[#FCA5A5] bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {fieldError}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || membersLoading || !memberId}
            className="w-full py-3 bg-[#493326] hover:bg-[#5E4232] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition-colors flex justify-center items-center gap-2"
          >
            {loading ? 'Evaluating...' : 'Run Eligibility Assessment'}
          </button>
        </form>
      </div>

                  <div className="lg:col-span-2 space-y-6">
                    {result ? (
                      <>
                        <div className="p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 bg-white dark:bg-ink-800 shadow-card space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E1D8] dark:border-ink-700">
                            <div className="flex items-center gap-2 text-sm font-semibold text-[#292521] dark:text-ivory">
                              <UserCheck className="w-4 h-4 text-[#79563F]" />
                              <span>{result.memberName}</span>
                              {result.memberNumber && (
                                <span className="text-xs px-2 py-0.5 rounded-md bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 text-[#746C64] dark:text-ink-300">
                                  {result.memberNumber}
                                </span>
                              )}
                            </div>
                            <span className="text-xs font-semibold text-[#746C64] dark:text-ink-300">
                              Policy: {result.productName} ({Number(result.productMultiplier) > 0 ? `${result.productMultiplier}x savings` : 'Open Access'})
                            </span>
                          </div>

                            <div className="flex justify-between items-start gap-4">
                              <div>
                                <span
                                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${result.isEligible ? 'bg-[#287A52] text-white' : 'bg-[#B7791F] text-white'
                                    }`}
                                >
                                  {result.isEligible ? (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  ) : (
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                  )}
                                  {result.isEligible ? 'FULLY ELIGIBLE' : 'CONDITIONAL / REVIEW REQUIRED'}
                                </span>
                                <h3 className="text-2xl font-display font-bold text-[#292521] dark:text-ivory mt-2 tabular-nums">
                                  Eligible Amount:{' '}
                                  <span className="text-success">KES {Number(result.eligibleAmount || 0).toLocaleString()}</span>
                                </h3>
                                <p className="text-sm text-[#746C64] dark:text-ink-300 mt-1 font-medium">{result.recommendation}</p>
                                <p className="text-xs text-[#746C64] dark:text-ink-300 mt-2 tabular-nums">
                                  Estimated Monthly Repayment (12m):{' '}
                                  <span className="font-semibold text-[#292521] dark:text-ivory">
                                    KES {Number(result.estimatedMonthlyRepayment || 0).toLocaleString()}
                                  </span>
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-3xl font-display font-bold text-[#292521] dark:text-ivory tabular-nums">
                                  {result.score}/100
                                </div>
                                <div className="text-xs text-[#746C64] dark:text-ink-300 uppercase font-semibold">Credit Score</div>
                              </div>
                            </div>
                          </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                              <div className="bg-white dark:bg-ink-800 p-4 rounded-xl border border-[#E8E1D8] dark:border-ink-700">
                                <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">Total Savings</p>
                                <p className="text-lg font-bold text-[#292521] dark:text-ivory tabular-nums">
                                  KES {Number(result.totalSavings || 0).toLocaleString()}
                                </p>
                              </div>
                              <div className="bg-white dark:bg-ink-800 p-4 rounded-xl border border-[#E8E1D8] dark:border-ink-700">
                                <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">Share Capital</p>
                                <p className="text-lg font-bold text-[#292521] dark:text-ivory tabular-nums">
                                  KES {Number(result.shareCapital || 0).toLocaleString()}
                                </p>
                              </div>
                              <div className="bg-white dark:bg-ink-800 p-4 rounded-xl border border-[#E8E1D8] dark:border-ink-700">
                                <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">Existing Loans</p>
                                <p className="text-lg font-bold text-[#292521] dark:text-ivory tabular-nums">
                                  KES {Number(result.existingLoanBalance || 0).toLocaleString()}
                                </p>
                              </div>
                              <div className="bg-white dark:bg-ink-800 p-4 rounded-xl border border-[#E8E1D8] dark:border-ink-700">
                                <p className="text-xs text-[#746C64] dark:text-ink-300 font-semibold uppercase">DTI Ratio</p>
                                <p className="text-lg font-bold text-[#292521] dark:text-ivory tabular-nums">{result.dtiRatio}%</p>
                              </div>
                            </div>

                              <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E1D8] dark:border-ink-700 pb-2">
                                  <h4 className="text-base font-bold text-[#292521] dark:text-ivory">Policy Evaluation Checklist</h4>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate('/loans/apply', {
                                        state: {
                                          memberId: result.memberId,
                                          loanProductId: loanProductId || undefined,
                                          principalAmount: result.requestedAmount || Number(requestedAmount) || undefined,
                                        },
                                      })
                                    }
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 text-[#493326] dark:text-[#D7BE9D] hover:bg-[#EFE7DA] transition-colors"
                                  >
                                    Proceed to Loan Application
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <div className="space-y-2">
                                  {result.reasons?.map((item, idx) => (
                                    <div
                                      key={idx}
                                      className="flex items-center gap-3 p-2.5 rounded-lg bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700"
                                    >
                                      {item.pass ? (
                                        <CheckCircle2 className="w-5 h-5 text-success flex-shrink-0" />
                                      ) : (
                                        <XCircle className="w-5 h-5 text-danger flex-shrink-0" />
                                      )}
                                      <span
                                        className={`text-sm font-medium ${item.pass ? 'text-[#292521] dark:text-ivory' : 'text-danger dark:text-[#FCA5A5]'
                                          }`}
                                      >
                                        {item.text}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </>
                            ) : (
                            <div className="bg-white dark:bg-ink-800 p-8 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card text-center space-y-2">
                              <Calculator className="w-8 h-8 text-[#79563F] mx-auto" />
                              <h3 className="text-base font-bold text-[#292521] dark:text-ivory">
                                {membersLoading ? 'Loading member profiles...' : 'Ready for Loan Eligibility Assessment'}
                              </h3>
                              <p className="text-sm text-[#746C64] dark:text-ink-300 max-w-md mx-auto">
                                {membersLoading
                                  ? 'Fetching active SACCO members and loan products.'
                                  : members.length === 0
                                    ? 'No matching members were found. Adjust your search or register a member first.'
                                    : 'Select a member and enter the requested loan amount and income, then click Run Eligibility Assessment.'}
                              </p>
                            </div>
          )}
                        </div>
                      </div>
                  </div>
                  );
}

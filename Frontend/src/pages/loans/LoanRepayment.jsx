import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import {
  Search, DollarSign, AlertCircle, CheckCircle, User,
  CreditCard, Printer, FileText
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { useAuth } from '../../hooks/useAuth';
import { formatKES, formatDate, formatDateTime } from '../../utils/format';
import { createIdempotencyKey, formatErrorMessage, parseApiError } from '../../utils/apiError';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

const LoanRepayment = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const receiptRef = useRef(null);
  const idempotencyKeyRef = useRef(null);
  const [submitError, setSubmitError] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [members, setMembers] = useState([]);
  const [selectedMember, setSelectedMember] = useState(null);
  const [loans, setLoans] = useState([]);
  const [selectedLoan, setSelectedLoan] = useState(null);
  const [loanSummary, setLoanSummary] = useState(null);

  const [repaymentData, setRepaymentData] = useState({
    amount: '',
    paymentMethod: 'cash',
    externalReference: '',
    repaymentType: 'regular'
  });
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [showReceipt, setShowReceipt] = useState(false);

  const [reverseTarget, setReverseTarget] = useState(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const canReverse = ['accountant', 'manager', 'sacco_admin'].includes(String(user?.role || '').toLowerCase());

  const paymentMethods = [
    { value: 'cash', label: 'Cash' },
    { value: 'mpesa', label: 'M-Pesa' },
    { value: 'bank_transfer', label: 'Bank Transfer' },
    { value: 'cheque', label: 'Cheque' },
  ];

  const repaymentTypes = [
    { value: 'regular', label: 'Regular Repayment', desc: 'Normal installment payment' },
    { value: 'partial', label: 'Partial Payment', desc: 'Pay any amount' },
    { value: 'full', label: 'Full Settlement', desc: 'Pay off entire loan' },
    { value: 'penalty', label: 'Penalty Only', desc: 'Pay penalties/late fees' },
  ];

  const handleSearchMember = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      toast.error('Please enter a search term');
      return;
    }

    setSearching(true);
    setSelectedMember(null);
    setSelectedLoan(null);
    setLoans([]);
    setLoanSummary(null);

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/members/search`, {
        params: { q: searchQuery.trim() },
        headers: { Authorization: `Bearer ${token}` }
      });

      const results = response.data.data || [];
      setMembers(results);

      if (results.length === 0) {
        toast.error('No members found');
      } else if (results.length === 1) {
        handleSelectMember(results[0]);
      }
    } catch (error) {
      toast.error(formatErrorMessage(error, 'Search failed'));
      setMembers([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectMember = async (member) => {
    setSelectedMember(member);
    setSelectedLoan(null);
    setLoanSummary(null);

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/loans`, {
        params: { memberId: member.id, status: 'disbursed' },
        headers: { Authorization: `Bearer ${token}` }
      });

      const disbursedLoans = response.data.data || [];
      setLoans(disbursedLoans);

      if (disbursedLoans.length === 0) {
        toast.error('No active loans found for this member');
      }
    } catch (error) {
      toast.error(formatErrorMessage(error, 'Failed to load member loans'));
      setLoans([]);
    }
  };

  const handleSelectLoan = async (loan) => {
    setSelectedLoan(loan);

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/loans/${loan.id}/summary`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setLoanSummary(response.data.data);
    } catch (error) {
      toast.error(formatErrorMessage(error, 'Failed to load loan details'));
      setLoanSummary(null);
    }
  };

  const handleRepayment = async (e) => {
    e.preventDefault();

    if (!selectedLoan) {
      toast.error('Please select a loan');
      return;
    }

    if (!repaymentData.amount || parseFloat(repaymentData.amount) <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    if (repaymentData.paymentMethod === 'mpesa' && !repaymentData.externalReference) {
      toast.error('Please enter M-Pesa transaction code');
      return;
    }

    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey('REPAY');
    }

    try {
      const token = localStorage.getItem('accessToken');
      const res = await axios.post(
        `${API_URL}/loans/${selectedLoan.id}/repay`,
        {
          amount: parseFloat(repaymentData.amount),
          paymentMethod: repaymentData.paymentMethod,
          externalReference: repaymentData.externalReference || null,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Idempotency-Key': idempotencyKeyRef.current,
          },
        }
      );

      idempotencyKeyRef.current = null;
      toast.success('Repayment processed successfully!');

      const lastRepayId = res.data?.data?.lastRepaymentId;
      await handleSelectLoan(selectedLoan);

      setRepaymentData({
        amount: '',
        paymentMethod: 'cash',
        externalReference: '',
        repaymentType: 'regular'
      });

      if (lastRepayId) {
        try {
          const recRes = await axios.get(`${API_URL}/loans/repayments/${lastRepayId}/receipt`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (recRes.data?.data) {
            setReceipt(recRes.data.data);
            setShowReceipt(true);
          }
        } catch {
          // Receipt stays accessible from payment history
        }
      }
    } catch (error) {
      const parsed = parseApiError(error);
      if (!parsed.isFinancialUnknown) {
        idempotencyKeyRef.current = null;
      }
      setSubmitError(parsed);
      toast.error(formatErrorMessage(parsed, 'Repayment failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  const handleNewRepayment = () => {
    setShowReceipt(false);
    setReceipt(null);
    setSearchQuery('');
    setMembers([]);
    setSelectedMember(null);
    setSelectedLoan(null);
    setLoans([]);
    setLoanSummary(null);
    setRepaymentData({
      amount: '',
      paymentMethod: 'cash',
      externalReference: '',
      repaymentType: 'regular'
    });
  };

  // Calculate recommended amount based on repayment type
  const getRecommendedAmount = (typeOverride = null) => {
    if (!loanSummary) return 0;
    const mode = typeOverride || repaymentData.repaymentType;

    switch (mode) {
      case 'regular':
        return loanSummary.nextPayment?.remaining || 0;
      case 'full':
        return loanSummary.loan.totalOutstanding;
      case 'penalty':
        return loanSummary.loan.penaltiesBalance;
      default:
        return 0;
    }
  };

  const handleOpenReceipt = async (repaymentId) => {
    try {
      const token = localStorage.getItem('accessToken');
      const res = await axios.get(`${API_URL}/loans/repayments/${repaymentId}/receipt`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setReceipt(res.data?.data || null);
      setShowReceipt(true);
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Unable to load repayment receipt'));
    }
  };

  const handleConfirmReverse = async (e) => {
    e.preventDefault();
    if (!reverseTarget || reversing) return;
    if (reverseReason.trim().length < 5) {
      toast.error('Please enter a reversal reason of at least 5 characters.');
      return;
    }
    setReversing(true);
    try {
      const token = localStorage.getItem('accessToken');
      await axios.post(
        `${API_URL}/loans/repayments/${reverseTarget.id}/reverse`,
        { reason: reverseReason.trim() },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Idempotency-Key': createIdempotencyKey('REVREPAY'),
          },
        }
      );
      toast.success('Repayment reversed and loan balance restored');
      setReverseTarget(null);
      setReverseReason('');
      if (selectedLoan) await handleSelectLoan(selectedLoan);
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to reverse repayment'));
    } finally {
      setReversing(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Loan Repayment"
        subtitle="Process loan repayments and settlements"
      />

      {submitError && (
        <InlineErrorAlert
          error={submitError}
          className="mb-4"
          verifyLabel="Refresh Loan Summary"
          onVerifyStatus={() => selectedLoan && handleSelectLoan(selectedLoan)}
        />
      )}

      {!showReceipt ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Member Search */}
          <Card className="p-0 overflow-hidden">
            <div className="p-4 sm:p-6 border-b border-ink-200 dark:border-ink-700">
              <h3 className="font-semibold text-ink-900 dark:text-ink-100 flex items-center gap-2">
                <User size={20} />
                1. Find Member
              </h3>
            </div>
            <div className="p-4 sm:p-6">
              <form onSubmit={handleSearchMember} className="space-y-4">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Member number, name, or phone..."
                    className="flex-1 px-4 py-2.5 border border-ink-300 dark:border-ink-600 rounded-lg bg-white dark:bg-ink-900 text-ink-900 dark:text-ink-100 focus:ring-2 focus:ring-[#79563F]"
                  />
                  <Button type="submit" loading={searching} icon={Search}>
                    Search
                  </Button>
                </div>
              </form>

              {members.length > 0 && !selectedMember && (
                <div className="mt-4 space-y-2">
                  <p className="text-sm text-ink-600 dark:text-ink-400 mb-2">
                    {members.length} member{members.length !== 1 ? 's' : ''} found:
                  </p>
                  {members.map((member) => (
                    <button
                      key={member.id}
                      onClick={() => handleSelectMember(member)}
                      className="w-full p-3 bg-ink-50 dark:bg-ink-900/50 rounded-lg hover:bg-ink-100 dark:hover:bg-ink-900 transition-colors text-left"
                    >
                      <div className="font-medium text-ink-900 dark:text-ink-100">
                        {member.fullName}
                      </div>
                      <div className="text-xs text-ink-500 dark:text-ink-400">
                        {member.memberNumber} • {member.phone}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {selectedMember && (
                <div className="mt-4 p-4 bg-[#FAF7F1] dark:bg-ink-900/60 rounded-lg border border-[#E8E1D8] dark:border-ink-700">
                  <div className="flex items-center gap-2 mb-2">
                    <CheckCircle className="text-success" size={20} />
                    <span className="font-semibold text-[#292521] dark:text-ivory">
                      Member Selected
                    </span>
                  </div>
                  <div className="text-sm text-[#292521] dark:text-ink-100">
                    <div className="font-medium">{selectedMember.fullName}</div>
                    <div className="text-xs text-[#746C64] dark:text-ink-300">{selectedMember.memberNumber}</div>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedMember(null);
                      setSelectedLoan(null);
                      setLoans([]);
                      setLoanSummary(null);
                    }}
                    className="mt-2 text-xs text-success dark:text-green-300 hover:underline"
                  >
                    Change member
                  </button>
                </div>
              )}

              {/* Loan Selection */}
              {loans.length > 0 && (
                <div className="mt-6">
                  <h4 className="font-semibold text-ink-900 dark:text-ink-100 mb-3 flex items-center gap-2">
                    <CreditCard size={18} />
                    2. Select Loan
                  </h4>
                  <div className="space-y-2">
                    {loans.map((loan) => (
                      <button
                        key={loan.id}
                        onClick={() => handleSelectLoan(loan)}
                        className={`w-full p-4 rounded-lg border-2 transition-all text-left ${
                          selectedLoan?.id === loan.id
                            ? 'border-[#493326] bg-[#FAF7F1] dark:bg-[#493326]/20'
                            : 'border-ink-200 dark:border-ink-700 hover:border-[#D7BE9D] dark:hover:border-[#79563F]'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="font-medium text-ink-900 dark:text-ink-100">
                              {loan.type || 'Personal Loan'}
                            </div>
                            <div className="text-xs text-ink-500 dark:text-ink-400 font-mono">
                              {loan.loanNumber}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold text-[#79563F] dark:text-[#D7BE9D]">
                              {formatKES(loan.principalBalance)}
                            </div>
                            <div className="text-xs text-ink-500 dark:text-ink-400">
                              Outstanding
                            </div>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Card>

          {/* Repayment Form & Details */}
          <div className="space-y-6">
            {/* Loan Summary */}
            {loanSummary && (
              <Card className="p-0 overflow-hidden">
                <div className="p-4 sm:p-6 border-b border-ink-200 dark:border-ink-700">
                  <h3 className="font-semibold text-ink-900 dark:text-ink-100">Loan Details</h3>
                </div>
                <div className="p-4 sm:p-6 space-y-4 tabular-nums">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-xs text-[#5A524B] dark:text-ink-300">Outstanding Balance</div>
                      <div className="text-xl font-bold text-[#79563F] dark:text-[#D7BE9D]">
                        {formatKES(loanSummary.loan.totalOutstanding)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#5A524B] dark:text-ink-300">Monthly Installment</div>
                      <div className="text-xl font-bold text-ink-900 dark:text-ink-100">
                        {formatKES(loanSummary.loan.monthlyInstallment)}
                      </div>
                    </div>
                  </div>

                  {loanSummary.nextPayment && (
                    <div className="p-4 rounded-lg bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-semibold text-ink-900 dark:text-ink-100">
                          Next Payment
                        </span>
                        {loanSummary.nextPayment.isOverdue && (
                          <span className="px-2 py-1 bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300 rounded text-xs font-semibold">
                            OVERDUE
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 text-sm">
                        <div className="flex justify-between">
                          <span className="text-ink-600 dark:text-ink-400">Due Date:</span>
                          <span className="font-medium text-ink-900 dark:text-ink-100">
                            {formatDate(loanSummary.nextPayment.dueDate)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-ink-600 dark:text-ink-400">Amount Due:</span>
                          <span className="font-bold text-ink-900 dark:text-ink-100">
                            {formatKES(loanSummary.nextPayment.remaining)}
                          </span>
                        </div>
                        {loanSummary.nextPayment.penaltyDue > 0 && (
                          <div className="flex justify-between text-red-600 dark:text-red-400">
                            <span>Penalties:</span>
                            <span className="font-bold">{formatKES(loanSummary.nextPayment.penaltyDue)}</span>
                          </div>
                        )}
                        {loanSummary.nextPayment.isOverdue && (
                          <div className="flex justify-between text-red-600 dark:text-red-400">
                            <span>Days Overdue:</span>
                            <span className="font-bold">{loanSummary.nextPayment.daysOverdue}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </Card>
            )}

            {/* Repayment Form */}
            <Card className="p-0 overflow-hidden">
              <div className="p-4 sm:p-6 border-b border-ink-200 dark:border-ink-700">
                <h3 className="font-semibold text-ink-900 dark:text-ink-100 flex items-center gap-2">
                  <DollarSign size={20} />
                  3. Process Repayment
                </h3>
              </div>
              <div className="p-4 sm:p-6">
                {!loanSummary ? (
                  <div className="text-center py-12 text-ink-500">
                    <AlertCircle className="mx-auto mb-3 text-ink-300" size={48} />
                    <p>Select a member and loan to continue</p>
                  </div>
                ) : (
                  <form onSubmit={handleRepayment} className="space-y-6">
                    {/* Repayment Type */}
                    <div>
                      <label className="block text-sm font-semibold text-ink-700 dark:text-ink-300 mb-2">
                        Repayment Type
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {repaymentTypes.map((type) => (
                          <button
                            key={type.value}
                            type="button"
                            onClick={() => {
                              const recommended = getRecommendedAmount(type.value);
                              setRepaymentData((prev) => ({
                                ...prev,
                                repaymentType: type.value,
                                amount: recommended > 0 ? String(recommended) : prev.amount,
                              }));
                            }}
                            className={`p-3 rounded-lg border-2 transition-all text-left ${
                              repaymentData.repaymentType === type.value
                                ? 'border-[#493326] bg-[#FAF7F1] dark:bg-[#493326]/20'
                                : 'border-ink-200 dark:border-ink-700 hover:border-[#D7BE9D]'
                            }`}
                          >
                            <div className="font-medium text-sm text-ink-900 dark:text-ink-100">
                              {type.label}
                            </div>
                            <div className="text-xs text-ink-500 dark:text-ink-400 mt-1">
                              {type.desc}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Amount */}
                    <div>
                      <label className="block text-sm font-semibold text-ink-700 dark:text-ink-300 mb-2">
                        Repayment Amount <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        value={repaymentData.amount}
                        onChange={(e) => setRepaymentData({ ...repaymentData, amount: e.target.value })}
                        placeholder="0.00"
                        step="0.01"
                        min="0"
                        required
                        className="w-full px-4 py-3 border border-ink-300 dark:border-ink-600 rounded-lg bg-white dark:bg-ink-900 text-ink-900 dark:text-ink-100 text-lg font-semibold focus:ring-2 focus:ring-[#79563F]"
                      />
                      {getRecommendedAmount() > 0 && (
                        <button
                          type="button"
                          onClick={() => setRepaymentData({ ...repaymentData, amount: getRecommendedAmount().toString() })}
                          className="mt-2 text-xs text-[#493326] dark:text-[#D7BE9D] hover:underline"
                        >
                          Use recommended: {formatKES(getRecommendedAmount())}
                        </button>
                      )}
                    </div>

                    {/* Payment Method */}
                    <div>
                      <label className="block text-sm font-semibold text-ink-700 dark:text-ink-300 mb-2">
                        Payment Method <span className="text-red-500">*</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {paymentMethods.map((method) => (
                          <button
                            key={method.value}
                            type="button"
                            onClick={() => setRepaymentData({ ...repaymentData, paymentMethod: method.value })}
                            className={`p-3 rounded-lg border-2 transition-all ${
                              repaymentData.paymentMethod === method.value
                                ? 'border-[#493326] bg-[#FAF7F1] dark:bg-[#493326]/20'
                                : 'border-ink-200 dark:border-ink-700 hover:border-[#D7BE9D]'
                            }`}
                          >
                            <span className="text-sm font-medium">{method.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* External Reference */}
                    {(repaymentData.paymentMethod === 'mpesa' || repaymentData.paymentMethod === 'bank_transfer' || repaymentData.paymentMethod === 'cheque') && (
                      <div>
                        <label className="block text-sm font-semibold text-ink-700 dark:text-ink-300 mb-2">
                          {repaymentData.paymentMethod === 'mpesa' && 'M-Pesa Transaction Code'}
                          {repaymentData.paymentMethod === 'bank_transfer' && 'Bank Reference'}
                          {repaymentData.paymentMethod === 'cheque' && 'Cheque Number'}
                          {repaymentData.paymentMethod === 'mpesa' && <span className="text-red-500"> *</span>}
                        </label>
                        <input
                          type="text"
                          value={repaymentData.externalReference}
                          onChange={(e) => setRepaymentData({ ...repaymentData, externalReference: e.target.value })}
                          placeholder={repaymentData.paymentMethod === 'mpesa' ? 'SH12AB3C4D' : 'Enter reference'}
                          required={repaymentData.paymentMethod === 'mpesa'}
                          className="w-full px-4 py-2.5 border border-ink-300 dark:border-ink-600 rounded-lg bg-white dark:bg-ink-900 text-ink-900 dark:text-ink-100 focus:ring-2 focus:ring-[#79563F]"
                        />
                      </div>
                    )}

                    <Button
                      type="submit"
                      loading={submitting}
                      disabled={!repaymentData.amount || parseFloat(repaymentData.amount) <= 0}
                      icon={CheckCircle}
                      className="w-full"
                    >
                      Process Repayment
                    </Button>
                  </form>
                )}
              </div>
            </Card>

            {loanSummary?.recentPayments?.length > 0 && (
              <Card className="p-0 overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-ink-200 dark:border-ink-700 flex items-center justify-between">
                  <h3 className="font-semibold text-sm text-ink-900 dark:text-ink-100">Recent Repayments</h3>
                  <button
                    type="button"
                    onClick={() => navigate(`/loans/${selectedLoan.id}`)}
                    className="text-xs font-semibold text-[#493326] hover:underline"
                  >
                    Open Full Statement
                  </button>
                </div>
                <div className="divide-y divide-ink-200 dark:divide-ink-700 text-xs">
                  {loanSummary.recentPayments.map((rp) => (
                    <div key={rp.id || rp.reference} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono-id font-bold text-ink-900 dark:text-ink-100">{rp.reference}</p>
                        <p className="text-ink-500">
                          {formatDateTime(rp.paymentDate)} · {String(rp.paymentMethod || '').toUpperCase()}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={`font-bold tabular-nums ${rp.amountPaid < 0 ? 'text-danger' : 'text-success'}`}>
                          {formatKES(rp.amountPaid)}
                        </span>
                        {rp.id && (
                          <button
                            type="button"
                            onClick={() => handleOpenReceipt(rp.id)}
                            className="px-2 py-1 rounded border border-[#E8E1D8] text-xs font-semibold text-[#493326] hover:bg-[#FAF7F1]"
                          >
                            Receipt
                          </button>
                        )}
                        {canReverse && rp.id && rp.amountPaid > 0 && !rp.isReversed && (
                          <button
                            type="button"
                            onClick={() => { setReverseTarget(rp); setReverseReason(''); }}
                            className="px-2 py-1 rounded border border-danger/30 text-xs font-semibold text-danger hover:bg-danger-light"
                          >
                            Reverse
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        </div>
      ) : (
        <div ref={receiptRef} className="max-w-2xl mx-auto">
          <Card className="p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-[#E8E1D8] pb-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#614432] font-semibold">
                  {receipt?.organization?.name || 'SACCO'} Official Receipt
                </p>
                <h3 className="font-display text-xl font-bold text-[#1F1B18] mt-1">
                  Loan Repayment Receipt
                </h3>
                <p className="font-mono-id text-xs text-[#4B433C] mt-1">
                  Ref: {receipt?.receipt?.reference}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded bg-[#FAF7F1] border border-[#D7BE9D] text-xs font-bold uppercase text-[#493326]">
                {receipt?.receipt?.status || 'completed'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-[#5A524B]">Member</p>
                <p className="font-bold text-[#1F1B18]">{receipt?.member?.name}</p>
                <p className="font-mono-id text-xs text-[#5A524B]">{receipt?.member?.memberNumber}</p>
              </div>
              <div>
                <p className="text-xs text-[#5A524B]">Loan Account</p>
                <p className="font-mono-id font-bold text-[#1F1B18]">{receipt?.loan?.loanNumber}</p>
                <p className="text-xs text-[#5A524B]">
                  Date: {formatDateTime(receipt?.receipt?.paymentDate)}
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-[#FAF7F1] border border-[#E8E1D8] p-4 space-y-2 text-sm tabular-nums">
              <div className="flex justify-between">
                <span>Principal Paid</span>
                <span className="font-semibold">{formatKES(receipt?.receipt?.principalPaid)}</span>
              </div>
              <div className="flex justify-between">
                <span>Interest Paid</span>
                <span className="font-semibold">{formatKES(receipt?.receipt?.interestPaid)}</span>
              </div>
              <div className="flex justify-between">
                <span>Penalty Settled</span>
                <span className="font-semibold">{formatKES(receipt?.receipt?.penaltyPaid)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#D7BE9D] text-base font-bold text-[#493326]">
                <span>Total Amount Paid</span>
                <span>{formatKES(receipt?.receipt?.amountPaid)}</span>
              </div>
              <div className="flex justify-between text-xs text-[#5A524B] pt-1">
                <span>Remaining Loan Balance</span>
                <span className="font-semibold">{formatKES(receipt?.loan?.principalBalance)}</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 justify-end print:hidden">
              <Button variant="outline" icon={Printer} onClick={handlePrintReceipt}>
                Print Receipt
              </Button>
              <Button icon={FileText} onClick={handleNewRepayment}>
                Process Another Repayment
              </Button>
            </div>
          </Card>
        </div>
      )}

      {reverseTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-ink-800 rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#E8E1D8]">
            <h3 className="font-display font-bold text-lg text-[#1F1B18] dark:text-ivory">
              Reverse Repayment {reverseTarget.reference}
            </h3>
            <p className="text-xs text-[#5A524B] dark:text-ink-300">
              Reversing {formatKES(reverseTarget.amountPaid)} restores the loan balance, schedules, and posts a compensating GL entry under Maker-Checker control.
            </p>
            <form onSubmit={handleConfirmReverse} className="space-y-3">
              <textarea
                required
                minLength={5}
                rows={3}
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="Enter reason for reversal (minimum 5 characters)..."
                className="w-full px-3 py-2 border border-[#D7BE9D] rounded-xl text-sm"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setReverseTarget(null)}>Cancel</Button>
                <Button type="submit" loading={reversing}>Confirm Reversal</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default LoanRepayment;

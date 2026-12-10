import { useState, useEffect, useRef, useMemo } from 'react'
import { toast } from 'react-toastify'
import {
  Plus, Eye, Check, X, ShieldCheck, CheckCircle2, Clock,
  AlertCircle, FileCheck2, Calculator, UploadCloud,
} from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import LoanDocumentChecklist from '../../components/loans/LoanDocumentChecklist'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatKES, formatDate } from '../../utils/format'
import { calculateLoanQuote } from '../../utils/loanCalculator'
import { createIdempotencyKey, formatErrorMessage, parseApiError } from '../../utils/apiError'

const buildMemberMilestones = (loan) => {
  const m = loan?.milestones || {}
  const raw = String(loan?.rawStatus || loan?.status || '').toUpperCase()
  const isRejected = raw === 'REJECTED'
  const isDisbursed = ['DISBURSED', 'ACTIVE', 'PAID_OFF', 'COMPLETED', 'DEFAULTED', 'RESTRUCTURED'].includes(raw)
  const isPaidOff = raw === 'PAID_OFF' || raw === 'COMPLETED'
  const isApproved = raw === 'APPROVED' || isDisbursed
  const isReturned = !!m.isReturned
  const docSummary = m.documentSummary || {}
  const uploadedCount = (loan?.uploadedDocuments?.length || 0) || ((docSummary.uploaded || 0) + (docSummary.complete || 0))
  const docsVerified = Boolean(loan?.detailsVerified) || (docSummary.complete || 0) > 0

  let stageHolder = 'Waiting for Your ID / KRA Upload'
  let nextAction = 'Upload your National ID card or KRA PIN form below so the Administrator can process your loan.'

  if (isRejected) {
    stageHolder = 'Application Rejected'
    nextAction = m.decisionNotes
      ? `Reason: ${m.decisionNotes}`
      : 'Your loan application was declined. You may contact the SACCO or submit a new application when ready.'
  } else if (isPaidOff) {
    stageHolder = 'Loan Completed'
    nextAction = 'Your loan has been fully repaid.'
  } else if (isDisbursed) {
    stageHolder = 'Loan Disbursed (Active)'
    nextAction = 'Your loan has been released. Check your repayment schedule below.'
  } else if (isReturned) {
    stageHolder = 'Document Returned — Action Required'
    nextAction = 'Please re-upload the returned ID card or KRA document below so processing can continue.'
  } else if (isApproved && docsVerified) {
    stageHolder = 'Approved & Verified — Ready for Release'
    nextAction = 'Your documents are verified and your loan is approved for disbursement.'
  } else if (isApproved && uploadedCount > 0) {
    stageHolder = 'Approved — Document Processing'
    nextAction = 'Your uploaded document is being processed by the Administrator before loan release.'
  } else if (isApproved) {
    stageHolder = 'Approved — Upload ID Card or KRA Form'
    nextAction = 'Your loan is approved! Upload your National ID card or KRA PIN form below before receiving your loan.'
  } else if (uploadedCount > 0) {
    stageHolder = 'Document Processing & Admin Review'
    nextAction = 'Your ID/KRA document has been uploaded. Wait for Administrator review and approval.'
  }

  const steps = [
    {
      label: 'Application Submitted',
      detail: `Received via ${loan?.intakeChannel === 'MEMBER_PORTAL' ? 'Member Portal' : 'Staff Desk'}`,
      timestamp: m.appliedAt || loan?.applicationDate,
      state: 'done',
    },
    {
      label: 'Upload ID or KRA Form',
      detail: isReturned
        ? 'Document returned — please re-upload below'
        : uploadedCount > 0
          ? `${uploadedCount} verification document(s) uploaded`
          : 'Attach National ID card or KRA PIN certificate',
      timestamp: null,
      state: isReturned ? 'attention' : uploadedCount > 0 ? 'done' : 'current',
    },
    {
      label: isRejected ? 'Application Rejected' : 'Document Processing & Approval',
      detail: isRejected
        ? (m.decisionNotes || 'Declined during Administrator review')
        : isApproved && docsVerified
          ? 'Approved & ID/KRA verified'
          : isApproved
            ? 'Approved — waiting for ID/KRA processing'
            : 'Under Administrator review',
      timestamp: isRejected ? (m.decidedAt || m.approvedAt) : (loan?.detailsVerifiedAt || m.approvedAt),
      state: isRejected ? 'rejected' : isApproved && docsVerified ? 'done' : uploadedCount > 0 || isApproved ? 'current' : 'upcoming',
    },
    {
      label: 'Receive Loan / Disbursement',
      detail: isPaidOff
        ? 'Loan cleared in full'
        : isDisbursed
          ? 'Funds released — repayment schedule active'
          : isRejected
            ? 'Application closed'
            : 'Released after approval & document verification',
      timestamp: m.disbursedAt || null,
      state: isDisbursed ? 'done' : isRejected ? 'rejected' : isApproved && docsVerified ? 'current' : 'upcoming',
    },
  ]

  return {
    stageHolder,
    nextAction,
    steps,
    uploadedCount,
    docsVerified,
    returnedItems: docSummary.returnedItems || [],
    decisionNotes: m.decisionNotes,
  }
}

const MemberLoans = () => {
  const [myLoans, setMyLoans] = useState([])
  const [products, setProducts] = useState([])
  const [guarantors, setGuarantors] = useState([])
  const [loading, setLoading] = useState(true)
  const [showApply, setShowApply] = useState(false)
  const [selectedLoanId, setSelectedLoanId] = useState(null)
  const [scheduleData, setScheduleData] = useState(null)
  const [form, setForm] = useState({
    loanProductId: '',
    principalAmount: '',
    termMonths: 12,
    purpose: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const idempotencyKeyRef = useRef(null)

  const loadAll = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [lRes, pRes, gRes] = await Promise.all([
        api.get('/api/v1/loans/my?limit=50'),
        api.get('/api/v1/loans/products'),
        api.get('/api/v1/loans/guarantors/my?limit=50'),
      ])
      const loadedLoans = lRes.data?.data || []
      setMyLoans(loadedLoans)
      if (loadedLoans.length > 0) {
        setSelectedLoanId((prev) => prev || loadedLoans[0].id)
      }
      const prods = pRes.data?.data || []
      setProducts(prods)
      if (!form.loanProductId && prods.length > 0) {
        const smallholder = prods.find((p) => String(p.code || '').toUpperCase() === 'LN-SHB') || prods[0]
        setForm((f) => ({ ...f, loanProductId: smallholder.id }))
      }
      setGuarantors(gRes.data?.data || [])
    } catch (err) {
      const parsed = parseApiError(err)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load your loan portfolio'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const trackedLoan = useMemo(
    () => myLoans.find((item) => item.id === selectedLoanId) || null,
    [myLoans, selectedLoanId]
  )

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === String(form.loanProductId)) || products[0] || null,
    [products, form.loanProductId]
  )

  const liveQuote = useMemo(
    () => calculateLoanQuote(
      form.principalAmount,
      selectedProduct?.interestRate ?? 8,
      selectedProduct?.interestMethod || 'reducing_balance',
      form.termMonths
    ),
    [form.principalAmount, form.termMonths, selectedProduct]
  )

  const quickAmounts = useMemo(() => {
    const presets = [1000, 3000, 5000, 15000, 50000, 100000]
    if (!selectedProduct) return presets
    const min = Number(selectedProduct.minAmount || 0)
    const max = Number(selectedProduct.maxAmount || Number.MAX_SAFE_INTEGER)
    return presets.filter((val) => val >= min && val <= max)
  }, [selectedProduct])

  const submitApplication = async (e) => {
    e.preventDefault()
    if (submitting) return
    const prod = selectedProduct
    const amountNum = Number(form.principalAmount)
    const termNum = parseInt(form.termMonths, 10)

    if (!prod?.id) {
      toast.error('Please select a loan product.')
      return
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      toast.error('Please enter a valid requested loan amount.')
      return
    }
    if (amountNum < Number(prod.minAmount || 0) || amountNum > Number(prod.maxAmount || Number.MAX_SAFE_INTEGER)) {
      toast.error(`Loan amount for ${prod.name} must be between ${formatKES(prod.minAmount)} and ${formatKES(prod.maxAmount)}.`)
      return
    }
    if (!Number.isFinite(termNum) || termNum < (prod.minTermMonths || 1) || termNum > (prod.maxTermMonths || 60)) {
      toast.error(`Repayment period for ${prod.name} must be between ${prod.minTermMonths || 1} and ${prod.maxTermMonths || 60} months.`)
      return
    }

    setSubmitting(true)
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey('MEMLOAN')
    }
    try {
      const res = await api.post('/api/v1/loans/apply', {
        loanProductId: prod.id,
        principalAmount: amountNum,
        termMonths: termNum,
        purpose: form.purpose.trim(),
        disbursementMethod: 'account_credit',
        intakeChannel: 'MEMBER_PORTAL',
      }, {
        headers: {
          'Idempotency-Key': idempotencyKeyRef.current,
        },
      })
      idempotencyKeyRef.current = null
      toast.success('Loan request submitted! Please upload your National ID card or KRA PIN form below to verify.')
      setShowApply(false)
      setForm((prev) => ({ ...prev, principalAmount: '', purpose: '' }))
      if (res.data?.data?.id) setSelectedLoanId(res.data.data.id)
      loadAll()
    } catch (err) {
      const parsed = parseApiError(err)
      if (!parsed.isFinancialUnknown) idempotencyKeyRef.current = null
      toast.error(formatErrorMessage(parsed, 'Could not submit loan application'))
    } finally {
      setSubmitting(false)
    }
  }

  const openSchedule = async (loan) => {
    try {
      const res = await api.get(`/api/v1/loans/${loan.id}/schedule`)
      setScheduleData(res.data?.data || null)
    } catch {
      toast.error('Could not load repayment schedule')
    }
  }

  const respondGuarantor = async (id, action) => {
    try {
      await api.patch(`/api/v1/loans/guarantors/${id}/${action}`, {})
      toast.success(`Guarantor request ${action === 'accept' ? 'accepted' : 'declined'}`)
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Action failed'))
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Loans &amp; Guarantor Commitments"
        subtitle="Apply for affordable smallholder &amp; personal loans, calculate interest immediately, and upload your ID or KRA form"
        actions={<Button icon={Plus} onClick={() => setShowApply((s) => !s)}>{showApply ? 'Cancel Application' : 'Apply for a Loan'}</Button>}
      />
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadAll} />}

      {showApply && (
        <Card title="Loan Application &amp; Instant Interest Calculator">
          <form onSubmit={submitApplication} className="space-y-5 text-sm">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-[#746C64]">Loan Product</label>
                <select
                  required
                  value={form.loanProductId}
                  onChange={(e) => setForm({ ...form, loanProductId: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1 bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.interestRate}% p.a. · {formatKES(p.minAmount)} – {formatKES(p.maxAmount)})
                    </option>
                  ))}
                </select>
                {selectedProduct && (
                  <p className="text-[11px] text-[#746C64] mt-1">
                    {Number(selectedProduct.multiplierOfSavings || 0) <= 0
                      ? 'Open access smallholder tier (no fixed savings multiplier requirement).'
                      : `Savings multiplier cap: ${selectedProduct.multiplierOfSavings}x active savings.`}{' '}
                    Term: {selectedProduct.minTermMonths || 1}–{selectedProduct.maxTermMonths || 60} months.
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-[#746C64]">Amount Requested (KES — Manual Entry)</label>
                <input
                  required
                  type="number"
                  step="any"
                  min={selectedProduct?.minAmount ?? 100}
                  max={selectedProduct?.maxAmount || undefined}
                  placeholder={`Enter amount (${formatKES(selectedProduct?.minAmount || 500)} min)`}
                  value={form.principalAmount}
                  onChange={(e) => setForm({ ...form, principalAmount: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1 font-semibold tabular-nums"
                />
                {quickAmounts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {quickAmounts.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setForm({ ...form, principalAmount: String(amt) })}
                        className="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[#FAF7F1] border border-[#E8E1D8] hover:border-[#79563F] text-[#493326]"
                      >
                        {formatKES(amt)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-[#746C64]">Repayment Period (Months — Manual Entry)</label>
                <input
                  required
                  type="number"
                  min={selectedProduct?.minTermMonths || 1}
                  max={selectedProduct?.maxTermMonths || 60}
                  value={form.termMonths}
                  onChange={(e) => setForm({ ...form, termMonths: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1 tabular-nums"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#746C64]">Loan Purpose</label>
                <input
                  required
                  minLength={10}
                  placeholder="e.g. Stock restocking for retail kiosk, farm inputs, or school fees"
                  value={form.purpose}
                  onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#D7BE9D] space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-bold text-[#493326] dark:text-[#D7BE9D] flex items-center gap-1.5 uppercase">
                  <Calculator size={14} /> Instant Loan Interest &amp; Repayment Breakdown
                </span>
                <span className="text-xs font-semibold text-[#746C64] dark:text-ink-300">
                  {liveQuote.annualRate}% p.a. ({liveQuote.interestMethod === 'flat' ? 'Flat Rate' : 'Reducing Balance'})
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div className="p-2.5 rounded-lg bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700">
                  <p className="text-[11px] text-[#746C64]">Principal</p>
                  <p className="font-bold text-[#292521] dark:text-ivory tabular-nums">{formatKES(liveQuote.principal)}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700">
                  <p className="text-[11px] text-[#746C64]">Calculated Interest</p>
                  <p className="font-bold text-[#79563F] dark:text-[#D7BE9D] tabular-nums">{formatKES(liveQuote.totalInterest)}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700">
                  <p className="text-[11px] text-[#746C64]">Total Repayable</p>
                  <p className="font-bold text-[#292521] dark:text-ivory tabular-nums">{formatKES(liveQuote.totalRepayable)}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700">
                  <p className="text-[11px] text-[#746C64]">Est. Monthly Installment</p>
                  <p className="font-bold text-[#287A52] dark:text-[#4ADE80] tabular-nums">{formatKES(liveQuote.monthlyInstallment)}</p>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] text-xs flex items-start gap-2.5">
              <UploadCloud size={16} className="text-[#493326] shrink-0 mt-0.5" />
              <p className="text-[#493326]">
                After clicking <strong>Submit Loan Application</strong>, simply upload your <strong>National ID card</strong> or <strong>KRA PIN form</strong> below and wait for document verification and final approval.
              </p>
            </div>

            <div className="flex justify-end">
              <Button type="submit" loading={submitting}>Submit Loan Application</Button>
            </div>
          </form>
        </Card>
      )}

      <Card title="My Loan Applications &amp; Active Facilities">
        {loading ? (
          <p className="text-sm text-[#746C64] py-4">Loading your loans...</p>
        ) : myLoans.length === 0 ? (
          <p className="text-sm text-[#746C64] py-4">You have no loan applications or active loans yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                  <th className="p-3">Reference</th>
                  <th className="p-3">Product</th>
                  <th className="p-3 text-right">Principal</th>
                  <th className="p-3 text-right">Total Repayable</th>
                  <th className="p-3">Term</th>
                  <th className="p-3">Applied</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Docs &amp; Schedule</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {myLoans.map((l) => (
                  <tr key={l.id} className={selectedLoanId === l.id ? 'bg-[#FAF7F1]' : ''}>
                    <td className="p-3 font-mono font-bold text-xs">{l.loanNumber}</td>
                    <td className="p-3 text-xs">{l.product?.name || l.type}</td>
                    <td className="p-3 text-right font-bold tabular-nums">{formatKES(l.principalAmount)}</td>
                    <td className="p-3 text-right tabular-nums">{formatKES(l.totalRepayable)}</td>
                    <td className="p-3 text-xs">{l.termMonths} mo</td>
                    <td className="p-3 text-xs">{formatDate(l.applicationDate)}</td>
                    <td className="p-3"><Badge>{l.status}</Badge></td>
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <button onClick={() => setSelectedLoanId(l.id)} className="text-xs font-bold text-[#493326] hover:underline flex items-center gap-1">
                          <FileCheck2 size={13} /> Upload ID / KRA
                        </button>
                        <button onClick={() => openSchedule(l)} className="text-xs font-bold text-[#79563F] hover:underline flex items-center gap-1">
                          <Eye size={13} /> Schedule
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {trackedLoan && (() => {
        const tracker = buildMemberMilestones(trackedLoan)
        const canUploadDocs = !['disbursed', 'completed', 'rejected'].includes(trackedLoan.status)
        return (
          <div className="space-y-4">
            <Card title={`Application Progress: ${trackedLoan.loanNumber} (${trackedLoan.product?.name || trackedLoan.type})`}>
              <div
                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 text-xs ${
                  trackedLoan.status === 'rejected'
                    ? 'bg-[#FDECEC] border-[#F7C5C5] text-[#B42318]'
                    : 'bg-[#FAF7F1] dark:bg-ink-900/60 border-[#E8E1D8] dark:border-ink-700'
                }`}
              >
                <div>
                  <span className="uppercase font-semibold">Status: </span>
                  <span className="font-bold">{tracker.stageHolder}</span>
                </div>
                <div className="font-medium">{tracker.nextAction}</div>
              </div>

              {(tracker.returnedItems.length > 0 || (tracker.decisionNotes && trackedLoan.status !== 'rejected')) && (
                <div className="mb-4 p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 text-xs space-y-1">
                  <p className="font-bold text-[#9A5B13] dark:text-[#FCD34D]">Officer / Decision Notes</p>
                  {tracker.decisionNotes && <p className="text-[#292521] dark:text-ivory">{tracker.decisionNotes}</p>}
                  {tracker.returnedItems.map((ri, idx) => (
                    <p key={idx} className="text-[#B42318] dark:text-[#FCA5A5] font-medium">
                      • {ri.label}: {ri.reason}
                    </p>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                {tracker.steps.map((st, idx) => (
                  <div
                    key={st.label}
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      st.state === 'current'
                        ? 'bg-[#FAF7F1] dark:bg-ink-900/80 border-[#493326] dark:border-[#D7BE9D]'
                        : 'bg-white dark:bg-ink-800 border-[#E8E1D8] dark:border-ink-700'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold text-[#292521] dark:text-ivory">
                      <span>{idx + 1}. {st.label}</span>
                      {st.state === 'done' ? (
                        <CheckCircle2 size={14} className="text-[#287A52] dark:text-[#4ADE80]" />
                      ) : st.state === 'attention' || st.state === 'rejected' ? (
                        <AlertCircle size={14} className="text-[#B42318] dark:text-[#FCA5A5]" />
                      ) : (
                        <Clock size={14} className="text-[#79563F] dark:text-[#D7BE9D]" />
                      )}
                    </div>
                    <p className="text-[#746C64] dark:text-ink-300">{st.detail}</p>
                    {st.timestamp && (
                      <p className="text-[11px] font-mono text-[#746C64] dark:text-ink-300 tabular-nums">{formatDate(st.timestamp)}</p>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            <LoanDocumentChecklist
              loanId={trackedLoan.applicationId || trackedLoan.id}
              canReview={false}
              canUpload={canUploadDocs}
              onUpdated={loadAll}
            />
          </div>
        )
      })()}

      {scheduleData && (
        <Card title={`Repayment Schedule: ${scheduleData.loan?.loanNumber}`}>
          <div className="flex justify-end mb-2">
            <button onClick={() => setScheduleData(null)} className="text-xs font-bold text-[#746C64] hover:underline">Close Schedule</button>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b bg-[#FAF7F1] uppercase text-[#746C64]">
                  <th className="p-2">#</th>
                  <th className="p-2">Due Date</th>
                  <th className="p-2 text-right">Total Due</th>
                  <th className="p-2 text-right">Principal</th>
                  <th className="p-2 text-right">Interest</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(scheduleData.schedule || []).map((s) => (
                  <tr key={s.installmentNumber}>
                    <td className="p-2">{s.installmentNumber}</td>
                    <td className="p-2">{formatDate(s.dueDate)}</td>
                    <td className="p-2 text-right font-bold">{formatKES(s.dueAmount)}</td>
                    <td className="p-2 text-right">{formatKES(s.principalDue)}</td>
                    <td className="p-2 text-right">{formatKES(s.interestDue)}</td>
                    <td className="p-2"><Badge>{s.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title="My Guarantor Commitments">
        {guarantors.length === 0 ? (
          <p className="text-xs text-[#746C64] py-3 flex items-center gap-2">
            <ShieldCheck size={15} className="text-[#79563F]" /> You currently have no guarantor requests or commitments.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {guarantors.map((g) => (
              <div key={g.id} className="flex flex-wrap justify-between items-center p-3 rounded-xl bg-[#FAF7F1] border gap-2">
                <div>
                  <p className="font-bold">
                    Borrower: {g.loan?.member?.firstName} {g.loan?.member?.lastName} ({g.loan?.loanNumber})
                  </p>
                  <p className="text-[#746C64]">Guaranteed Amount: {formatKES(g.amountGuaranteed)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge>{g.status}</Badge>
                  {g.status === 'pending' && (
                    <>
                      <Button size="sm" icon={Check} onClick={() => respondGuarantor(g.id, 'accept')}>Accept</Button>
                      <Button size="sm" variant="outline" icon={X} onClick={() => respondGuarantor(g.id, 'decline')}>Decline</Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

export default MemberLoans

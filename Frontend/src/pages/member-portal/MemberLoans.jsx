import { useState, useEffect, useRef, useMemo } from 'react'
import { toast } from 'react-toastify'
import {
  Plus, Eye, Check, X, ShieldCheck, CheckCircle2, Clock,
  AlertCircle, FileCheck2, Calculator, UserCheck,
} from 'lucide-react'
import api from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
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
  const isVerified = raw === 'VERIFIED' || isApproved
  const isReturned = !!m.isReturned
  const missingDocs = m.documentSummary?.missing || 0
  const returnedDocs = m.documentSummary?.returned || 0
  const memberConfirmed = Boolean(loan?.detailsConfirmedByMember)
  const adminVerified = Boolean(loan?.detailsVerified)

  let stageHolder = 'Administrator / Loan Officer Desk'
  let nextAction = 'Your application is awaiting review and approval.'

  if (isRejected) {
    stageHolder = 'Closed (Declined)'
    nextAction = m.decisionNotes
      ? `Decision notice: ${m.decisionNotes}`
      : 'Contact your SACCO branch or Administrator for guidance before re-applying.'
  } else if (isPaidOff) {
    stageHolder = 'Completed'
    nextAction = 'Your loan has been fully settled.'
  } else if (isDisbursed) {
    stageHolder = 'Active Repayment'
    nextAction = 'View your repayment schedule and keep up with due installments.'
  } else if (isApproved && (!memberConfirmed || missingDocs > 0 || returnedDocs > 0)) {
    stageHolder = 'Your Action Required (Post-Approval Verification)'
    nextAction = 'Loan approved! Verify your personal/business details and upload all required supporting documents below before disbursement.'
  } else if (isApproved && !adminVerified) {
    stageHolder = 'Administrator Verification Desk'
    nextAction = 'Details and documents submitted. Awaiting final Administrator verification before releasing funds.'
  } else if (isApproved && adminVerified) {
    stageHolder = 'Finance / Disbursement Desk'
    nextAction = 'Details and documents verified. Finance is releasing your approved loan.'
  } else if (isReturned) {
    stageHolder = 'Your Action Required (Applicant)'
    nextAction = 'Please upload or correct the returned item(s) below so verification can proceed.'
  } else if (missingDocs > 0 || !memberConfirmed) {
    stageHolder = 'Admin Approval & Document Upload'
    nextAction = 'Admin can approve your application right away, and you can confirm your details and upload required documents below.'
  } else if (isVerified) {
    stageHolder = 'Administrator / Credit Committee'
    nextAction = 'Documents checked. Awaiting authorization decision.'
  }

  const steps = [
    {
      label: 'Application Submitted',
      detail: `Received via ${loan?.intakeChannel === 'MEMBER_PORTAL' ? 'Member Portal' : 'Staff-Assisted Desk'}`,
      timestamp: m.appliedAt || loan?.applicationDate,
      state: 'done',
    },
    {
      label: isRejected ? 'Application Declined' : 'Admin Review & Approval',
      detail: isRejected
        ? (m.decisionNotes || 'Declined during review')
        : isApproved
          ? 'Approved — proceed to final verification'
          : 'Visible on Administrator dashboard for approval decision',
      timestamp: isRejected ? (m.decidedAt || m.approvedAt) : m.approvedAt,
      state: isRejected ? 'rejected' : isApproved ? 'done' : 'current',
    },
    {
      label: 'Details & Document Verification',
      detail: adminVerified
        ? 'Member details & required documents verified by Admin'
        : isReturned
          ? 'Returned for missing/corrected documents'
          : (memberConfirmed && missingDocs === 0)
            ? 'Submitted by member — awaiting Admin verification'
            : 'Confirm personal/business details & upload required docs',
      timestamp: loan?.detailsVerifiedAt || m.assessedAt || null,
      state: isReturned ? 'attention' : adminVerified ? 'done' : isApproved ? 'current' : 'upcoming',
    },
    {
      label: 'Disbursement & Active Loan',
      detail: isPaidOff
        ? 'Loan cleared & paid in full'
        : isDisbursed
          ? 'Disbursed to account. Repayment schedule active.'
          : 'Released after details & document verification',
      timestamp: m.disbursedAt || null,
      state: isDisbursed ? 'done' : adminVerified && isApproved ? 'current' : 'upcoming',
    },
  ]

  return { stageHolder, nextAction, steps, returnedItems: m.documentSummary?.returnedItems || [], decisionNotes: m.decisionNotes }
}

const emptyDetails = {
  fullName: '',
  phone: '',
  email: '',
  nationalId: '',
  occupationOrBusiness: '',
  monthlyIncome: '',
  physicalAddress: '',
  payoutMethod: 'account_credit',
  mpesaPhone: '',
}

const MemberLoans = () => {
  const { user } = useAuth()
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
    confirmAccuracy: true,
  })
  const [applyDetails, setApplyDetails] = useState(emptyDetails)
  const [verifyDetailsForm, setVerifyDetailsForm] = useState(emptyDetails)
  const [savingDetails, setSavingDetails] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const idempotencyKeyRef = useRef(null)

  const prefillProfile = async () => {
    try {
      const meRes = await api.get('/api/v1/auth/me')
      const me = meRes.data?.data || {}
      let memberProf = null
      if (user?.memberId) {
        const mRes = await api.get(`/api/v1/members/${user.memberId}/profile`).catch(() => null)
        memberProf = mRes?.data?.data || null
      }
      const next = {
        fullName: memberProf?.fullName || `${me.firstName || user?.firstName || ''} ${me.lastName || user?.lastName || ''}`.trim() || user?.name || '',
        phone: memberProf?.phone || me.phone || user?.phone || '',
        email: memberProf?.email || me.email || user?.email || '',
        nationalId: memberProf?.nationalId || '',
        occupationOrBusiness: memberProf?.occupation || memberProf?.employer || '',
        monthlyIncome: memberProf?.monthlyIncome || '',
        physicalAddress: memberProf?.address || '',
        payoutMethod: 'account_credit',
        mpesaPhone: memberProf?.phone || me.phone || user?.phone || '',
      }
      setApplyDetails((prev) => ({
        fullName: prev.fullName || next.fullName,
        phone: prev.phone || next.phone,
        email: prev.email || next.email,
        nationalId: prev.nationalId || next.nationalId,
        occupationOrBusiness: prev.occupationOrBusiness || next.occupationOrBusiness,
        monthlyIncome: prev.monthlyIncome || next.monthlyIncome,
        physicalAddress: prev.physicalAddress || next.physicalAddress,
        payoutMethod: prev.payoutMethod || next.payoutMethod,
        mpesaPhone: prev.mpesaPhone || next.mpesaPhone,
      }))
    } catch {
      // Ignore profile prefill failure
    }
  }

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
    prefillProfile()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const trackedLoan = useMemo(
    () => myLoans.find((item) => item.id === selectedLoanId) || null,
    [myLoans, selectedLoanId]
  )

  useEffect(() => {
    if (!trackedLoan) return
    const saved = trackedLoan.applicantDetails || {}
    setVerifyDetailsForm({
      fullName: saved.fullName || applyDetails.fullName || '',
      phone: saved.phone || applyDetails.phone || '',
      email: saved.email || applyDetails.email || '',
      nationalId: saved.nationalId || applyDetails.nationalId || '',
      occupationOrBusiness: saved.occupationOrBusiness || applyDetails.occupationOrBusiness || '',
      monthlyIncome: saved.monthlyIncome ?? applyDetails.monthlyIncome ?? '',
      physicalAddress: saved.physicalAddress || applyDetails.physicalAddress || '',
      payoutMethod: saved.payoutMethod || trackedLoan.disbursementMethod || 'account_credit',
      mpesaPhone: saved.mpesaPhone || saved.phone || applyDetails.phone || '',
    })
  }, [trackedLoan, applyDetails])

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
        disbursementMethod: applyDetails.payoutMethod || 'account_credit',
        intakeChannel: 'MEMBER_PORTAL',
        confirmAccuracy: form.confirmAccuracy,
        applicantDetails: {
          ...applyDetails,
          monthlyIncome: applyDetails.monthlyIncome !== '' ? Number(applyDetails.monthlyIncome) : null,
        },
      }, {
        headers: {
          'Idempotency-Key': idempotencyKeyRef.current,
        },
      })
      idempotencyKeyRef.current = null
      toast.success('Loan application submitted! Your details are now visible to the Administrator for review.')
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

  const saveVerificationDetails = async (e) => {
    e.preventDefault()
    if (!trackedLoan || savingDetails) return
    setSavingDetails(true)
    try {
      const targetId = trackedLoan.applicationId || trackedLoan.id
      await api.patch(`/api/v1/loans/${targetId}/applicant-details`, {
        ...verifyDetailsForm,
        monthlyIncome: verifyDetailsForm.monthlyIncome !== '' ? Number(verifyDetailsForm.monthlyIncome) : null,
        confirmAccuracy: true,
      })
      toast.success('Details verified and saved. Make sure required documents below are uploaded for Admin sign-off.')
      await loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to save verification details'))
    } finally {
      setSavingDetails(false)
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
        subtitle="Apply for affordable smallholder &amp; personal loans, preview instant interest, and complete verification"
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

            <div className="p-4 rounded-xl bg-white dark:bg-ink-900/40 border border-[#E8E1D8] dark:border-ink-700 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <p className="text-xs font-bold text-[#493326] dark:text-[#D7BE9D] flex items-center gap-1.5 uppercase">
                  <UserCheck size={14} /> Your Personal &amp; Business Details (Submitted for Verification)
                </p>
                <span className="text-[11px] text-[#746C64]">Also editable after approval before disbursement</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-[#746C64]">Full Name</label>
                  <input
                    required
                    value={applyDetails.fullName}
                    onChange={(e) => setApplyDetails({ ...applyDetails, fullName: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#746C64]">Phone Number</label>
                  <input
                    required
                    value={applyDetails.phone}
                    onChange={(e) => setApplyDetails({ ...applyDetails, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#746C64]">National ID / Passport No</label>
                  <input
                    required
                    value={applyDetails.nationalId}
                    onChange={(e) => setApplyDetails({ ...applyDetails, nationalId: e.target.value })}
                    placeholder="e.g. 32456789"
                    className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#746C64]">Business / Occupation Type</label>
                  <input
                    required
                    value={applyDetails.occupationOrBusiness}
                    onChange={(e) => setApplyDetails({ ...applyDetails, occupationOrBusiness: e.target.value })}
                    placeholder="e.g. Mama Mboga, Poultry Farming, Tailoring"
                    className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#746C64]">Est. Monthly Income (KES)</label>
                  <input
                    type="number"
                    min="0"
                    value={applyDetails.monthlyIncome}
                    onChange={(e) => setApplyDetails({ ...applyDetails, monthlyIncome: e.target.value })}
                    placeholder="e.g. 25000"
                    className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#746C64]">Location / Business Address</label>
                  <input
                    required
                    value={applyDetails.physicalAddress}
                    onChange={(e) => setApplyDetails({ ...applyDetails, physicalAddress: e.target.value })}
                    placeholder="e.g. Kisii Town, Daraja Mbili"
                    className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#292521] pt-1">
                <input
                  type="checkbox"
                  checked={form.confirmAccuracy}
                  onChange={(e) => setForm({ ...form, confirmAccuracy: e.target.checked })}
                />
                <span>I confirm my personal and business details above are accurate for Administrator verification.</span>
              </label>
            </div>

            {selectedProduct?.requiredDocuments?.length > 0 && (
              <div className="p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] text-xs space-y-1">
                <p className="font-bold text-[#493326]">Required Supporting Documents ({selectedProduct.name}):</p>
                <ul className="list-disc pl-4 text-[#746C64]">
                  {selectedProduct.requiredDocuments.map((d) => (
                    <li key={d.type}>{d.label} ({d.required ? 'Required' : 'Optional'})</li>
                  ))}
                </ul>
                <p className="text-[11px] text-[#746C64]">Upload documents immediately after clicking Submit (or right after Admin approval).</p>
              </div>
            )}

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
                  <th className="p-3">Progress &amp; Schedule</th>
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
                          <FileCheck2 size={13} /> Verify &amp; Docs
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
        const canEditVerification = ['pending', 'under_review', 'approved'].includes(trackedLoan.status)
        return (
          <div className="space-y-4">
            <Card title={`Application Progress: ${trackedLoan.loanNumber} (${trackedLoan.product?.name || trackedLoan.type})`}>
              <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 text-xs">
                <div>
                  <span className="text-[#746C64] dark:text-ink-300 uppercase font-semibold">Current Stage: </span>
                  <span className="font-bold text-[#493326] dark:text-[#D7BE9D]">{tracker.stageHolder}</span>
                </div>
                <div className="text-[#292521] dark:text-ivory font-medium">Next Step: {tracker.nextAction}</div>
              </div>

              {(tracker.returnedItems.length > 0 || tracker.decisionNotes) && (
                <div className="mb-4 p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 text-xs space-y-1">
                  <p className="font-bold text-[#9A5B13] dark:text-[#FCD34D]">Officer / Decision Instructions</p>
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

            {canEditVerification && (
              <Card title="Verify Personal &amp; Business Details Before Disbursement">
                <form onSubmit={saveVerificationDetails} className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E8E1D8]">
                    <p className="text-[#746C64]">
                      Review and confirm your details below so the Administrator can verify them together with your uploaded documents before releasing funds.
                    </p>
                    <span
                      className={`px-2.5 py-1 rounded-full font-bold ${
                        trackedLoan.detailsVerified
                          ? 'bg-[#EAF5EF] text-[#287A52]'
                          : trackedLoan.detailsConfirmedByMember
                            ? 'bg-[#EEF2F6] text-[#355070]'
                            : 'bg-[#FEF6EB] text-[#9A5B13]'
                      }`}
                    >
                      {trackedLoan.detailsVerified
                        ? 'Admin Verified'
                        : trackedLoan.detailsConfirmedByMember
                          ? 'Confirmed — Pending Admin Verification'
                          : 'Confirmation Required'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold text-[#746C64]">Full Name</label>
                      <input
                        required
                        value={verifyDetailsForm.fullName}
                        onChange={(e) => setVerifyDetailsForm({ ...verifyDetailsForm, fullName: e.target.value })}
                        className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#746C64]">Phone Number</label>
                      <input
                        required
                        value={verifyDetailsForm.phone}
                        onChange={(e) => setVerifyDetailsForm({ ...verifyDetailsForm, phone: e.target.value })}
                        className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#746C64]">National ID / KRA PIN</label>
                      <input
                        required
                        value={verifyDetailsForm.nationalId}
                        onChange={(e) => setVerifyDetailsForm({ ...verifyDetailsForm, nationalId: e.target.value })}
                        className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#746C64]">Business / Occupation</label>
                      <input
                        required
                        value={verifyDetailsForm.occupationOrBusiness}
                        onChange={(e) => setVerifyDetailsForm({ ...verifyDetailsForm, occupationOrBusiness: e.target.value })}
                        className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#746C64]">Monthly Income (KES)</label>
                      <input
                        type="number"
                        min="0"
                        value={verifyDetailsForm.monthlyIncome}
                        onChange={(e) => setVerifyDetailsForm({ ...verifyDetailsForm, monthlyIncome: e.target.value })}
                        className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#746C64]">Physical / Business Location</label>
                      <input
                        required
                        value={verifyDetailsForm.physicalAddress}
                        onChange={(e) => setVerifyDetailsForm({ ...verifyDetailsForm, physicalAddress: e.target.value })}
                        className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl mt-1"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button type="submit" size="sm" icon={UserCheck} loading={savingDetails}>
                      {trackedLoan.detailsConfirmedByMember ? 'Update & Re-confirm Details' : 'Verify & Confirm My Details'}
                    </Button>
                  </div>
                </form>
              </Card>
            )}

            <LoanDocumentChecklist
              loanId={trackedLoan.applicationId || trackedLoan.id}
              canReview={false}
              canUpload={canEditVerification}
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

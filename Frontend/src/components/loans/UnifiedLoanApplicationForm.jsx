import { useState, useEffect, useRef, useMemo } from 'react'
import { toast } from 'react-toastify'
import {
  Plus, ShieldCheck, Calculator, UploadCloud, UserCheck, FileText, Trash2, Info,
  Users, User, CreditCard, Receipt, ArrowLeft, ArrowRight, Check,
} from 'lucide-react'
import api from '../../services/api'
import Badge from '../common/Badge'
import Button from '../common/Button'
import InlineErrorAlert from '../errors/InlineErrorAlert'
import { formatKES } from '../../utils/format'
import { calculateLoanQuote } from '../../utils/loanCalculator'
import { createIdempotencyKey, formatErrorMessage, parseApiError } from '../../utils/apiError'
import {
  normalizeKenyanNationalId,
  normalizeKenyanKraPin,
  validateKenyanNationalId,
  validateKenyanKraPin,
  validateIdentityPair,
} from '../../utils/kenyanIdentity'
import {
  DECLARATION_VERSION,
  DECLARATION_STATEMENTS,
  DOC_UPLOAD_CATEGORIES,
  EMPTY_GUARANTOR_SLOT,
  formatFileSize,
  getQuickLoanAmounts,
  validateAndBuildDocQueueItems,
  uploadLoanDocumentQueue,
} from '../../utils/loanApplicationHelpers'

const WIZARD_STEPS = [
  {
    id: 1,
    pillLabel: 'Loan Details',
    heading: 'Loan Details & Borrower Identity',
    subtitle: 'Verified member details, loan product, requested amount, and identity verification.',
    icon: User,
  },
  {
    id: 2,
    pillLabel: 'Guarantors',
    heading: 'Guarantors & Deposit Cover',
    subtitle: 'Nominate active SACCO guarantors and verify eligibility before approval.',
    icon: Users,
  },
  {
    id: 3,
    pillLabel: 'Documents',
    heading: 'Supporting Documents',
    subtitle: 'Attach identification, tax, and income evidence in PDF, JPG, or PNG format.',
    icon: FileText,
  },
  {
    id: 4,
    pillLabel: 'Review & Submit',
    heading: 'Policy Review, Declaration & Submit',
    subtitle: 'Confirm loan summary, SACCO policy notice, and applicant declaration.',
    icon: Receipt,
  },
]

const resolveDefaultProductId = (products, initialProductId) => {
  if (!products.length) return ''
  if (initialProductId && products.some((p) => String(p.id) === String(initialProductId))) {
    return String(initialProductId)
  }
  const preferred = products.find((p) => String(p.code || '').toUpperCase() === 'LN-SHB') || products[0]
  return String(preferred.id)
}

const INPUT_CLS =
  'w-full bg-white dark:bg-ink-900 border border-[#E2DDD6] dark:border-ink-700 rounded-xl px-3.5 py-2.5 text-sm text-[#292521] dark:text-ivory focus:outline-none focus:ring-2 focus:ring-[#5B1D24]/25 focus:border-[#5B1D24] transition'
const READONLY_INPUT_CLS =
  'w-full bg-[#FAF7F1] dark:bg-ink-800 border border-[#E2DDD6] dark:border-ink-700 rounded-xl px-3.5 py-2.5 text-sm text-[#493326] dark:text-[#D7BE9D]'
const ERR_INPUT_CLS =
  'w-full bg-[#FEF3F2] border border-[#B42318] rounded-xl px-3.5 py-2.5 text-sm text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#B42318]/25'

const INITIAL_ERRORS = {
  memberId: '',
  loanProductId: '',
  principalAmount: '',
  termMonths: '',
  purpose: '',
  nationalId: '',
  kraPin: '',
  declaration: '',
}

const UnifiedLoanApplicationForm = ({
  staffMode = false,
  products = [],
  members = [],
  selectedMemberId = '',
  onSelectMember,
  memberContext = null,
  loadingMemberContext = false,
  initialProductId = '',
  initialPrincipalAmount = '',
  onSubmitted,
}) => {
  const [currentStep, setCurrentStep] = useState(1)
  const [maxVisitedStep, setMaxVisitedStep] = useState(1)
  const [advancingStep, setAdvancingStep] = useState(false)

  const [form, setForm] = useState({
    loanProductId: resolveDefaultProductId(products, initialProductId),
    principalAmount: initialPrincipalAmount ? String(initialPrincipalAmount) : '',
    termMonths: 12,
    purpose: '',
    nationalId: '',
    kraPin: '',
  })
  const [fieldErrors, setFieldErrors] = useState(INITIAL_ERRORS)
  const [guarantor1, setGuarantor1] = useState(EMPTY_GUARANTOR_SLOT)
  const [guarantor2, setGuarantor2] = useState(EMPTY_GUARANTOR_SLOT)
  const [docCategory, setDocCategory] = useState('IDENTITY_DOC')
  const [docCustomLabel, setDocCustomLabel] = useState('')
  const [queuedDocs, setQueuedDocs] = useState([])
  const [docQueueError, setDocQueueError] = useState('')
  const [uploadProgress, setUploadProgress] = useState(null)
  const [declarationAccepted, setDeclarationAccepted] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const idempotencyKeyRef = useRef(null)

  useEffect(() => {
    if (!products.length) return
    setForm((prev) => {
      if (prev.loanProductId && products.some((p) => String(p.id) === String(prev.loanProductId))) {
        return prev
      }
      return {
        ...prev,
        loanProductId: resolveDefaultProductId(products, initialProductId),
      }
    })
  }, [products, initialProductId])

  useEffect(() => {
    if (initialPrincipalAmount) {
      setForm((prev) => ({
        ...prev,
        principalAmount: prev.principalAmount || String(initialPrincipalAmount),
      }))
    }
  }, [initialPrincipalAmount])

  const selectedMemberRecord = useMemo(
    () => (staffMode ? members.find((m) => String(m.id) === String(selectedMemberId)) || null : null),
    [staffMode, members, selectedMemberId]
  )

  const profileNationalId = memberContext?.nationalId || selectedMemberRecord?.nationalId || ''
  const profileKraPin = memberContext?.kraPin || selectedMemberRecord?.kraPin || ''

  const hasVerifiedProfileId = useMemo(
    () => Boolean(profileNationalId && validateKenyanNationalId(profileNationalId).valid),
    [profileNationalId]
  )

  const hasVerifiedProfileKra = useMemo(
    () => Boolean(profileKraPin && validateKenyanKraPin(profileKraPin).valid),
    [profileKraPin]
  )

  useEffect(() => {
    const validId = hasVerifiedProfileId ? normalizeKenyanNationalId(profileNationalId) : ''
    const validKra = hasVerifiedProfileKra ? normalizeKenyanKraPin(profileKraPin) : ''
    if (staffMode) {
      setForm((prev) => ({ ...prev, nationalId: validId, kraPin: validKra }))
      setFieldErrors((prev) => ({ ...prev, nationalId: '', kraPin: '', memberId: '' }))
      setGuarantor1(EMPTY_GUARANTOR_SLOT())
      setGuarantor2(EMPTY_GUARANTOR_SLOT())
    } else if (validId || validKra) {
      setForm((prev) => ({
        ...prev,
        nationalId: prev.nationalId || validId,
        kraPin: prev.kraPin || validKra,
      }))
    }
  }, [staffMode, selectedMemberId, profileNationalId, profileKraPin, hasVerifiedProfileId, hasVerifiedProfileKra])

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === String(form.loanProductId)) || products[0] || null,
    [products, form.loanProductId]
  )

  const liveQuote = useMemo(
    () =>
      calculateLoanQuote(
        form.principalAmount,
        selectedProduct?.interestRate ?? 8,
        selectedProduct?.interestMethod || 'reducing_balance',
        form.termMonths
      ),
    [form.principalAmount, form.termMonths, selectedProduct]
  )

  const quickAmounts = useMemo(() => getQuickLoanAmounts(selectedProduct), [selectedProduct])

  const validateIdentityInputs = (nextId, nextKra) => {
    const idRes = validateKenyanNationalId(nextId)
    const kraRes = validateKenyanKraPin(nextKra)
    const idMsg = idRes.valid ? '' : idRes.message
    let kraMsg = kraRes.valid ? '' : kraRes.message
    if (idRes.valid && kraRes.valid) {
      const pairRes = validateIdentityPair(idRes.normalized, kraRes.normalized)
      if (!pairRes.valid) kraMsg = pairRes.message
    }
    setFieldErrors((prev) => ({ ...prev, nationalId: idMsg, kraPin: kraMsg }))
    return { valid: !idMsg && !kraMsg, idNormalized: idRes.normalized, kraNormalized: kraRes.normalized }
  }

  const verifyGuarantorSlot = async (slotIndex) => {
    const slot = slotIndex === 1 ? guarantor1 : guarantor2
    const otherSlot = slotIndex === 1 ? guarantor2 : guarantor1
    const setSlot = slotIndex === 1 ? setGuarantor1 : setGuarantor2
    const num = String(slot.memberNumber || '').trim().toUpperCase()

    if (staffMode && !selectedMemberId) {
      setFieldErrors((prev) => ({ ...prev, memberId: 'Select an active borrower first.' }))
      toast.error('Select the borrower member before verifying guarantors.')
      return null
    }
    if (!num) {
      setSlot((prev) => ({ ...prev, verified: null, error: 'Enter a guarantor membership number first.' }))
      return null
    }

    const borrowerNumber = memberContext?.memberNumber || selectedMemberRecord?.memberNumber || ''
    if (borrowerNumber && num === String(borrowerNumber).trim().toUpperCase()) {
      setSlot((prev) => ({ ...prev, verified: null, error: 'The borrower cannot guarantee their own loan.' }))
      return null
    }
    if (otherSlot.memberNumber && num === String(otherSlot.memberNumber).trim().toUpperCase()) {
      setSlot((prev) => ({ ...prev, verified: null, error: 'Duplicate guarantor: select two different SACCO members.' }))
      return null
    }

    const activeSlotsCount = [guarantor1.memberNumber, guarantor2.memberNumber].filter((v) => String(v || '').trim()).length || 1
    const defaultAmt = Math.max(1, Math.round((Number(form.principalAmount) || 0) / activeSlotsCount))
    const checkAmount = Number(slot.amountGuaranteed) > 0 ? Number(slot.amountGuaranteed) : defaultAmt

    setSlot((prev) => ({ ...prev, verifying: true, error: '' }))
    try {
      const res = await api.get('/api/v1/loans/guarantors/verify', {
        params: {
          memberNumber: num,
          amount: checkAmount,
          ...(staffMode && selectedMemberId ? { borrowerMemberId: selectedMemberId } : {}),
        },
      })
      const data = res.data?.data || null
      if (!data?.found || !data?.eligible) {
        const reason = data?.reason || 'Guarantor could not be verified.'
        setSlot((prev) => ({ ...prev, verifying: false, verified: data, error: reason }))
        return data
      }
      setSlot((prev) => ({ ...prev, memberNumber: data.memberNumber, verifying: false, verified: data, error: '' }))
      return data
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to verify guarantor member number')
      setSlot((prev) => ({ ...prev, verifying: false, verified: null, error: msg }))
      return null
    }
  }

  const validateStepOne = () => {
    const nextErrs = {
      memberId: '',
      loanProductId: '',
      principalAmount: '',
      termMonths: '',
      purpose: '',
      nationalId: '',
      kraPin: '',
    }

    if (staffMode && !selectedMemberId) {
      nextErrs.memberId = 'Select an active SACCO borrower for this loan application.'
    }

    const prod = selectedProduct
    if (!prod?.id) {
      nextErrs.loanProductId = 'Select a loan product.'
    }

    const amountNum = Number(form.principalAmount)
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      nextErrs.principalAmount = 'Enter a valid requested loan amount.'
    } else if (
      prod &&
      (amountNum < Number(prod.minAmount || 0) || amountNum > Number(prod.maxAmount || Number.MAX_SAFE_INTEGER))
    ) {
      nextErrs.principalAmount = `Amount for ${prod.name} must be between ${formatKES(prod.minAmount)} and ${formatKES(prod.maxAmount)}.`
    }

    const termNum = parseInt(form.termMonths, 10)
    const minT = prod?.minTermMonths || 1
    const maxT = prod?.maxTermMonths || 60
    if (!Number.isFinite(termNum) || termNum < minT || termNum > maxT) {
      nextErrs.termMonths = `Repayment period must be between ${minT} and ${maxT} months.`
    }

    if (String(form.purpose || '').trim().length < 10) {
      nextErrs.purpose = 'Describe the loan purpose (minimum 10 characters).'
    }

    const idRes = validateKenyanNationalId(form.nationalId)
    const kraRes = validateKenyanKraPin(form.kraPin)
    nextErrs.nationalId = idRes.valid ? '' : idRes.message
    nextErrs.kraPin = kraRes.valid ? '' : kraRes.message
    if (idRes.valid && kraRes.valid) {
      const pairRes = validateIdentityPair(idRes.normalized, kraRes.normalized)
      if (!pairRes.valid) nextErrs.kraPin = pairRes.message
    }

    setFieldErrors((prev) => ({ ...prev, ...nextErrs }))
    const hasError = Object.values(nextErrs).some(Boolean)
    if (hasError) {
      const firstErr = Object.values(nextErrs).find(Boolean)
      toast.error(firstErr)
      return false
    }
    return true
  }

  const resolveAndValidateGuarantors = async () => {
    const amountNum = Number(form.principalAmount) || 0
    const rawSlots = [
      { idx: 1, slot: guarantor1 },
      { idx: 2, slot: guarantor2 },
    ].filter((entry) => String(entry.slot.memberNumber || '').trim() !== '')

    if (rawSlots.length === 2) {
      const n1 = rawSlots[0].slot.memberNumber.trim().toUpperCase()
      const n2 = rawSlots[1].slot.memberNumber.trim().toUpperCase()
      if (n1 === n2) {
        setGuarantor2((prev) => ({ ...prev, error: 'Duplicate guarantor: select two different SACCO members.' }))
        toast.error('First and second guarantors must be two different SACCO members.')
        return { ok: false, payload: [] }
      }
    }

    const payload = []
    if (rawSlots.length > 0) {
      const splitDefault = Math.round(amountNum / rawSlots.length)
      for (const { idx, slot } of rawSlots) {
        let verifiedResult = slot.verified
        if (
          !verifiedResult ||
          String(verifiedResult.memberNumber || '').toUpperCase() !== slot.memberNumber.trim().toUpperCase()
        ) {
          verifiedResult = await verifyGuarantorSlot(idx)
        }
        if (!verifiedResult?.found || !verifiedResult?.eligible) {
          toast.error(verifiedResult?.reason || `Guarantor ${idx} must be an active eligible member before continuing.`)
          return { ok: false, payload: [] }
        }
        const proposedAmt = Number(slot.amountGuaranteed) > 0 ? Number(slot.amountGuaranteed) : splitDefault
        payload.push({
          memberId: verifiedResult.id,
          memberNumber: verifiedResult.memberNumber,
          amountGuaranteed: proposedAmt,
        })
      }
    }

    return { ok: true, payload }
  }

  const goToStep = (stepNumber) => {
    if (stepNumber <= maxVisitedStep) {
      setCurrentStep(stepNumber)
    }
  }

  const handleNext = async () => {
    if (advancingStep || submitting) return
    if (currentStep === 1) {
      if (!validateStepOne()) return
    } else if (currentStep === 2) {
      setAdvancingStep(true)
      try {
        const res = await resolveAndValidateGuarantors()
        if (!res.ok) return
      } finally {
        setAdvancingStep(false)
      }
    }
    const nextStep = Math.min(4, currentStep + 1)
    setCurrentStep(nextStep)
    setMaxVisitedStep((prev) => Math.max(prev, nextStep))
  }

  const handlePrevious = () => {
    setCurrentStep((prev) => Math.max(1, prev - 1))
  }

  const handleQueueFiles = (fileList) => {
    const { items, errorMessage } = validateAndBuildDocQueueItems({
      fileList,
      docCategory,
      docCustomLabel,
      existingQueue: queuedDocs,
    })
    setDocQueueError(errorMessage)
    if (items.length > 0) {
      setQueuedDocs((prev) => [...prev, ...items])
      if (docCategory === 'SUPPORTING_DOC') setDocCustomLabel('')
    }
  }

  const removeQueuedDoc = (localId) => {
    setQueuedDocs((prev) => prev.filter((d) => d.localId !== localId))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting || advancingStep) return
    setSubmitError(null)

    if (!validateStepOne()) {
      setCurrentStep(1)
      return
    }

    const identityCheck = validateIdentityInputs(form.nationalId, form.kraPin)
    if (!identityCheck.valid) {
      setCurrentStep(1)
      return
    }

    const guarCheck = await resolveAndValidateGuarantors()
    if (!guarCheck.ok) {
      setCurrentStep(2)
      return
    }

    if (!declarationAccepted) {
      const msg = staffMode
        ? 'Confirm the borrower declaration checklist before submitting.'
        : 'You must accept the applicant declaration before submitting.'
      setFieldErrors((prev) => ({ ...prev, declaration: msg }))
      toast.error('Please read and accept the Applicant Declaration before submitting your loan application.')
      return
    }

    const prod = selectedProduct
    const amountNum = Number(form.principalAmount)
    const termNum = parseInt(form.termMonths, 10)

    setSubmitting(true)
    setUploadProgress(null)
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey(staffMode ? 'STFLOAN' : 'MEMLOAN')
    }

    try {
      const res = await api.post(
        '/api/v1/loans/apply',
        {
          ...(staffMode ? { memberId: selectedMemberId } : {}),
          loanProductId: prod.id,
          principalAmount: amountNum,
          termMonths: termNum,
          purpose: form.purpose.trim(),
          nationalId: identityCheck.idNormalized,
          kraPin: identityCheck.kraNormalized,
          disbursementMethod: 'account_credit',
          intakeChannel: staffMode ? 'STAFF_ASSISTED' : 'MEMBER_PORTAL',
          declarationAccepted: true,
          declarationVersion: DECLARATION_VERSION,
          ...(guarCheck.payload.length > 0 ? { guarantors: guarCheck.payload } : {}),
        },
        {
          headers: {
            'Idempotency-Key': idempotencyKeyRef.current,
          },
        }
      )
      idempotencyKeyRef.current = null
      const createdLoan = res.data?.data || null
      const targetAppId = createdLoan?.applicationId || createdLoan?.id

      const { failedDocs } =
        queuedDocs.length > 0 && targetAppId
          ? await uploadLoanDocumentQueue({ targetAppId, queuedDocs, onProgress: setUploadProgress })
          : { failedDocs: [] }

      if (failedDocs.length > 0) {
        toast.warning(`Application submitted, but ${failedDocs.length} attachment(s) failed to upload. Re-upload in the document checklist.`)
        setQueuedDocs(failedDocs)
      } else {
        toast.success(
          staffMode
            ? `Loan application ${createdLoan?.loanNumber || ''} submitted with guarantors and documents.`
            : 'Loan application submitted! Your guarantors and documents are now queued for confirmation and review.'
        )
        setQueuedDocs([])
      }

      setUploadProgress(null)
      setDeclarationAccepted(false)
      setGuarantor1(EMPTY_GUARANTOR_SLOT())
      setGuarantor2(EMPTY_GUARANTOR_SLOT())
      setFieldErrors(INITIAL_ERRORS)
      setCurrentStep(1)
      setMaxVisitedStep(1)
      setForm((prev) => ({
        ...prev,
        principalAmount: '',
        purpose: '',
        nationalId: identityCheck.idNormalized,
        kraPin: identityCheck.kraNormalized,
      }))

      if (onSubmitted) {
        onSubmitted(createdLoan, { failedDocs })
      }
    } catch (err) {
      const parsed = parseApiError(err)
      if (!parsed.isFinancialUnknown) idempotencyKeyRef.current = null
      setSubmitError(parsed)
      const msg = formatErrorMessage(parsed, 'Could not submit loan application')
      if (/kra\s*pin/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, kraPin: msg }))
        setCurrentStep(1)
      } else if (/national\s*id/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, nationalId: msg }))
        setCurrentStep(1)
      } else if (/guarantor/i.test(msg)) {
        setCurrentStep(2)
      } else if (/declaration/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, declaration: msg }))
      } else if (/member/i.test(msg) && staffMode) {
        setFieldErrors((prev) => ({ ...prev, memberId: msg }))
        setCurrentStep(1)
      }
      toast.error(msg)
    } finally {
      setSubmitting(false)
      setUploadProgress(null)
    }
  }

  const displayedContext = memberContext || (selectedMemberRecord ? {
    memberId: selectedMemberRecord.id,
    memberNumber: selectedMemberRecord.memberNumber,
    fullName: `${selectedMemberRecord.firstName || ''} ${selectedMemberRecord.lastName || ''}`.trim(),
    phone: selectedMemberRecord.phone || '',
    nationalId: selectedMemberRecord.nationalId || null,
    status: selectedMemberRecord.status || 'ACTIVE',
    savingsBalance: selectedMemberRecord.savingsBalance || 0,
    shareCapitalBalance: selectedMemberRecord.shareCapitalBalance || 0,
    activeLoansCount: 0,
    outstandingLoanBalance: 0,
    totalRepaid: 0,
    existingMonthlyObligations: 0,
  } : null)

  const activeStepMeta = WIZARD_STEPS.find((s) => s.id === currentStep) || WIZARD_STEPS[0]
  const nominatedGuarantors = [guarantor1, guarantor2].filter((g) => String(g.memberNumber || '').trim() !== '')

  return (
    <form onSubmit={handleSubmit} className="space-y-6 text-sm">
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-[#292521] dark:text-ivory">
            {staffMode ? 'New Member Loan Application' : 'New Loan Application'}
          </h2>
          <p className="text-xs sm:text-sm text-[#746C64] mt-0.5">
            {staffMode
              ? 'Complete all 4 steps below to submit a SACCO member loan application.'
              : 'Complete all 4 steps below to submit your SACCO loan application.'}
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {WIZARD_STEPS.map((stepItem) => {
            const StepIcon = stepItem.icon
            const isActive = stepItem.id === currentStep
            const isDone = stepItem.id < currentStep
            const canClick = stepItem.id <= maxVisitedStep
            return (
              <button
                key={stepItem.id}
                type="button"
                disabled={!canClick}
                onClick={() => goToStep(stepItem.id)}
                className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left transition ${
                  isActive
                    ? 'bg-[#5B1D24] border-[#5B1D24] text-white shadow-sm'
                    : isDone
                      ? 'bg-[#F7F4EE] dark:bg-ink-800 border-[#CBBCAE] dark:border-ink-600 text-[#292521] dark:text-ivory hover:border-[#79563F]'
                      : 'bg-[#F7F4EE] dark:bg-ink-900 border-[#E6DFD6] dark:border-ink-700 text-[#574E47] dark:text-ink-300'
                } ${canClick ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-[#8D7B57] text-white'
                        : isDone
                          ? 'bg-[#287A52] text-white'
                          : 'bg-white dark:bg-ink-800 border border-[#DED6CB] dark:border-ink-600 text-[#493326] dark:text-ivory'
                    }`}
                  >
                    {isDone ? <Check size={13} /> : stepItem.id}
                  </span>
                  <span className="text-xs font-semibold truncate">{stepItem.pillLabel}</span>
                </span>
                <StepIcon
                  size={15}
                  className={isActive ? 'text-white/80 shrink-0' : 'text-[#746C64] dark:text-ink-400 shrink-0'}
                />
              </button>
            )
          })}
        </div>
      </div>

      {submitError && <InlineErrorAlert error={submitError} />}

      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#EAE3DA] dark:border-ink-700">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-[#292521] dark:text-ivory">
            Step {currentStep}: {activeStepMeta.heading}
          </h3>
          <p className="text-xs text-[#746C64] mt-0.5">{activeStepMeta.subtitle}</p>
        </div>
        <span className="inline-flex items-center px-3 py-1 rounded-md border border-[#E6C7C7] bg-[#FDF8F8] text-[#5B1D24] font-mono text-xs font-semibold">
          Step {currentStep} of 4
        </span>
      </div>

      {currentStep === 1 && (
        <div className="space-y-5">
          {staffMode && (
            <div className="grid grid-cols-1 gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="loan-borrower-member" className="text-xs font-semibold text-[#292521] dark:text-ivory">
                  Borrower Member <span className="text-[#B42318]">*</span>
                </label>
                {loadingMemberContext && (
                  <span className="text-xs text-[#5A524B] dark:text-ink-300">Refreshing member financial profile...</span>
                )}
              </div>
              <select
                id="loan-borrower-member"
                required
                value={selectedMemberId}
                onChange={(e) => {
                  setFieldErrors((prev) => ({ ...prev, memberId: '' }))
                  if (onSelectMember) onSelectMember(e.target.value)
                }}
                className={fieldErrors.memberId ? ERR_INPUT_CLS : INPUT_CLS}
              >
                <option value="">Select active SACCO member...</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.firstName} {m.lastName} ({m.memberNumber})
                  </option>
                ))}
              </select>
              {fieldErrors.memberId && <p className="text-xs font-medium text-[#B42318]">{fieldErrors.memberId}</p>}
            </div>
          )}

          {displayedContext && (
            <div className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E6DFD6] dark:border-ink-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#493326] dark:text-[#D7BE9D] flex items-center gap-1.5 uppercase">
                  <UserCheck size={14} /> Verified Member Profile &amp; Financial Standing
                </span>
                <Badge>{displayedContext.status || 'ACTIVE'}</Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <p className="text-[#5A524B] dark:text-ink-300">Member Name</p>
                  <p className="font-bold text-[#292521] dark:text-ivory">{displayedContext.fullName || '—'}</p>
                </div>
                <div>
                  <p className="text-[#5A524B] dark:text-ink-300">Member Number</p>
                  <p className="font-mono-id font-bold text-[#493326] dark:text-[#D7BE9D]">{displayedContext.memberNumber || '—'}</p>
                </div>
                <div>
                  <p className="text-[#5A524B] dark:text-ink-300">Registered Phone</p>
                  <p className="font-mono-id font-semibold text-[#292521] dark:text-ivory">{displayedContext.phone || 'Not set'}</p>
                </div>
                <div>
                  <p className="text-[#5A524B] dark:text-ink-300">National ID</p>
                  <p className="font-mono-id font-semibold text-[#292521] dark:text-ivory">{displayedContext.nationalId || 'Enter below'}</p>
                </div>
                <div>
                  <p className="text-[#746C64]">Savings Balance</p>
                  <p className="font-bold text-[#287A52] tabular-nums">{formatKES(displayedContext.savingsBalance || 0)}</p>
                </div>
                <div>
                  <p className="text-[#746C64]">Share Capital</p>
                  <p className="font-bold text-[#493326] dark:text-[#D7BE9D] tabular-nums">{formatKES(displayedContext.shareCapitalBalance || 0)}</p>
                </div>
                <div>
                  <p className="text-[#746C64]">Outstanding Loans ({displayedContext.activeLoansCount || 0})</p>
                  <p className="font-bold text-[#B42318] tabular-nums">{formatKES(displayedContext.outstandingLoanBalance || 0)}</p>
                </div>
                <div>
                  <p className="text-[#746C64]">Total Repaid / Monthly Est.</p>
                  <p className="font-bold text-[#292521] dark:text-ivory tabular-nums">
                    {formatKES(displayedContext.totalRepaid || 0)}
                    {displayedContext.existingMonthlyObligations > 0 ? ` · ${formatKES(displayedContext.existingMonthlyObligations)}/mo` : ''}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
            <div>
              <label htmlFor="loan-product-id" className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">
                Loan Product <span className="text-[#B42318]">*</span>
              </label>
              <select
                id="loan-product-id"
                required
                name="loanProductId"
                value={form.loanProductId}
                onChange={(e) => {
                  setFieldErrors((prev) => ({ ...prev, loanProductId: '' }))
                  setForm((prev) => ({ ...prev, loanProductId: e.target.value }))
                }}
                className={fieldErrors.loanProductId ? ERR_INPUT_CLS : INPUT_CLS}
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.interestRate}% p.a.)
                  </option>
                ))}
              </select>
              {selectedProduct && (
                <p className="text-xs text-[#5A524B] dark:text-ink-300 mt-1 tabular-nums">
                  Range: {formatKES(selectedProduct.minAmount)} – {formatKES(selectedProduct.maxAmount)}
                  {Number(selectedProduct.multiplierOfSavings || 0) > 0
                    ? ` · ${selectedProduct.multiplierOfSavings}x savings`
                    : ' · Open access'}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="loan-principal-amount" className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">
                Requested Loan Amount (KSh) <span className="text-[#B42318]">*</span>
              </label>
              <div
                className={`flex rounded-xl border overflow-hidden focus-within:ring-2 focus-within:ring-[#5B1D24]/25 focus-within:border-[#5B1D24] ${
                  fieldErrors.principalAmount
                    ? 'border-[#B42318] bg-[#FEF3F2]'
                    : 'border-[#E2DDD6] dark:border-ink-700 bg-white dark:bg-ink-900'
                }`}
              >
                <span className="px-3 py-2.5 bg-[#FAF7F1] dark:bg-ink-800 border-r border-[#E2DDD6] dark:border-ink-700 text-xs font-semibold text-[#746C64] flex items-center shrink-0">
                  KSh
                </span>
                <input
                  id="loan-principal-amount"
                  required
                  name="principalAmount"
                  type="number"
                  step="any"
                  min={selectedProduct?.minAmount ?? 100}
                  max={selectedProduct?.maxAmount || undefined}
                  value={form.principalAmount}
                  onChange={(e) => {
                    setFieldErrors((prev) => ({ ...prev, principalAmount: '' }))
                    setForm((prev) => ({ ...prev, principalAmount: e.target.value }))
                  }}
                  className="w-full px-3 py-2.5 text-sm font-semibold tabular-nums bg-transparent text-[#292521] dark:text-ivory focus:outline-none"
                />
              </div>
              {fieldErrors.principalAmount && (
                <p className="text-xs text-[#B42318] mt-1 font-medium">{fieldErrors.principalAmount}</p>
              )}
              {quickAmounts.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {quickAmounts.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        setFieldErrors((prev) => ({ ...prev, principalAmount: '' }))
                        setForm((prev) => ({ ...prev, principalAmount: String(amt) }))
                      }}
                      className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#FAF7F1] border border-[#E6DFD6] hover:border-[#5B1D24] text-[#493326] tabular-nums"
                    >
                      {formatKES(amt)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="loan-term-months" className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">
                Repayment Period (Months) <span className="text-[#B42318]">*</span>
              </label>
              <input
                id="loan-term-months"
                required
                name="termMonths"
                type="number"
                min={selectedProduct?.minTermMonths || 1}
                max={selectedProduct?.maxTermMonths || 60}
                value={form.termMonths}
                onChange={(e) => {
                  setFieldErrors((prev) => ({ ...prev, termMonths: '' }))
                  setForm((prev) => ({ ...prev, termMonths: e.target.value }))
                }}
                className={`${fieldErrors.termMonths ? ERR_INPUT_CLS : INPUT_CLS} tabular-nums`}
              />
              {fieldErrors.termMonths ? (
                <p className="text-xs text-[#B42318] mt-1 font-medium">{fieldErrors.termMonths}</p>
              ) : (
                <p className="text-xs text-[#5A524B] dark:text-ink-300 mt-1 tabular-nums">
                  Allowed: {selectedProduct?.minTermMonths || 1}–{selectedProduct?.maxTermMonths || 60} months
                </p>
              )}
            </div>

            <div>
              <label htmlFor="loan-national-id" className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">
                Kenyan National ID Number <span className="text-[#B42318]">*</span>
              </label>
              <div className="relative">
                <CreditCard size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#746C64]" />
                <input
                  id="loan-national-id"
                  required
                  name="nationalId"
                  type="text"
                  inputMode="numeric"
                  maxLength={9}
                  readOnly={hasVerifiedProfileId}
                  value={form.nationalId}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\s+/g, '')
                    setForm((prev) => ({ ...prev, nationalId: val }))
                    if (fieldErrors.nationalId || val.length >= 7) {
                      const res = validateKenyanNationalId(val)
                      setFieldErrors((prev) => ({ ...prev, nationalId: res.valid ? '' : res.message }))
                    }
                  }}
                  onBlur={() => {
                    const res = validateKenyanNationalId(form.nationalId)
                    setFieldErrors((prev) => ({ ...prev, nationalId: res.valid ? '' : res.message }))
                  }}
                  className={`${
                    hasVerifiedProfileId
                      ? READONLY_INPUT_CLS
                      : fieldErrors.nationalId
                        ? ERR_INPUT_CLS
                        : INPUT_CLS
                  } pl-9 font-mono-id`}
                />
              </div>
              {fieldErrors.nationalId ? (
                <p className="text-xs text-[#B42318] mt-1 font-medium">{fieldErrors.nationalId}</p>
              ) : (
                <p className="text-xs text-[#5A524B] dark:text-ink-300 mt-1">Numeric 7 to 9 digit National ID.</p>
              )}
            </div>

            <div>
              <label htmlFor="loan-kra-pin" className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">
                Kenyan KRA PIN Number <span className="text-[#B42318]">*</span>
              </label>
              <div className="relative">
                <ShieldCheck size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#746C64]" />
                <input
                  id="loan-kra-pin"
                  required
                  name="kraPin"
                  type="text"
                  maxLength={11}
                  readOnly={hasVerifiedProfileKra}
                  value={form.kraPin}
                  onChange={(e) => {
                    const val = normalizeKenyanKraPin(e.target.value)
                    setForm((prev) => ({ ...prev, kraPin: val }))
                    if (fieldErrors.kraPin || val.length >= 11) {
                      const res = validateKenyanKraPin(val)
                      let msg = res.valid ? '' : res.message
                      if (res.valid && form.nationalId) {
                        const pair = validateIdentityPair(form.nationalId, val)
                        if (!pair.valid) msg = pair.message
                      }
                      setFieldErrors((prev) => ({ ...prev, kraPin: msg }))
                    }
                  }}
                  onBlur={() => {
                    const res = validateKenyanKraPin(form.kraPin)
                    let msg = res.valid ? '' : res.message
                    if (res.valid && form.nationalId) {
                      const pair = validateIdentityPair(form.nationalId, res.normalized)
                      if (!pair.valid) msg = pair.message
                    }
                    setFieldErrors((prev) => ({ ...prev, kraPin: msg }))
                  }}
                  className={`${
                    hasVerifiedProfileKra
                      ? READONLY_INPUT_CLS
                      : fieldErrors.kraPin
                        ? ERR_INPUT_CLS
                        : INPUT_CLS
                  } pl-9 font-mono-id uppercase`}
                />
              </div>
              {fieldErrors.kraPin ? (
                <p className="text-xs text-[#B42318] mt-1 font-medium">{fieldErrors.kraPin}</p>
              ) : (
                <p className="text-xs text-[#5A524B] dark:text-ink-300 mt-1">11 characters (A + 9 digits + letter).</p>
              )}
            </div>

            <div>
              <label htmlFor="loan-disbursement-method" className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">
                Disbursement Method
              </label>
              <input id="loan-disbursement-method" type="text" readOnly value="SACCO Savings Account Credit" className={READONLY_INPUT_CLS} />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="loan-purpose" className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">
                Loan Purpose <span className="text-[#B42318]">*</span>
              </label>
              <input
                id="loan-purpose"
                required
                name="purpose"
                type="text"
                minLength={10}
                value={form.purpose}
                onChange={(e) => {
                  setFieldErrors((prev) => ({ ...prev, purpose: '' }))
                  setForm((prev) => ({ ...prev, purpose: e.target.value }))
                }}
                className={fieldErrors.purpose ? ERR_INPUT_CLS : INPUT_CLS}
              />
              {fieldErrors.purpose && <p className="text-xs text-[#B42318] mt-1 font-medium">{fieldErrors.purpose}</p>}
            </div>
          </div>

          {profileNationalId && !hasVerifiedProfileId && (
            <p className="text-xs text-[#9A5B13] bg-[#FEF6EB] border border-[#F5D0A9] rounded-lg px-3 py-2">
              Saved ID ({profileNationalId}) does not meet Kenyan National ID format rules. Enter the authentic 7 to 9 digit National ID above to update the profile.
            </p>
          )}

          <div className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#D7BE9D] dark:border-ink-700 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-bold text-[#493326] dark:text-[#D7BE9D] flex items-center gap-1.5 uppercase">
                <Calculator size={14} /> Instant Loan Interest &amp; Repayment Breakdown
              </span>
              <span className="text-xs font-semibold text-[#5A524B] dark:text-ink-300">
                {liveQuote.annualRate}% p.a. ({liveQuote.interestMethod === 'flat' ? 'Flat Rate' : 'Reducing Balance'})
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-2.5 rounded-lg bg-white dark:bg-ink-800 border border-[#E6DFD6] dark:border-ink-700">
                <p className="text-xs text-[#5A524B] dark:text-ink-300">Principal</p>
                <p className="font-bold text-[#292521] dark:text-ivory tabular-nums">{formatKES(liveQuote.principal)}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-ink-800 border border-[#E6DFD6] dark:border-ink-700">
                <p className="text-xs text-[#5A524B] dark:text-ink-300">Calculated Interest</p>
                <p className="font-bold text-[#79563F] dark:text-[#D7BE9D] tabular-nums">{formatKES(liveQuote.totalInterest)}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-ink-800 border border-[#E6DFD6] dark:border-ink-700">
                <p className="text-xs text-[#5A524B] dark:text-ink-300">Total Repayable</p>
                <p className="font-bold text-[#292521] dark:text-ivory tabular-nums">{formatKES(liveQuote.totalRepayable)}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-ink-800 border border-[#E6DFD6] dark:border-ink-700">
                <p className="text-xs text-[#5A524B] dark:text-ink-300">Est. Monthly Installment</p>
                <p className="font-bold text-[#287A52] dark:text-[#4ADE80] tabular-nums">{formatKES(liveQuote.monthlyInstallment)}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {currentStep === 2 && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[#FAF7F1] border border-[#E6DFD6] text-xs text-[#574E47]">
            Nominate up to two active SACCO guarantors using their membership numbers. Entering a member number dispatches an invitation that the guarantor must independently accept on their Member Dashboard before loan approval.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { idx: 1, title: 'First Guarantor Member Number', slot: guarantor1, setSlot: setGuarantor1 },
              { idx: 2, title: 'Second Guarantor Member Number', slot: guarantor2, setSlot: setGuarantor2 },
            ].map(({ idx, title, slot, setSlot }) => (
              <div key={idx} className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-800/50 border border-[#E6DFD6] dark:border-ink-700 space-y-3">
                <div>
                  <label htmlFor={`loan-guarantor-${idx}`} className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">{title}</label>
                  <div className="flex gap-2">
                    <input
                      id={`loan-guarantor-${idx}`}
                      type="text"
                      name={`guarantor${idx}MemberNumber`}
                      value={slot.memberNumber}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase()
                        setSlot((prev) => ({ ...prev, memberNumber: val, verified: null, error: '' }))
                      }}
                      className={`${INPUT_CLS} font-mono-id uppercase flex-1`}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      loading={slot.verifying}
                      onClick={() => verifyGuarantorSlot(idx)}
                    >
                      Verify
                    </Button>
                  </div>
                </div>

                <div>
                  <label htmlFor={`loan-guarantor-amount-${idx}`} className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">
                    Proposed Guaranteed Amount (KSh)
                  </label>
                  <div className="flex rounded-xl border border-[#E2DDD6] dark:border-ink-700 bg-white dark:bg-ink-900 overflow-hidden focus-within:ring-2 focus-within:ring-[#5B1D24]/25 focus-within:border-[#5B1D24]">
                    <span className="px-3 py-2 bg-[#FAF7F1] dark:bg-ink-800 border-r border-[#E2DDD6] dark:border-ink-700 text-xs font-semibold text-[#746C64] flex items-center shrink-0">
                      KSh
                    </span>
                    <input
                      id={`loan-guarantor-amount-${idx}`}
                      type="number"
                      min="1"
                      step="any"
                      value={slot.amountGuaranteed}
                      onChange={(e) => setSlot((prev) => ({ ...prev, amountGuaranteed: e.target.value, verified: null, error: '' }))}
                      className="w-full px-3 py-2 text-xs tabular-nums bg-transparent text-[#292521] dark:text-ivory focus:outline-none"
                    />
                  </div>
                  <p className="text-xs text-[#5A524B] dark:text-ink-300 mt-1">Leave blank to split the principal evenly.</p>
                </div>

                {slot.error && <p className="text-xs font-medium text-[#B42318]">{slot.error}</p>}
                {!slot.error && slot.verified?.found && (
                  <div className="p-2.5 rounded-lg bg-white border border-[#E2DDD6] text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#292521]">{slot.verified.fullName}</span>
                      <Badge>{slot.verified.status}</Badge>
                    </div>
                    <p className={slot.verified.eligible ? 'text-[#287A52] font-medium' : 'text-[#B42318] font-medium'}>
                      {slot.verified.reason}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {currentStep === 3 && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[#FAF7F1] border border-[#E6DFD6] text-xs text-[#574E47] flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-[#493326]">
              <UploadCloud size={15} /> Maximum 5 MB per file · Permitted formats: PDF, JPG, PNG
            </span>
            <span>Salaried: optional payslip · Self-employed: Business Income / M-Pesa statement</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
            <div>
              <label htmlFor="loan-doc-category" className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">Document Category</label>
              <select
                id="loan-doc-category"
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value)}
                className={INPUT_CLS}
              >
                {DOC_UPLOAD_CATEGORIES.map((c) => (
                  <option key={c.type} value={c.type}>{c.label}</option>
                ))}
              </select>
            </div>

            {docCategory === 'SUPPORTING_DOC' && (
              <div>
                <label htmlFor="loan-doc-custom-label" className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1.5">Document Title</label>
                <input
                  id="loan-doc-custom-label"
                  type="text"
                  value={docCustomLabel}
                  onChange={(e) => setDocCustomLabel(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
            )}

            <div>
              <label className="inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-[#5B1D24] bg-[#FAF7F1] text-[#5B1D24] text-xs font-semibold cursor-pointer hover:bg-[#F3EBE2] transition">
                <Plus size={15} /> Select Supporting File(s)
                <input
                  type="file"
                  multiple
                  accept=".pdf,.jpg,.jpeg,.png"
                  className="hidden"
                  onChange={(e) => {
                    handleQueueFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
              </label>
            </div>
          </div>

          {docQueueError && <p className="text-xs font-medium text-[#B42318]">{docQueueError}</p>}

          {queuedDocs.length > 0 ? (
            <div className="space-y-2">
              {queuedDocs.map((qd) => (
                <div key={qd.localId} className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FAF7F1] border border-[#E6DFD6] text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText size={14} className="text-[#5B1D24] shrink-0" />
                    <span className="font-semibold text-[#493326] shrink-0">{qd.documentLabel}:</span>
                    <span className="truncate text-[#292521]">{qd.file.name}</span>
                    <span className="text-xs text-[#5A524B] dark:text-ink-300 shrink-0">({formatFileSize(qd.file.size)})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeQueuedDoc(qd.localId)}
                    className="text-[#B42318] hover:underline flex items-center gap-1 shrink-0 font-semibold"
                    aria-label={`Remove ${qd.file.name}`}
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-dashed border-[#E2DDD6] text-center text-xs text-[#746C64]">
              No supporting files attached yet. Add your PDF, JPG, or PNG documents above before proceeding.
            </div>
          )}
        </div>
      )}

      {currentStep === 4 && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E6DFD6] dark:border-ink-700 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <p className="text-[#746C64]">Applicant Member</p>
              <p className="font-bold text-[#292521] dark:text-ivory">{displayedContext?.fullName || '—'}</p>
            </div>
            <div>
              <p className="text-[#5A524B] dark:text-ink-300">Membership No.</p>
              <p className="font-mono-id font-bold text-[#493326] dark:text-[#D7BE9D]">{displayedContext?.memberNumber || '—'}</p>
            </div>
            <div>
              <p className="text-[#5A524B] dark:text-ink-300">National ID / KRA PIN</p>
              <p className="font-mono-id font-semibold text-[#292521] dark:text-ivory">{form.nationalId} · {form.kraPin}</p>
            </div>
            <div>
              <p className="text-[#746C64]">Loan Product</p>
              <p className="font-bold text-[#292521]">{selectedProduct?.name || '—'}</p>
            </div>
            <div>
              <p className="text-[#746C64]">Requested Principal</p>
              <p className="font-bold text-[#292521] tabular-nums">{formatKES(liveQuote.principal)}</p>
            </div>
            <div>
              <p className="text-[#746C64]">Total Repayable ({form.termMonths} mo)</p>
              <p className="font-bold text-[#287A52] tabular-nums">{formatKES(liveQuote.totalRepayable)}</p>
            </div>
            <div className="col-span-2 sm:col-span-3">
              <p className="text-[#746C64]">Loan Purpose</p>
              <p className="font-medium text-[#292521]">{form.purpose}</p>
            </div>
            <div>
              <p className="text-[#746C64]">Nominated Guarantors</p>
              <p className="font-semibold text-[#292521]">
                {nominatedGuarantors.length > 0
                  ? nominatedGuarantors.map((g) => g.verified?.fullName || g.memberNumber).join(', ')
                  : 'None nominated'}
              </p>
            </div>
            <div className="col-span-1 sm:col-span-2">
              <p className="text-[#746C64]">Queued Supporting Documents</p>
              <p className="font-semibold text-[#292521]">
                {queuedDocs.length > 0 ? `${queuedDocs.length} attachment(s) ready for upload` : 'None attached'}
              </p>
            </div>
          </div>

          {selectedProduct && (
            <div className="p-3.5 rounded-xl bg-[#FAF7F1] border border-[#E6DFD6] text-xs space-y-1">
              <p className="font-bold text-[#493326] flex items-center gap-1.5">
                <Info size={14} /> SACCO Loan Policy Reminder ({selectedProduct.name})
              </p>
              <p className="text-[#574E47]">
                {Number(selectedProduct.multiplierOfSavings || 0) > 0
                  ? `Eligibility multiplier: up to ${selectedProduct.multiplierOfSavings}x active savings${displayedContext ? ` (borrower cap: ${formatKES((displayedContext.savingsBalance || 0) * Number(selectedProduct.multiplierOfSavings))})` : ''}. `
                  : 'Open-access smallholder/emergency tier (0x savings multiplier cap). '}
                Configured fees notice: {memberContext?.policies?.processingFeePercent ?? 1.5}% processing fee, {memberContext?.policies?.insuranceFeePercent ?? 0.5}% credit insurance levy, DTI policy ceiling {memberContext?.policies?.dtiCeilingPercent ?? 50}%, and {memberContext?.policies?.guarantorExposureMultiplier ?? 4}x guarantor exposure limit.
              </p>
            </div>
          )}

          <div className={`p-4 rounded-xl border text-xs space-y-2.5 ${fieldErrors.declaration ? 'bg-[#FEF3F2] border-[#B42318]' : 'bg-[#FAF7F1] border-[#D7BE9D]'}`}>
            <p className="font-bold text-[#493326] uppercase">Applicant Declaration &amp; Consent ({DECLARATION_VERSION})</p>
            <ul className="list-disc pl-5 space-y-1 text-[#292521]">
              {DECLARATION_STATEMENTS.map((stmt) => (
                <li key={stmt}>{stmt}</li>
              ))}
            </ul>
            <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none font-semibold text-[#292521]">
              <input
                type="checkbox"
                checked={declarationAccepted}
                onChange={(e) => {
                  setDeclarationAccepted(e.target.checked)
                  if (e.target.checked) setFieldErrors((prev) => ({ ...prev, declaration: '' }))
                }}
                className="mt-0.5 rounded border-[#5B1D24] text-[#5B1D24] focus:ring-[#5B1D24]"
              />
              <span>
                {staffMode
                  ? 'I confirm that the borrower has reviewed and agreed to all four declarations above before submitting this application. *'
                  : 'I have read and agree to all four declarations above before submitting this application. *'}
              </span>
            </label>
            {fieldErrors.declaration && <p className="text-xs font-semibold text-[#B42318]">{fieldErrors.declaration}</p>}
          </div>

          {uploadProgress && (
            <div className="p-3 rounded-xl bg-[#EEF2F6] border border-[#CBD5E1] text-xs space-y-1">
              <div className="flex justify-between font-semibold text-[#292521]">
                <span>Uploading {uploadProgress.current} of {uploadProgress.total}: {uploadProgress.fileName}</span>
                <span>{uploadProgress.percent}%</span>
              </div>
              <div className="w-full h-1.5 bg-white rounded-full overflow-hidden">
                <div className="h-full bg-[#5B1D24] transition-all" style={{ width: `${uploadProgress.percent}%` }} />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="pt-5 border-t border-[#EAE3DA] dark:border-ink-700 flex items-center justify-between gap-3">
        {currentStep > 1 ? (
          <button
            type="button"
            onClick={handlePrevious}
            disabled={advancingStep || submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#DED6CB] bg-white hover:bg-[#FAF7F1] text-sm font-semibold text-[#292521] transition disabled:opacity-50"
          >
            <ArrowLeft size={15} />
            Previous
          </button>
        ) : (
          <div />
        )}

        {currentStep < 4 ? (
          <button
            type="button"
            onClick={handleNext}
            disabled={advancingStep}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#5B1D24] hover:bg-[#47151C] text-white text-sm font-semibold transition disabled:opacity-60"
          >
            {advancingStep ? 'Verifying...' : 'Next'}
            <ArrowRight size={15} />
          </button>
        ) : (
          <Button
            type="submit"
            loading={submitting}
            className="!bg-[#5B1D24] hover:!bg-[#47151C] !rounded-xl !px-6 !py-2.5"
          >
            Submit Loan Application
          </Button>
        )}
      </div>
    </form>
  )
}

export default UnifiedLoanApplicationForm

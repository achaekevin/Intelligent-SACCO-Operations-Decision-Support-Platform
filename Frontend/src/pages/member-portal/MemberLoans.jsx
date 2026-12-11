import { useState, useEffect, useRef, useMemo } from 'react'
import { toast } from 'react-toastify'
import {
  Plus, Eye, Check, X, ShieldCheck, CheckCircle2, Clock,
  AlertCircle, FileCheck2, Calculator, UploadCloud, UserCheck, FileText, Trash2, Info,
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
import {
  normalizeKenyanNationalId,
  normalizeKenyanKraPin,
  validateKenyanNationalId,
  validateKenyanKraPin,
  validateIdentityPair,
} from '../../utils/kenyanIdentity'

const DECLARATION_VERSION = 'SACCO-LOAN-DECL-v1'
const DECLARATION_STATEMENTS = [
  'I confirm that the information provided in this application is accurate and complete.',
  'I authorize the SACCO to verify the information and supporting documents submitted.',
  'I understand that submitting this application does not guarantee loan approval.',
  'I agree to comply with the applicable SACCO loan terms and conditions if my application is approved.',
]

const DOC_UPLOAD_CATEGORIES = [
  { type: 'IDENTITY_DOC', label: 'National ID Copy' },
  { type: 'KRA_PIN', label: 'KRA PIN Certificate / Form' },
  { type: 'PAYSLIP', label: 'Latest Payslip (Salaried Members — Optional)' },
  { type: 'BANK_STATEMENT', label: 'Recent Bank Statement' },
  { type: 'MPESA_STATEMENT', label: 'M-Pesa Statement' },
  { type: 'BUSINESS_EVIDENCE', label: 'Business Income Evidence (Self-Employed)' },
  { type: 'SUPPORTING_DOC', label: 'Other Supporting Document' },
]

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
const ALLOWED_UPLOAD_EXT_RE = /\.(pdf|jpg|jpeg|png)$/i
const ALLOWED_UPLOAD_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'])

const EMPTY_GUARANTOR_SLOT = () => ({
  memberNumber: '',
  amountGuaranteed: '',
  verifying: false,
  verified: null,
  error: '',
})

const formatFileSize = (bytes = 0) => {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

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
  const [scheduleError, setScheduleError] = useState(null)
  const [loadingScheduleId, setLoadingScheduleId] = useState(null)
  const [guarantorBusyId, setGuarantorBusyId] = useState(null)
  const [form, setForm] = useState({
    loanProductId: '',
    principalAmount: '',
    termMonths: 12,
    purpose: '',
    nationalId: '',
    kraPin: '',
  })
  const [memberIdentity, setMemberIdentity] = useState({ nationalId: '', kraPin: '' })
  const [memberContext, setMemberContext] = useState(null)
  const [fieldErrors, setFieldErrors] = useState({ nationalId: '', kraPin: '', declaration: '' })
  const [guarantor1, setGuarantor1] = useState(EMPTY_GUARANTOR_SLOT)
  const [guarantor2, setGuarantor2] = useState(EMPTY_GUARANTOR_SLOT)
  const [docCategory, setDocCategory] = useState('IDENTITY_DOC')
  const [docCustomLabel, setDocCustomLabel] = useState('')
  const [queuedDocs, setQueuedDocs] = useState([])
  const [docQueueError, setDocQueueError] = useState('')
  const [uploadProgress, setUploadProgress] = useState(null)
  const [declarationAccepted, setDeclarationAccepted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const idempotencyKeyRef = useRef(null)

  const loadAll = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [lRes, pRes, gRes, ctxRes] = await Promise.all([
        api.get('/api/v1/loans/my?limit=50'),
        api.get('/api/v1/loans/products'),
        api.get('/api/v1/loans/guarantors/my?limit=50'),
        api.get('/api/v1/loans/member-context').catch(() => ({ data: { data: null } })),
      ])
      const loadedLoans = lRes.data?.data || []
      setMyLoans(loadedLoans)
      if (loadedLoans.length > 0) {
        setSelectedLoanId((prev) => prev || loadedLoans[0].id)
      }
      const prods = pRes.data?.data || []
      setProducts(prods)

      const ctx = ctxRes.data?.data || null
      setMemberContext(ctx)
      const ctxSafe = ctx || {}
      const profileId = ctxSafe.nationalId && validateKenyanNationalId(ctxSafe.nationalId).valid
        ? normalizeKenyanNationalId(ctxSafe.nationalId)
        : ''
      const profileKra = ctxSafe.kraPin && validateKenyanKraPin(ctxSafe.kraPin).valid
        ? normalizeKenyanKraPin(ctxSafe.kraPin)
        : ''
      setMemberIdentity({
        nationalId: ctxSafe.nationalId || '',
        kraPin: ctxSafe.kraPin || '',
      })

      setForm((f) => ({
        ...f,
        loanProductId: !f.loanProductId && prods.length > 0
          ? (prods.find((p) => String(p.code || '').toUpperCase() === 'LN-SHB') || prods[0]).id
          : f.loanProductId,
        nationalId: f.nationalId || profileId,
        kraPin: f.kraPin || profileKra,
      }))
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

  const hasVerifiedProfileId = useMemo(
    () => Boolean(memberIdentity.nationalId && validateKenyanNationalId(memberIdentity.nationalId).valid),
    [memberIdentity.nationalId]
  )

  const hasVerifiedProfileKra = useMemo(
    () => Boolean(memberIdentity.kraPin && validateKenyanKraPin(memberIdentity.kraPin).valid),
    [memberIdentity.kraPin]
  )

  const validateIdentityInputs = (nextId, nextKra) => {
    const idRes = validateKenyanNationalId(nextId)
    const kraRes = validateKenyanKraPin(nextKra)
    let idMsg = idRes.valid ? '' : idRes.message
    let kraMsg = kraRes.valid ? '' : kraRes.message
    if (idRes.valid && kraRes.valid) {
      const pairRes = validateIdentityPair(idRes.normalized, kraRes.normalized)
      if (!pairRes.valid) kraMsg = pairRes.message
    }
    setFieldErrors({ nationalId: idMsg, kraPin: kraMsg })
    return { valid: !idMsg && !kraMsg, idNormalized: idRes.normalized, kraNormalized: kraRes.normalized }
  }

  const verifyGuarantorSlot = async (slotIndex) => {
    const slot = slotIndex === 1 ? guarantor1 : guarantor2
    const otherSlot = slotIndex === 1 ? guarantor2 : guarantor1
    const setSlot = slotIndex === 1 ? setGuarantor1 : setGuarantor2
    const num = String(slot.memberNumber || '').trim().toUpperCase()

    if (!num) {
      setSlot((prev) => ({ ...prev, verified: null, error: 'Enter a guarantor membership number first.' }))
      return null
    }
    if (memberContext?.memberNumber && num === String(memberContext.memberNumber).trim().toUpperCase()) {
      const msg = 'You cannot nominate yourself as your own guarantor.'
      setSlot((prev) => ({ ...prev, verified: null, error: msg }))
      return null
    }
    if (otherSlot.memberNumber && num === String(otherSlot.memberNumber).trim().toUpperCase()) {
      const msg = 'Duplicate guarantor: select two different SACCO members.'
      setSlot((prev) => ({ ...prev, verified: null, error: msg }))
      return null
    }

    const activeSlotsCount = [guarantor1.memberNumber, guarantor2.memberNumber].filter((v) => String(v || '').trim()).length || 1
    const defaultAmt = Math.max(1, Math.round((Number(form.principalAmount) || 0) / activeSlotsCount))
    const checkAmount = Number(slot.amountGuaranteed) > 0 ? Number(slot.amountGuaranteed) : defaultAmt

    setSlot((prev) => ({ ...prev, verifying: true, error: '' }))
    try {
      const res = await api.get('/api/v1/loans/guarantors/verify', {
        params: { memberNumber: num, amount: checkAmount },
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

  const handleQueueFiles = (fileList) => {
    const files = Array.from(fileList || [])
    if (files.length === 0) return
    setDocQueueError('')

    const selectedMeta = DOC_UPLOAD_CATEGORIES.find((c) => c.type === docCategory) || DOC_UPLOAD_CATEGORIES[0]
    const nextItems = []
    for (const file of files) {
      if (file.size <= 0) {
        setDocQueueError(`"${file.name}" appears empty or corrupt. Select a valid PDF, JPG, or PNG file.`)
        continue
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        setDocQueueError(`"${file.name}" exceeds the 5 MB limit (${formatFileSize(file.size)}).`)
        continue
      }
      if (!ALLOWED_UPLOAD_EXT_RE.test(file.name || '') || (file.type && !ALLOWED_UPLOAD_MIMES.has(file.type.toLowerCase()))) {
        setDocQueueError(`"${file.name}" has an unsupported format. Only PDF, JPG, and PNG documents are allowed.`)
        continue
      }
      const alreadyQueued = queuedDocs.some((q) => q.file.name === file.name && q.file.size === file.size)
      if (alreadyQueued) continue
      const labelToUse =
        docCategory === 'SUPPORTING_DOC' && docCustomLabel.trim()
          ? docCustomLabel.trim()
          : selectedMeta.label
      nextItems.push({
        localId: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        file,
        documentType: docCategory,
        documentLabel: labelToUse,
      })
    }

    if (nextItems.length > 0) {
      setQueuedDocs((prev) => [...prev, ...nextItems])
      if (docCategory === 'SUPPORTING_DOC') setDocCustomLabel('')
    }
  }

  const removeQueuedDoc = (localId) => {
    setQueuedDocs((prev) => prev.filter((d) => d.localId !== localId))
  }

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

    const identityCheck = validateIdentityInputs(form.nationalId, form.kraPin)
    if (!identityCheck.valid) {
      toast.error('Please provide a valid Kenyan National ID number and Kenyan KRA PIN before submitting.')
      return
    }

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
        return
      }
    }

    const guarantorsPayload = []
    if (rawSlots.length > 0) {
      const splitDefault = Math.round(amountNum / rawSlots.length)
      for (const { idx, slot } of rawSlots) {
        let verifiedResult = slot.verified
        if (!verifiedResult || String(verifiedResult.memberNumber || '').toUpperCase() !== slot.memberNumber.trim().toUpperCase()) {
          verifiedResult = await verifyGuarantorSlot(idx)
        }
        if (!verifiedResult?.found || !verifiedResult?.eligible) {
          toast.error(verifiedResult?.reason || `Guarantor ${idx} must be an active eligible member before submitting.`)
          return
        }
        const proposedAmt = Number(slot.amountGuaranteed) > 0 ? Number(slot.amountGuaranteed) : splitDefault
        guarantorsPayload.push({
          memberId: verifiedResult.id,
          memberNumber: verifiedResult.memberNumber,
          amountGuaranteed: proposedAmt,
        })
      }
    }

    if (!declarationAccepted) {
      setFieldErrors((prev) => ({ ...prev, declaration: 'You must accept the applicant declaration before submitting.' }))
      toast.error('Please read and accept the Applicant Declaration before submitting your loan application.')
      return
    }

    setSubmitting(true)
    setUploadProgress(null)
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey('MEMLOAN')
    }
    try {
      const res = await api.post('/api/v1/loans/apply', {
        loanProductId: prod.id,
        principalAmount: amountNum,
        termMonths: termNum,
        purpose: form.purpose.trim(),
        nationalId: identityCheck.idNormalized,
        kraPin: identityCheck.kraNormalized,
        disbursementMethod: 'account_credit',
        intakeChannel: 'MEMBER_PORTAL',
        declarationAccepted: true,
        declarationVersion: DECLARATION_VERSION,
        ...(guarantorsPayload.length > 0 ? { guarantors: guarantorsPayload } : {}),
      }, {
        headers: {
          'Idempotency-Key': idempotencyKeyRef.current,
        },
      })
      idempotencyKeyRef.current = null
      const createdLoan = res.data?.data || null
      const targetAppId = createdLoan?.applicationId || createdLoan?.id

      const failedDocs = []
      if (queuedDocs.length > 0 && targetAppId) {
        for (let i = 0; i < queuedDocs.length; i += 1) {
          const docItem = queuedDocs[i]
          setUploadProgress({ current: i + 1, total: queuedDocs.length, fileName: docItem.file.name, percent: 0 })
          try {
            const fd = new window.FormData()
            fd.append('file', docItem.file)
            fd.append('documentType', docItem.documentType)
            fd.append('documentLabel', docItem.documentLabel)
            await api.post(`/api/v1/loans/${targetAppId}/documents`, fd, {
              headers: { 'Content-Type': 'multipart/form-data' },
              onUploadProgress: (evt) => {
                if (evt.total) {
                  const pct = Math.min(100, Math.round((evt.loaded * 100) / evt.total))
                  setUploadProgress({ current: i + 1, total: queuedDocs.length, fileName: docItem.file.name, percent: pct })
                }
              },
            })
          } catch (docErr) {
            failedDocs.push({ ...docItem, errorMessage: formatErrorMessage(docErr, 'Upload failed') })
          }
        }
      }

      if (failedDocs.length > 0) {
        toast.warning(`Application submitted, but ${failedDocs.length} attachment(s) failed to upload. Re-upload below in the document checklist.`)
        setQueuedDocs(failedDocs)
      } else {
        toast.success('Loan application submitted! Your guarantors and documents are now queued for confirmation and review.')
        setShowApply(false)
        setQueuedDocs([])
      }

      setUploadProgress(null)
      setDeclarationAccepted(false)
      setGuarantor1(EMPTY_GUARANTOR_SLOT())
      setGuarantor2(EMPTY_GUARANTOR_SLOT())
      setFieldErrors({ nationalId: '', kraPin: '', declaration: '' })
      setForm((prev) => ({
        ...prev,
        principalAmount: '',
        purpose: '',
        nationalId: identityCheck.idNormalized,
        kraPin: identityCheck.kraNormalized,
      }))
      if (createdLoan?.id) setSelectedLoanId(createdLoan.id)
      loadAll()
    } catch (err) {
      const parsed = parseApiError(err)
      if (!parsed.isFinancialUnknown) idempotencyKeyRef.current = null
      const msg = formatErrorMessage(parsed, 'Could not submit loan application')
      if (/kra\s*pin/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, kraPin: msg }))
      } else if (/national\s*id/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, nationalId: msg }))
      } else if (/declaration/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, declaration: msg }))
      }
      toast.error(msg)
    } finally {
      setSubmitting(false)
      setUploadProgress(null)
    }
  }

  const openSchedule = async (loan) => {
    setScheduleError(null)
    setLoadingScheduleId(loan.id)
    try {
      const res = await api.get(`/api/v1/loans/${loan.id}/schedule`)
      setScheduleData(res.data?.data || null)
    } catch (err) {
      const parsed = parseApiError(err)
      setScheduleError(parsed)
      toast.error(formatErrorMessage(parsed, 'Could not load repayment schedule'))
    } finally {
      setLoadingScheduleId(null)
    }
  }

  const respondGuarantor = async (id, action) => {
    if (guarantorBusyId) return
    setGuarantorBusyId(id)
    try {
      await api.patch(`/api/v1/loans/guarantors/${id}/${action}`, {})
      toast.success(`Guarantor request ${action === 'accept' ? 'accepted' : 'declined'}`)
      loadAll()
    } catch (err) {
      const parsed = parseApiError(err)
      toast.error(formatErrorMessage(parsed, 'Could not update guarantor commitment'))
    } finally {
      setGuarantorBusyId(null)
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
            {memberContext && (
              <div className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#493326] dark:text-[#D7BE9D] flex items-center gap-1.5 uppercase">
                    <UserCheck size={14} /> Verified Member Profile &amp; Financial Standing (Read-Only)
                  </span>
                  <Badge>{memberContext.status || 'ACTIVE'}</Badge>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-[#746C64]">Member Name</p>
                    <p className="font-bold text-[#292521] dark:text-ivory">{memberContext.fullName || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[#746C64]">Member Number</p>
                    <p className="font-mono font-bold text-[#493326] dark:text-[#D7BE9D]">{memberContext.memberNumber || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[#746C64]">Registered Phone</p>
                    <p className="font-mono font-semibold text-[#292521] dark:text-ivory">{memberContext.phone || 'Not set'}</p>
                  </div>
                  <div>
                    <p className="text-[#746C64]">National ID</p>
                    <p className="font-mono font-semibold text-[#292521] dark:text-ivory">{memberContext.nationalId || 'Enter below'}</p>
                  </div>
                  <div>
                    <p className="text-[#746C64]">Savings Balance</p>
                    <p className="font-bold text-[#287A52] tabular-nums">{formatKES(memberContext.savingsBalance || 0)}</p>
                  </div>
                  <div>
                    <p className="text-[#746C64]">Share Capital</p>
                    <p className="font-bold text-[#493326] dark:text-[#D7BE9D] tabular-nums">{formatKES(memberContext.shareCapitalBalance || 0)}</p>
                  </div>
                  <div>
                    <p className="text-[#746C64]">Outstanding Loans ({memberContext.activeLoansCount || 0})</p>
                    <p className="font-bold text-[#B42318] tabular-nums">{formatKES(memberContext.outstandingLoanBalance || 0)}</p>
                  </div>
                  <div>
                    <p className="text-[#746C64]">Total Repaid / Monthly Est.</p>
                    <p className="font-bold text-[#292521] dark:text-ivory tabular-nums">
                      {formatKES(memberContext.totalRepaid || 0)}
                      {memberContext.existingMonthlyObligations > 0 ? ` · ${formatKES(memberContext.existingMonthlyObligations)}/mo` : ''}
                    </p>
                  </div>
                </div>
              </div>
            )}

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

            <div className="p-4 rounded-xl bg-white dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#493326] dark:text-[#D7BE9D] uppercase">
                  Kenyan Identity &amp; KRA Tax Verification
                </p>
                <span className="text-[11px] text-[#746C64]">
                  {hasVerifiedProfileKra
                    ? 'Verified on your member profile'
                    : 'Required on your first loan application'}
                </span>
              </div>
              {memberIdentity.nationalId && !hasVerifiedProfileId && (
                <p className="text-[11px] text-[#9A5B13] bg-[#FEF6EB] border border-[#F5D0A9] rounded-lg px-3 py-1.5">
                  Your saved ID ({memberIdentity.nationalId}) does not meet Kenyan National ID format rules. Enter your authentic 7 to 9 digit National ID below to update your profile.
                </p>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-[#746C64]">Kenyan National ID Card Number *</label>
                  <input
                    required
                    type="text"
                    inputMode="numeric"
                    maxLength={9}
                    readOnly={hasVerifiedProfileId}
                    placeholder="e.g. 31849205 (7-9 digits)"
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
                    className={`w-full px-3 py-2 border rounded-xl mt-1 font-mono tabular-nums ${
                      hasVerifiedProfileId
                        ? 'bg-[#FAF7F1] text-[#493326] border-[#E8E1D8]'
                        : fieldErrors.nationalId
                          ? 'border-[#B42318] bg-[#FEF3F2]'
                          : 'border-[#E8E1D8] bg-white'
                    }`}
                  />
                  {fieldErrors.nationalId ? (
                    <p className="text-[11px] text-[#B42318] mt-1 font-medium">{fieldErrors.nationalId}</p>
                  ) : (
                    <p className="text-[11px] text-[#746C64] mt-1">
                      Numeric Kenyan ID only, minimum 7 digits (7 to 9 digits).
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-bold text-[#746C64]">Kenyan KRA PIN Number *</label>
                  <input
                    required
                    type="text"
                    maxLength={11}
                    readOnly={hasVerifiedProfileKra}
                    placeholder="e.g. A014982736K (11 characters)"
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
                    className={`w-full px-3 py-2 border rounded-xl mt-1 font-mono uppercase tabular-nums ${
                      hasVerifiedProfileKra
                        ? 'bg-[#FAF7F1] text-[#493326] border-[#E8E1D8]'
                        : fieldErrors.kraPin
                          ? 'border-[#B42318] bg-[#FEF3F2]'
                          : 'border-[#E8E1D8] bg-white'
                    }`}
                  />
                  {fieldErrors.kraPin ? (
                    <p className="text-[11px] text-[#B42318] mt-1 font-medium">{fieldErrors.kraPin}</p>
                  ) : (
                    <p className="text-[11px] text-[#746C64] mt-1">
                      Must be 11 characters: starts with A, 9 digits, ends with a letter (A-Z).
                    </p>
                  )}
                </div>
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

            <div className="p-4 rounded-xl bg-white dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#493326] dark:text-[#D7BE9D] uppercase flex items-center gap-1.5">
                  <ShieldCheck size={14} /> Guarantors (Optional Member Number Lookup &amp; Consent)
                </p>
                <span className="text-[11px] text-[#746C64]">
                  Guarantors must accept via their Member Dashboard before approval
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { idx: 1, title: 'First Guarantor Member Number', slot: guarantor1, setSlot: setGuarantor1, placeholder: 'e.g. MBR-20260002' },
                  { idx: 2, title: 'Second Guarantor Member Number', slot: guarantor2, setSlot: setGuarantor2, placeholder: 'e.g. MBR-20260003' },
                ].map(({ idx, title, slot, setSlot, placeholder }) => (
                  <div key={idx} className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-800/50 border border-[#E8E1D8] dark:border-ink-700 space-y-2">
                    <label className="text-xs font-bold text-[#746C64]">{title}</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder={placeholder}
                        value={slot.memberNumber}
                        onChange={(e) => {
                          const val = e.target.value.toUpperCase()
                          setSlot((prev) => ({ ...prev, memberNumber: val, verified: null, error: '' }))
                        }}
                        className="flex-1 px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white text-xs font-mono uppercase"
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
                    <div>
                      <label className="text-[11px] text-[#746C64]">Proposed Guaranteed Amount (KES — Optional Split)</label>
                      <input
                        type="number"
                        min="1"
                        step="any"
                        placeholder="Auto-splits loan principal if blank"
                        value={slot.amountGuaranteed}
                        onChange={(e) => setSlot((prev) => ({ ...prev, amountGuaranteed: e.target.value, verified: null, error: '' }))}
                        className="w-full px-3 py-1.5 border border-[#E8E1D8] rounded-lg bg-white text-xs mt-1 tabular-nums"
                      />
                    </div>
                    {slot.error && <p className="text-[11px] font-medium text-[#B42318]">{slot.error}</p>}
                    {!slot.error && slot.verified?.found && (
                      <div className="p-2 rounded-lg bg-white border border-[#E8E1D8] text-[11px] space-y-0.5">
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

            <div className="p-4 rounded-xl bg-white dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#493326] dark:text-[#D7BE9D] uppercase flex items-center gap-1.5">
                  <UploadCloud size={14} /> Supporting Documents (Attach Before Submitting — Max 5MB, PDF/JPG/PNG)
                </p>
                <span className="text-[11px] text-[#746C64]">
                  Salaried: optional payslip · Self-employed: Business Income / M-Pesa statement
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 items-center">
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value)}
                  className="px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white text-xs"
                >
                  {DOC_UPLOAD_CATEGORIES.map((c) => (
                    <option key={c.type} value={c.type}>{c.label}</option>
                  ))}
                </select>
                {docCategory === 'SUPPORTING_DOC' && (
                  <input
                    type="text"
                    placeholder="Document title (e.g. Tenancy / Permit)"
                    value={docCustomLabel}
                    onChange={(e) => setDocCustomLabel(e.target.value)}
                    className="px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white text-xs"
                  />
                )}
                <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-[#79563F] bg-[#FAF7F1] text-[#493326] text-xs font-semibold cursor-pointer hover:bg-[#F1ECE4]">
                  <Plus size={14} /> Select File(s)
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
              {docQueueError && <p className="text-xs font-medium text-[#B42318]">{docQueueError}</p>}
              {queuedDocs.length > 0 && (
                <div className="space-y-1.5">
                  {queuedDocs.map((qd) => (
                    <div key={qd.localId} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8] text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText size={14} className="text-[#79563F] shrink-0" />
                        <span className="font-semibold text-[#493326] shrink-0">{qd.documentLabel}:</span>
                        <span className="truncate text-[#292521]">{qd.file.name}</span>
                        <span className="text-[11px] text-[#746C64] shrink-0">({formatFileSize(qd.file.size)})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeQueuedDoc(qd.localId)}
                        className="text-[#B42318] hover:underline flex items-center gap-1 shrink-0"
                        aria-label={`Remove ${qd.file.name}`}
                      >
                        <Trash2 size={13} /> Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {uploadProgress && (
                <div className="p-2.5 rounded-lg bg-[#EEF2F6] border border-[#CBD5E1] text-xs space-y-1">
                  <div className="flex justify-between font-semibold text-[#292521]">
                    <span>Uploading {uploadProgress.current} of {uploadProgress.total}: {uploadProgress.fileName}</span>
                    <span>{uploadProgress.percent}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-white rounded-full overflow-hidden">
                    <div className="h-full bg-[#493326] transition-all" style={{ width: `${uploadProgress.percent}%` }} />
                  </div>
                </div>
              )}
            </div>

            {selectedProduct && (
              <div className="p-3.5 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] text-xs space-y-1">
                <p className="font-bold text-[#493326] flex items-center gap-1.5">
                  <Info size={14} /> SACCO Loan Policy Reminder ({selectedProduct.name})
                </p>
                <p className="text-[#574E47]">
                  {Number(selectedProduct.multiplierOfSavings || 0) > 0
                    ? `Eligibility multiplier: up to ${selectedProduct.multiplierOfSavings}x active savings${memberContext ? ` (your current cap: ${formatKES((memberContext.savingsBalance || 0) * Number(selectedProduct.multiplierOfSavings))})` : ''}. `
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
                  className="mt-0.5 rounded border-[#79563F] text-[#493326] focus:ring-[#493326]"
                />
                <span>I have read and agree to all four declarations above before submitting this application. *</span>
              </label>
              {fieldErrors.declaration && <p className="text-xs font-semibold text-[#B42318]">{fieldErrors.declaration}</p>}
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
                        <button
                          onClick={() => openSchedule(l)}
                          disabled={loadingScheduleId === l.id}
                          className="text-xs font-bold text-[#79563F] hover:underline flex items-center gap-1 disabled:opacity-50"
                        >
                          <Eye size={13} /> {loadingScheduleId === l.id ? 'Loading...' : 'Schedule'}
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

              {(trackedLoan.nationalId || trackedLoan.kraPin) && (
                <div className="mb-4 flex flex-wrap gap-3 text-xs">
                  {trackedLoan.nationalId && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8] font-mono text-[#493326]">
                      ID Number: <strong>{trackedLoan.nationalId}</strong>
                    </span>
                  )}
                  {trackedLoan.kraPin && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8] font-mono text-[#493326]">
                      KRA PIN: <strong>{trackedLoan.kraPin}</strong>
                    </span>
                  )}
                </div>
              )}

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

              {(trackedLoan.guarantors || []).length > 0 && (
                <div className="mb-4 p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#493326] dark:text-[#D7BE9D] flex items-center gap-1.5">
                      <ShieldCheck size={14} /> Nominated Guarantors &amp; Consent Status
                    </span>
                    <span className="text-[11px] font-semibold text-[#746C64]">
                      Accepted: {trackedLoan.guarantorSummary?.accepted ?? 0} / {trackedLoan.guarantors.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {trackedLoan.guarantors.map((g) => (
                      <div key={g.id} className="p-2.5 rounded-lg bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#292521] dark:text-ivory">
                            {g.guarantor?.firstName} {g.guarantor?.lastName} ({g.guarantor?.memberNumber})
                          </p>
                          <p className="text-[11px] text-[#746C64]">
                            Cover: {formatKES(g.amountGuaranteed)}
                            {g.respondedAt ? ` · Responded ${formatDate(g.respondedAt)}` : ' · Awaiting member response'}
                          </p>
                        </div>
                        <Badge>{g.status}</Badge>
                      </div>
                    ))}
                  </div>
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

      {scheduleError && (
        <InlineErrorAlert error={scheduleError} onRetry={() => setScheduleError(null)} />
      )}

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
                  <p className="text-[#746C64]">
                    Guaranteed Amount: {formatKES(g.amountGuaranteed)}
                    {g.respondedAt ? ` · Responded ${formatDate(g.respondedAt)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge>{g.status}</Badge>
                  {g.status === 'pending' && (
                    <>
                      <Button size="sm" icon={Check} loading={guarantorBusyId === g.id} disabled={Boolean(guarantorBusyId)} onClick={() => respondGuarantor(g.id, 'accept')}>Accept</Button>
                      <Button size="sm" variant="outline" icon={X} disabled={Boolean(guarantorBusyId)} onClick={() => respondGuarantor(g.id, 'decline')}>Decline</Button>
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

import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { ArrowLeft, Check, X, Banknote, ClipboardCheck, ShieldPlus, PhoneCall, RefreshCw, Printer, ShieldCheck, Clock, RotateCcw } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Badge from '../../components/common/Badge'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import EmptyState from '../../components/common/EmptyState'
import Modal from '../../components/modals/Modal'
import LoanDocumentChecklist from '../../components/loans/LoanDocumentChecklist'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { useAuth } from '../../hooks/useAuth'
import { canApproveLoans, canAppraiseLoans, canDisburseLoans } from '../../constants/roles'
import { formatKES, formatDate } from '../../utils/format'
import { createIdempotencyKey, formatErrorMessage, parseApiError } from '../../utils/apiError'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const LoanDetail = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const roleLower = (user?.role || '').toLowerCase()

  const canAppraise = canAppraiseLoans(user?.role)
  const canApprove = canApproveLoans(user?.role)
  const canDisburse = canDisburseLoans(user?.role)
  const canRepay = roleLower === 'accountant'

  const [loan, setLoan] = useState(null)
  const [schedule, setSchedule] = useState([])
  const [report, setReport] = useState(null)
  const [statement, setStatement] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [deferOpen, setDeferOpen] = useState(false)
  const [deferForm, setDeferForm] = useState({ reason: '', deferUntil: '' })
  const [returnOpen, setReturnOpen] = useState(false)
  const [returnReason, setReturnReason] = useState('')
  const [disburseOpen, setDisburseOpen] = useState(false)
  const [disburseForm, setDisburseForm] = useState({
    disbursementMethod: 'account_credit',
    disbursementReference: '',
    notes: '',
  })
  const [tab, setTab] = useState('schedule')

  const [appraisalForm, setAppraisalForm] = useState({
    monthlyIncome: '',
    monthlyExpenses: '',
    collateralVerified: true,
    guarantorsVerified: true,
    riskRating: 'LOW',
    recommendation: 'APPROVE',
    affordabilityNotes: '',
  })
  const [collateralForm, setCollateralForm] = useState({ assetType: 'Logbook', assetName: '', estimatedValue: '', documentReference: '' })
  const [followupForm, setFollowupForm] = useState({ activityType: 'CALL', outcome: '', nextFollowUpDate: '', notes: '' })
  const [restructureForm, setRestructureForm] = useState({ newTermMonths: '24', newInterestRate: '12', reason: '' })

  const loadAll = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [lRes, sRes, rRes, stRes] = await Promise.all([
        axios.get(`${API_URL}/loans/${id}`, authHeader()),
        axios.get(`${API_URL}/loans/${id}/schedule`, authHeader()),
        axios.get(`${API_URL}/loans/${id}/assessment-report`, authHeader()).catch(() => ({ data: { data: null } })),
        axios.get(`${API_URL}/loans/${id}/statement`, authHeader()).catch(() => ({ data: { data: null } })),
      ])
      setLoan(lRes.data?.data || null)
      setSchedule(sRes.data?.data?.schedule || [])
      setReport(rRes.data?.data || null)
      setStatement(stRes.data?.data || null)
    } catch (err) {
      setLoadError(parseApiError(err))
      setLoan(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [id])

  if (loading) return <div className="p-6 text-sm text-[#746C64]">Loading loan workspace...</div>
  if (loadError) return <div className="space-y-4"><button onClick={() => navigate('/loans')} className="flex items-center gap-1.5 text-sm text-[#746C64] hover:text-[#493326]"><ArrowLeft size={15} /> Back to loans</button><InlineErrorAlert error={loadError} onRetry={loadAll} /></div>
  if (!loan) return <EmptyState title="Loan not found" />

  const appTargetId = loan.applicationId || loan.id

  const submitAppraisal = async (e) => {
    e.preventDefault()
    if (actionBusy) return
    setActionBusy(true)
    try {
      await axios.post(`${API_URL}/loans/${appTargetId}/assess`, {
        ...appraisalForm,
        monthlyIncome: parseFloat(appraisalForm.monthlyIncome || 0),
        monthlyExpenses: parseFloat(appraisalForm.monthlyExpenses || 0),
      }, authHeader())
      toast.success('Appraisal & recommendation recorded and forwarded for Manager approval')
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Appraisal failed')
    } finally {
      setActionBusy(false)
    }
  }

  const handleDecision = async (action) => {
    if (actionBusy) return
    if (action === 'reject') {
      setRejectReason('')
      setRejectOpen(true)
      return
    }
    if (action === 'defer') {
      setDeferForm({ reason: '', deferUntil: '' })
      setDeferOpen(true)
      return
    }
    if (action === 'return') {
      setReturnReason('')
      setReturnOpen(true)
      return
    }
    if (action === 'disburse') {
      setDisburseForm({
        disbursementMethod: 'account_credit',
        disbursementReference: `DISB-${Date.now().toString().slice(-6)}`,
        notes: '',
      })
      setDisburseOpen(true)
      return
    }
    setActionBusy(true)
    try {
      if (action === 'approve') {
        await axios.patch(`${API_URL}/loans/${appTargetId}/approve`, { notes: 'Approved after credit appraisal review' }, authHeader())
        toast.success('Loan approved')
      } else if (action === 'verifyDetails') {
        await axios.patch(`${API_URL}/loans/${appTargetId}/verify-details`, {
          verified: true,
          approveUploadedDocs: true,
          notes: 'Details and documents verified from loan workspace',
        }, authHeader())
        toast.success('Member details and required documents verified')
      }
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Action blocked by workflow or Maker-Checker guard'))
    } finally {
      setActionBusy(false)
    }
  }

  const submitRejectModal = async (e) => {
    e.preventDefault()
    if (rejectReason.trim().length < 10) {
      toast.error('Please enter a rejection reason of at least 10 characters.')
      return
    }
    setActionBusy(true)
    try {
      await axios.patch(`${API_URL}/loans/${appTargetId}/reject`, { reason: rejectReason.trim() }, authHeader())
      toast.success('Loan rejected')
      setRejectOpen(false)
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to reject loan application'))
    } finally {
      setActionBusy(false)
    }
  }

  const submitDeferModal = async (e) => {
    e.preventDefault()
    if (deferForm.reason.trim().length < 10) {
      toast.error('Please enter a deferral reason of at least 10 characters.')
      return
    }
    setActionBusy(true)
    try {
      await axios.patch(`${API_URL}/loans/${appTargetId}/defer`, {
        reason: deferForm.reason.trim(),
        deferUntil: deferForm.deferUntil || undefined,
      }, authHeader())
      toast.success('Loan application deferred')
      setDeferOpen(false)
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to defer loan application'))
    } finally {
      setActionBusy(false)
    }
  }

  const submitReturnModal = async (e) => {
    e.preventDefault()
    if (returnReason.trim().length < 5) {
      toast.error('Please enter clear return instructions (minimum 5 characters).')
      return
    }
    setActionBusy(true)
    try {
      await axios.patch(`${API_URL}/loans/${appTargetId}/return`, { reason: returnReason.trim() }, authHeader())
      toast.success('Loan application returned to applicant for correction')
      setReturnOpen(false)
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to return loan application'))
    } finally {
      setActionBusy(false)
    }
  }

  const submitDisburseModal = async (e) => {
    e.preventDefault()
    setActionBusy(true)
    try {
      await axios.patch(`${API_URL}/loans/${appTargetId}/disburse`, {
        disbursementMethod: disburseForm.disbursementMethod || 'account_credit',
        disbursementReference: disburseForm.disbursementReference?.trim() || `DISB-${Date.now()}`,
        notes: disburseForm.notes?.trim() || undefined,
      }, {
        headers: {
          ...authHeader().headers,
          'Idempotency-Key': createIdempotencyKey(`DISB-${loan.id.slice(0, 8)}`),
        },
      })
      toast.success('Loan disbursed & repayment schedule generated')
      setDisburseOpen(false)
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Disbursement blocked — ensure documents are verified or check Maker-Checker guard'))
    } finally {
      setActionBusy(false)
    }
  }

  const submitCollateral = async (e) => {
    e.preventDefault()
    if (actionBusy) return
    setActionBusy(true)
    try {
      await axios.post(`${API_URL}/loans/${id}/collateral`, {
        ...collateralForm,
        estimatedValue: parseFloat(collateralForm.estimatedValue),
      }, authHeader())
      toast.success('Collateral registered')
      setCollateralForm({ assetType: 'Logbook', assetName: '', estimatedValue: '', documentReference: '' })
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save collateral')
    } finally {
      setActionBusy(false)
    }
  }

  const submitFollowup = async (e) => {
    e.preventDefault()
    if (actionBusy) return
    setActionBusy(true)
    try {
      await axios.post(`${API_URL}/loans/${id}/followups`, followupForm, authHeader())
      toast.success('Collection follow-up logged')
      setFollowupForm({ activityType: 'CALL', outcome: '', nextFollowUpDate: '', notes: '' })
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record follow-up')
    } finally {
      setActionBusy(false)
    }
  }

  const submitRestructure = async (e) => {
    e.preventDefault()
    if (actionBusy) return
    setActionBusy(true)
    try {
      await axios.post(`${API_URL}/loans/${id}/restructure-recommend`, {
        newTermMonths: parseInt(restructureForm.newTermMonths, 10),
        newInterestRate: parseFloat(restructureForm.newInterestRate),
        reason: restructureForm.reason,
      }, authHeader())
      toast.success('Restructuring proposal queued for Manager approval')
      setRestructureForm({ ...restructureForm, reason: '' })
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Restructure submission failed')
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <button onClick={() => navigate('/loans')} className="flex items-center gap-1.5 text-sm text-[#746C64] hover:text-[#493326]">
        <ArrowLeft size={15} /> Back to loans
      </button>

      <PageHeader
        title={`Loan ${loan.loanNumber}`}
        subtitle={`${loan.member?.firstName} ${loan.member?.lastName} (${loan.member?.memberNumber}) · ${loan.product?.name || loan.type} · ${loan.intakeChannel === 'MEMBER_PORTAL' ? 'Member Portal Intake' : 'Staff Assisted Intake'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {canApprove && ['pending', 'under_review', 'deferred'].includes(loan.status) && (
              <Button size="sm" icon={Check} loading={actionBusy} onClick={() => handleDecision('approve')}>Approve</Button>
            )}
            {canAppraise && ['pending', 'under_review', 'returned'].includes(loan.status) && (
              <Button size="sm" variant="outline" icon={Clock} loading={actionBusy} onClick={() => handleDecision('defer')}>Defer</Button>
            )}
            {canAppraise && ['pending', 'under_review', 'deferred'].includes(loan.status) && (
              <Button size="sm" variant="outline" icon={RotateCcw} loading={actionBusy} onClick={() => handleDecision('return')}>Return</Button>
            )}
            {canApprove && ['pending', 'under_review', 'deferred', 'returned', 'approved'].includes(loan.status) && (
              <Button size="sm" variant="outline" icon={X} loading={actionBusy} onClick={() => handleDecision('reject')}>Reject</Button>
            )}
            {canAppraise && ['pending', 'under_review', 'approved'].includes(loan.status) && !loan.detailsVerified && (
              <Button size="sm" variant="outline" icon={ShieldCheck} onClick={() => handleDecision('verifyDetails')}>Verify Details &amp; Docs</Button>
            )}
            {canDisburse && loan.status === 'approved' && (
              <Button size="sm" icon={Banknote} onClick={() => handleDecision('disburse')}>Disburse Loan</Button>
            )}
            {canRepay && ['disbursed', 'restructured'].includes(loan.status) && (
              <Button size="sm" icon={Banknote} onClick={() => navigate('/loans/repayment')}>Record Repayment</Button>
            )}
            <Button size="sm" variant="outline" icon={Printer} onClick={() => window.print()}>Print Report</Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card title="Principal Amount"><p className="text-xl font-black">{formatKES(loan.principalAmount)}</p></Card>
        <Card title="Outstanding Balance"><p className="text-xl font-black">{formatKES(loan.principalBalance)}</p></Card>
        <Card title="Interest & Term"><p className="text-xl font-black">{loan.interestRate}% · {loan.termMonths}m</p></Card>
        <Card title="Workflow Status"><Badge>{loan.status}</Badge></Card>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: 'schedule', label: 'Repayment Schedule' },
          { key: 'statement', label: `Repayments (${loan.repayments?.length || 0}) & Statement` },
          { key: 'documents', label: 'Checklist & Documents' },
          { key: 'appraisal', label: 'Appraisal & Eligibility Report' },
          { key: 'security', label: `Collateral (${loan.collateral?.length || 0}) & Guarantors (${loan.guarantors?.length || 0})` },
          { key: 'workflow', label: `Decision History (${loan.workflowHistory?.length || 0})` },
          ...(canAppraise ? [{ key: 'collections', label: `Follow-ups (${loan.followups?.length || 0}) & Restructure` }] : []),
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold ${tab === t.key ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8]'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'schedule' && (
        <Card title="Amortization & Repayment Schedule">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                  <th className="p-3">#</th>
                  <th className="p-3">Due Date</th>
                  <th className="p-3 text-right">Installment</th>
                  <th className="p-3 text-right">Principal</th>
                  <th className="p-3 text-right">Interest</th>
                  <th className="p-3 text-right">Paid</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {schedule.map((r) => (
                  <tr key={r.installmentNumber}>
                    <td className="p-3 font-mono">{r.installmentNumber}</td>
                    <td className="p-3 text-xs">{formatDate(r.dueDate)}</td>
                    <td className="p-3 text-right font-bold">{formatKES(r.dueAmount)}</td>
                    <td className="p-3 text-right">{formatKES(r.principalDue)}</td>
                    <td className="p-3 text-right">{formatKES(r.interestDue)}</td>
                    <td className="p-3 text-right text-[#287A52]">{formatKES(r.amountPaid)}</td>
                    <td className="p-3"><Badge>{r.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'statement' && (
        <div className="space-y-4">
          {statement?.clearance?.isCleared && (
            <div className="rounded-2xl bg-[#ECFDF3] border border-[#ABEFC6] p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#067647]">
                  Loan Settlement &amp; Clearance Certificate
                </p>
                <p className="font-display text-lg font-bold text-[#054F31] mt-1">
                  Facility Fully Settled — {statement.clearance.clearanceCertificateNo}
                </p>
                <p className="text-xs text-[#067647] mt-1">
                  Cleared on {formatDate(statement.clearance.clearedDate)} · {statement.clearance.releasedGuarantorsCount} guarantor pledge(s) released.
                </p>
              </div>
              <Button size="sm" variant="outline" icon={Printer} onClick={() => window.print()}>
                Print Clearance
              </Button>
            </div>
          )}

          {statement?.totals && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
              <Card title="Principal Disbursed"><p className="text-base font-bold">{formatKES(statement.totals.totalDisbursed)}</p></Card>
              <Card title="Principal Paid"><p className="text-base font-bold text-[#287A52]">{formatKES(statement.totals.totalPrincipalPaid)}</p></Card>
              <Card title="Interest Paid"><p className="text-base font-bold">{formatKES(statement.totals.totalInterestPaid)}</p></Card>
              <Card title="Penalties Assessed"><p className="text-base font-bold text-[#B42318]">{formatKES(statement.totals.totalPenaltiesAssessed)}</p></Card>
              <Card title="Closing Balance"><p className="text-base font-bold text-[#493326]">{formatKES(statement.totals.closingBalance)}</p></Card>
            </div>
          )}

          <Card title="Loan Ledger & Repayment History">
            {!statement?.ledger?.length ? (
              <p className="text-xs text-[#746C64]">No loan ledger postings recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b bg-[#FAF7F1] uppercase text-[#746C64]">
                      <th className="p-3">Date</th>
                      <th className="p-3">Reference</th>
                      <th className="p-3">Entry Type</th>
                      <th className="p-3">Description</th>
                      <th className="p-3 text-right">Debit</th>
                      <th className="p-3 text-right">Credit</th>
                      <th className="p-3 text-right">Running Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y tabular-nums">
                    {statement.ledger.map((row, idx) => (
                      <tr key={`${row.reference}-${idx}`}>
                        <td className="p-3 whitespace-nowrap">{formatDate(row.date)}</td>
                        <td className="p-3 font-mono-id font-bold">{row.reference}</td>
                        <td className="p-3"><Badge>{row.type}</Badge></td>
                        <td className="p-3 text-[#4B433C]">{row.description}</td>
                        <td className="p-3 text-right text-[#B42318]">{row.debit > 0 ? formatKES(row.debit) : '—'}</td>
                        <td className="p-3 text-right text-[#287A52] font-semibold">{row.credit > 0 ? formatKES(row.credit) : '—'}</td>
                        <td className="p-3 text-right font-bold">{formatKES(row.runningBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'documents' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white border border-[#E8E1D8] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="space-y-1">
              <span className="text-[#746C64]">
                ID / KRA Verification:{' '}
                <strong className="text-[#292521]">
                  {loan.detailsVerified
                    ? 'Verified by Administration'
                    : 'Pending Administrator Verification'}
                </strong>
              </span>
              {(loan.nationalId || loan.kraPin) && (
                <p className="font-mono-id text-xs text-[#79563F] dark:text-[#D7BE9D]">
                  {loan.nationalId ? `National ID: ${loan.nationalId}` : ''}
                  {loan.nationalId && loan.kraPin ? ' · ' : ''}
                  {loan.kraPin ? `KRA PIN: ${loan.kraPin}` : ''}
                </p>
              )}
            </div>
            {canAppraise && ['pending', 'under_review', 'approved'].includes(loan.status) && !loan.detailsVerified && (
              <Button size="sm" icon={ShieldCheck} onClick={() => handleDecision('verifyDetails')}>
                Verify Uploaded ID / KRA Docs
              </Button>
            )}
          </div>

          <LoanDocumentChecklist
            loanId={appTargetId}
            canReview={canAppraise}
            canUpload={canAppraise || roleLower === 'member'}
            onUpdated={loadAll}
          />
        </div>
      )}

      {tab === 'appraisal' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card title="Credit Eligibility & Assessment Report">
            {report?.eligibility ? (
              <div className="space-y-3 text-xs">
                <div className="flex justify-between p-3 rounded-xl bg-[#FAF7F1] border font-bold">
                  <span>Automated Score: {report.eligibility.score}%</span>
                  <span>DTI Ratio: {report.eligibility.dtiRatio}%</span>
                  <span>Eligible Limit: {formatKES(report.eligibility.eligibleAmount)}</span>
                </div>
                {(report.eligibility.reasons || []).map((r, i) => (
                  <div key={i} className="p-2.5 rounded-lg border border-[#E8E1D8] dark:border-ink-700 bg-[#FAF7F1] dark:bg-ink-900/60 text-[#292521] dark:text-ivory flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold uppercase ${r.pass ? 'bg-success-light text-success' : 'bg-warning-light text-warning'}`}>
                      {r.pass ? 'PASS' : 'WARNING'}
                    </span>
                    <span>{r.text}</span>
                  </div>
                ))}
                {report.appraisal && (
                  <div className="p-3 rounded-xl bg-white border space-y-1">
                    <p className="font-bold text-sm">Officer Recommendation: {report.appraisal.recommendation} ({report.appraisal.risk_rating} Risk)</p>
                    <p>Assessed By: {report.appraisal.officer_name}</p>
                    <p className="text-[#746C64]">{report.appraisal.affordability_notes}</p>
                  </div>
                )}
              </div>
            ) : <p className="text-xs text-[#746C64]">No assessment report available yet.</p>}
          </Card>

          {canAppraise && ['pending', 'under_review', 'deferred', 'returned'].includes(loan.status) && (
            <Card title="Loan Officer Appraisal & Forward for Authorization">
              <form onSubmit={submitAppraisal} className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-[#746C64]">Verified Monthly Income</label>
                    <input type="number" required value={appraisalForm.monthlyIncome} onChange={(e) => setAppraisalForm({ ...appraisalForm, monthlyIncome: e.target.value })} className="w-full px-3 py-2 border rounded-xl" />
                  </div>
                  <div>
                    <label className="text-xs text-[#746C64]">Monthly Commitments</label>
                    <input type="number" required value={appraisalForm.monthlyExpenses} onChange={(e) => setAppraisalForm({ ...appraisalForm, monthlyExpenses: e.target.value })} className="w-full px-3 py-2 border rounded-xl" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <select value={appraisalForm.recommendation} onChange={(e) => setAppraisalForm({ ...appraisalForm, recommendation: e.target.value })} className="px-3 py-2 border rounded-xl font-bold">
                    <option value="APPROVE">Recommend Approval</option>
                    <option value="REJECT">Recommend Rejection</option>
                    <option value="DEFER">Defer Decision</option>
                    <option value="RETURN">Return to Applicant</option>
                  </select>
                  <select value={appraisalForm.riskRating} onChange={(e) => setAppraisalForm({ ...appraisalForm, riskRating: e.target.value })} className="px-3 py-2 border rounded-xl">
                    <option value="LOW">Low Risk</option>
                    <option value="MEDIUM">Medium Risk</option>
                    <option value="HIGH">High Risk</option>
                  </select>
                </div>
                <div className="flex gap-4 text-xs">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={appraisalForm.collateralVerified} onChange={(e) => setAppraisalForm({ ...appraisalForm, collateralVerified: e.target.checked })} /> Collateral Verified</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={appraisalForm.guarantorsVerified} onChange={(e) => setAppraisalForm({ ...appraisalForm, guarantorsVerified: e.target.checked })} /> Guarantors Verified</label>
                </div>
                <textarea rows={3} placeholder="Affordability & credit assessment commentary..." value={appraisalForm.affordabilityNotes} onChange={(e) => setAppraisalForm({ ...appraisalForm, affordabilityNotes: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-xs" />
                <Button type="submit" icon={ClipboardCheck}>Record Appraisal &amp; Forward</Button>
              </form>
            </Card>
          )}
        </div>
      )}

      {tab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card title="Collateral Documentation">
            {canAppraise && (
              <form onSubmit={submitCollateral} className="grid grid-cols-2 gap-2 mb-4 pb-4 border-b text-xs">
                <input required placeholder="Asset Type (e.g. Title Deed)" value={collateralForm.assetType} onChange={(e) => setCollateralForm({ ...collateralForm, assetType: e.target.value })} className="px-3 py-2 border rounded-xl" />
                <input required placeholder="Asset Description" value={collateralForm.assetName} onChange={(e) => setCollateralForm({ ...collateralForm, assetName: e.target.value })} className="px-3 py-2 border rounded-xl" />
                <input required type="number" placeholder="Valuation (KES)" value={collateralForm.estimatedValue} onChange={(e) => setCollateralForm({ ...collateralForm, estimatedValue: e.target.value })} className="px-3 py-2 border rounded-xl" />
                <input placeholder="Document Reference #" value={collateralForm.documentReference} onChange={(e) => setCollateralForm({ ...collateralForm, documentReference: e.target.value })} className="px-3 py-2 border rounded-xl" />
                <div className="col-span-2 flex justify-end"><Button size="sm" type="submit" icon={ShieldPlus}>Add Collateral</Button></div>
              </form>
            )}
            <div className="space-y-2 text-xs">
              {(loan.collateral || []).length === 0 ? <p className="text-[#746C64]">No collateral documented yet.</p> : loan.collateral.map((c) => (
                <div key={c.id} className="p-3 rounded-xl bg-[#FAF7F1] border flex justify-between">
                  <div><p className="font-bold">{c.assetName} ({c.assetType})</p><p className="text-[#746C64]">Ref: {c.documentReference || '—'}</p></div>
                  <div className="text-right"><p className="font-bold">{formatKES(c.estimatedValue)}</p><Badge>{c.status}</Badge></div>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Assigned Guarantors">
            <div className="space-y-2 text-xs">
              {(loan.guarantors || []).length === 0 ? <p className="text-[#746C64]">No guarantors assigned yet.</p> : loan.guarantors.map((g) => (
                <div key={g.id} className="p-3 rounded-xl bg-[#FAF7F1] border flex justify-between">
                  <div>
                    <p className="font-bold">{g.guarantor?.firstName} {g.guarantor?.lastName}</p>
                    <p className="text-[#746C64]">
                      {g.guarantor?.memberNumber}
                      {g.respondedAt ? ` · Responded ${formatDate(g.respondedAt)}` : ' · Awaiting response'}
                    </p>
                  </div>
                  <div className="text-right"><p className="font-bold">{formatKES(g.amountGuaranteed)}</p><Badge>{g.status}</Badge></div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'workflow' && (
        <Card title="Loan Decision & Workflow Audit Trail">
          {(loan.decisionNotes || loan.rejectedReason) && (
            <div className="mb-4 p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] text-xs space-y-1">
              <p className="font-bold text-[#493326]">Latest Decision Remark</p>
              <p className="text-[#292521]">{loan.rejectedReason || loan.decisionNotes}</p>
              {loan.deferredUntil && (
                <p className="text-[#9A5B13] font-semibold">Deferred until: {formatDate(loan.deferredUntil)}</p>
              )}
            </div>
          )}
          {!(loan.workflowHistory || []).length ? (
            <p className="text-xs text-[#746C64]">No workflow events logged yet.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {loan.workflowHistory.map((item) => (
                <div key={item.id} className="p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#292521]">{item.action.replace(/_/g, ' ')}</p>
                    <p className="text-[#5A524B]">
                      By {item.actorName}{item.actorRole ? ` (${item.actorRole})` : ''}
                    </p>
                    {item.notes && <p className="text-[#292521] mt-1">{item.notes}</p>}
                    {item.deferUntil && <p className="text-[#9A5B13] mt-0.5">Defer review date: {formatDate(item.deferUntil)}</p>}
                  </div>
                  <span className="font-mono-id text-[#746C64]">{formatDate(item.timestamp)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'collections' && canAppraise && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card title="Collection Follow-ups & Arrears Activity">
            <form onSubmit={submitFollowup} className="space-y-2 mb-4 pb-4 border-b text-xs">
              <div className="grid grid-cols-2 gap-2">
                <select value={followupForm.activityType} onChange={(e) => setFollowupForm({ ...followupForm, activityType: e.target.value })} className="px-3 py-2 border rounded-xl">
                  <option value="CALL">Phone Call</option>
                  <option value="VISIT">Field Visit</option>
                  <option value="SMS">SMS Reminder</option>
                  <option value="PROMISE_TO_PAY">Promise To Pay</option>
                  <option value="NOTE">Internal Note</option>
                </select>
                <input type="date" value={followupForm.nextFollowUpDate} onChange={(e) => setFollowupForm({ ...followupForm, nextFollowUpDate: e.target.value })} className="px-3 py-2 border rounded-xl" />
              </div>
              <input placeholder="Outcome (e.g. Promised payment Friday)" value={followupForm.outcome} onChange={(e) => setFollowupForm({ ...followupForm, outcome: e.target.value })} className="w-full px-3 py-2 border rounded-xl" />
              <textarea required rows={2} placeholder="Collection call/visit notes..." value={followupForm.notes} onChange={(e) => setFollowupForm({ ...followupForm, notes: e.target.value })} className="w-full px-3 py-2 border rounded-xl" />
              <Button size="sm" type="submit" icon={PhoneCall}>Log Collection Activity</Button>
            </form>
            <div className="space-y-2 text-xs">
              {(loan.followups || []).map((f) => (
                <div key={f.id} className="p-3 rounded-xl bg-[#FAF7F1] border">
                  <div className="flex justify-between font-bold"><span>{f.activity_type}</span><span>{formatDate(f.created_at)}</span></div>
                  <p className="text-[#292521] mt-1">{f.notes}</p>
                  {f.outcome && <p className="text-[#746C64]">Outcome: {f.outcome}</p>}
                </div>
              ))}
            </div>
          </Card>

          <Card title="Recommend Loan Restructuring">
            {['disbursed', 'defaulted', 'restructured'].includes(loan.status) ? (
              <form onSubmit={submitRestructure} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[#746C64]">New Term (Months)</label>
                    <input type="number" required value={restructureForm.newTermMonths} onChange={(e) => setRestructureForm({ ...restructureForm, newTermMonths: e.target.value })} className="w-full px-3 py-2 border rounded-xl" />
                  </div>
                  <div>
                    <label className="text-[#746C64]">New Annual Rate (%)</label>
                    <input type="number" step="0.1" required value={restructureForm.newInterestRate} onChange={(e) => setRestructureForm({ ...restructureForm, newInterestRate: e.target.value })} className="w-full px-3 py-2 border rounded-xl" />
                  </div>
                </div>
                <textarea required minLength={10} rows={3} placeholder="Justification for restructuring (requires Manager approval)..." value={restructureForm.reason} onChange={(e) => setRestructureForm({ ...restructureForm, reason: e.target.value })} className="w-full px-3 py-2 border rounded-xl" />
                <Button size="sm" type="submit" icon={RefreshCw}>Submit Restructure Recommendation</Button>
              </form>
            ) : (
              <p className="text-xs text-[#746C64]">Restructuring can be recommended only on active or defaulted disbursed loans.</p>
            )}
          </Card>
        </div>
      )}

      <Modal open={rejectOpen} onClose={() => setRejectOpen(false)} title={`Reject Loan ${loan.loanNumber}`}>
        <form onSubmit={submitRejectModal} className="space-y-4 text-sm">
          <p className="text-xs text-[#746C64]">
            Enter a clear rejection reason (minimum 10 characters). The member will see this explanation on their portal.
          </p>
          <textarea
            required
            minLength={10}
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="e.g. Incomplete income evidence or ID copy mismatch..."
            className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl text-xs"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
            <Button type="submit" loading={actionBusy}>Confirm Rejection</Button>
          </div>
        </form>
      </Modal>

      <Modal open={deferOpen} onClose={() => setDeferOpen(false)} title={`Defer Loan ${loan.loanNumber}`}>
        <form onSubmit={submitDeferModal} className="space-y-4 text-sm">
          <div>
            <label htmlFor="defer-until-date" className="text-xs font-bold text-[#746C64]">Next Review Date (Optional)</label>
            <input
              id="defer-until-date"
              type="date"
              value={deferForm.deferUntil}
              onChange={(e) => setDeferForm((f) => ({ ...f, deferUntil: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl text-xs mt-1"
            />
          </div>
          <div>
            <label htmlFor="defer-reason-text" className="text-xs font-bold text-[#746C64]">Deferral Reason (minimum 10 characters)</label>
            <textarea
              id="defer-reason-text"
              required
              minLength={10}
              rows={3}
              value={deferForm.reason}
              onChange={(e) => setDeferForm((f) => ({ ...f, reason: e.target.value }))}
              placeholder="e.g. Awaiting committee review on revised collateral valuation..."
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl text-xs mt-1"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeferOpen(false)}>Cancel</Button>
            <Button type="submit" icon={Clock} loading={actionBusy}>Confirm Deferral</Button>
          </div>
        </form>
      </Modal>

      <Modal open={returnOpen} onClose={() => setReturnOpen(false)} title={`Return Loan ${loan.loanNumber} for Correction`}>
        <form onSubmit={submitReturnModal} className="space-y-4 text-sm">
          <div>
            <label htmlFor="return-reason-text" className="text-xs font-bold text-[#746C64]">Instructions for Applicant</label>
            <textarea
              id="return-reason-text"
              required
              minLength={5}
              rows={3}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="e.g. Upload a clearer front/back copy of National ID or update loan purpose..."
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl text-xs mt-1"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReturnOpen(false)}>Cancel</Button>
            <Button type="submit" icon={RotateCcw} loading={actionBusy}>Return to Applicant</Button>
          </div>
        </form>
      </Modal>

      <Modal open={disburseOpen} onClose={() => setDisburseOpen(false)} title={`Disburse Loan ${loan.loanNumber}`}>
        <form onSubmit={submitDisburseModal} className="space-y-4 text-sm">
          <div>
            <label className="text-xs font-bold text-[#746C64]">Disbursement Method</label>
            <select
              value={disburseForm.disbursementMethod}
              onChange={(e) => setDisburseForm((f) => ({ ...f, disbursementMethod: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl text-xs mt-1 bg-white"
            >
              <option value="account_credit">Member Savings Account Credit</option>
              <option value="mpesa">M-Pesa B2C Payout</option>
              <option value="bank_transfer">Bank Transfer / EFT</option>
              <option value="cash">SACCO Counter Cash</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-[#746C64]">Disbursement Reference</label>
            <input
              type="text"
              value={disburseForm.disbursementReference}
              onChange={(e) => setDisburseForm((f) => ({ ...f, disbursementReference: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl text-xs mt-1 font-mono"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[#746C64]">Optional Notes</label>
            <textarea
              rows={2}
              value={disburseForm.notes}
              onChange={(e) => setDisburseForm((f) => ({ ...f, notes: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl text-xs mt-1"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDisburseOpen(false)}>Cancel</Button>
            <Button type="submit" icon={Banknote} loading={actionBusy}>Confirm Disbursement</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default LoanDetail

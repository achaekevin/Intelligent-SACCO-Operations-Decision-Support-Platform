import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Plus, Eye, Check, X, ShieldCheck, CheckCircle2, Clock, AlertCircle, FileCheck2 } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import LoanDocumentChecklist from '../../components/loans/LoanDocumentChecklist'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatKES, formatDate } from '../../utils/format'
import { createIdempotencyKey, formatErrorMessage, parseApiError } from '../../utils/apiError'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const buildMemberMilestones = (loan) => {
  const m = loan?.milestones || {}
  const raw = String(loan?.rawStatus || loan?.status || '').toUpperCase()
  const isRejected = raw === 'REJECTED'
  const isDisbursed = ['DISBURSED', 'ACTIVE', 'PAID_OFF', 'COMPLETED', 'DEFAULTED', 'RESTRUCTURED'].includes(raw)
  const isPaidOff = raw === 'PAID_OFF' || raw === 'COMPLETED'
  const isApproved = raw === 'APPROVED' || isDisbursed
  const isVerified = raw === 'VERIFIED' || isApproved
  const isReturned = !!m.isReturned

  let stageHolder = 'Loan Officer Desk'
  let nextAction = 'Our Loan Officer is reviewing your documents and eligibility details.'
  if (isRejected) {
    stageHolder = 'Closed (Declined)'
    nextAction = m.decisionNotes
      ? `Review decision notice: ${m.decisionNotes}`
      : 'Contact your SACCO branch or Loan Officer for guidance before re-applying.'
  } else if (isPaidOff) {
    stageHolder = 'Completed'
    nextAction = 'Your loan has been fully settled. Thank you!'
  } else if (isDisbursed) {
    stageHolder = 'Active Repayment'
    nextAction = 'View your repayment schedule and keep up with due installments.'
  } else if (isApproved) {
    stageHolder = 'Finance / Disbursement Desk'
    nextAction = 'Your loan is approved. Finance is preparing your disbursement.'
  } else if (isReturned) {
    stageHolder = 'Your Action Required (Applicant)'
    nextAction = 'Please upload or correct the returned item(s) below so assessment can resume.'
  } else if (isVerified) {
    stageHolder = 'Credit Manager / Committee'
    nextAction = 'Document review is complete. Awaiting authorization decision.'
  } else if ((m.documentSummary?.missing || 0) > 0) {
    stageHolder = 'Applicant / Loan Officer Desk'
    nextAction = `Upload the remaining ${m.documentSummary.missing} required document(s) in your checklist below.`
  }

  const steps = [
    {
      label: 'Application Submitted',
      detail: `Received via ${loan?.intakeChannel === 'MEMBER_PORTAL' ? 'Member Portal' : 'Staff-Assisted Desk'}`,
      timestamp: m.appliedAt || loan?.applicationDate,
      state: 'done',
    },
    {
      label: 'Document Check & Review',
      detail: isReturned
        ? 'Returned for missing/corrected documents'
        : isVerified
          ? 'Documents checked & forwarded for decision'
          : 'Loan Officer checking attachments & eligibility',
      timestamp: m.assessedAt || null,
      state: isReturned ? 'attention' : isVerified ? 'done' : 'current',
    },
    {
      label: isRejected ? 'Application Declined' : 'Approval Decision',
      detail: isRejected
        ? (m.decisionNotes || 'Declined during authorization review')
        : isApproved
          ? 'Approved for disbursement'
          : 'Pending Credit Manager / Committee review',
      timestamp: isRejected ? (m.decidedAt || m.approvedAt) : m.approvedAt,
      state: isRejected ? 'rejected' : isApproved ? 'done' : isVerified && !isReturned ? 'current' : 'upcoming',
    },
    {
      label: 'Disbursement & Active Loan',
      detail: isPaidOff
        ? 'Loan cleared & paid in full'
        : isDisbursed
          ? 'Disbursed to account. Repayment schedule active.'
          : 'Awaiting Finance disbursement hand-off',
      timestamp: m.disbursedAt || null,
      state: isDisbursed ? 'done' : isApproved ? 'current' : 'upcoming',
    },
  ]

  return { stageHolder, nextAction, steps, returnedItems: m.documentSummary?.returnedItems || [], decisionNotes: m.decisionNotes }
}

const MemberLoans = () => {
  const [myLoans, setMyLoans] = useState([])
  const [products, setProducts] = useState([])
  const [guarantors, setGuarantors] = useState([])
  const [loading, setLoading] = useState(true)
  const [showApply, setShowApply] = useState(false)
  const [selectedLoanId, setSelectedLoanId] = useState(null)
  const [scheduleData, setScheduleData] = useState(null)
  const [form, setForm] = useState({ loanProductId: '', principalAmount: '', termMonths: 12, purpose: '' })
  const [submitting, setSubmitting] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const idempotencyKeyRef = useRef(null)

  const loadAll = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [lRes, pRes, gRes] = await Promise.all([
        axios.get(`${API_URL}/loans/my?limit=50`, authHeader()),
        axios.get(`${API_URL}/loans/products`, authHeader()),
        axios.get(`${API_URL}/loans/guarantors/my?limit=50`, authHeader()),
      ])
      const loadedLoans = lRes.data?.data || []
      setMyLoans(loadedLoans)
      if (loadedLoans.length > 0) {
        setSelectedLoanId((prev) => prev || loadedLoans[0].id)
      }
      const prods = pRes.data?.data || []
      setProducts(prods)
      if (!form.loanProductId && prods.length > 0) {
        setForm((f) => ({ ...f, loanProductId: prods[0].id }))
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
  }, [])

  const submitApplication = async (e) => {
    e.preventDefault()
    if (submitting) return
    setSubmitting(true)
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey('MEMLOAN')
    }
    try {
      const res = await axios.post(`${API_URL}/loans/apply`, {
        loanProductId: form.loanProductId || products[0]?.id,
        principalAmount: Number(form.principalAmount),
        termMonths: Number(form.termMonths),
        purpose: form.purpose,
        disbursementMethod: 'account_credit',
        intakeChannel: 'MEMBER_PORTAL',
      }, {
        headers: {
          ...authHeader().headers,
          'Idempotency-Key': idempotencyKeyRef.current,
        },
      })
      idempotencyKeyRef.current = null
      toast.success('Loan application submitted. Upload your required documents below.')
      setShowApply(false)
      setForm({ ...form, principalAmount: '', purpose: '' })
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
      const res = await axios.get(`${API_URL}/loans/${loan.id}/schedule`, authHeader())
      setScheduleData(res.data?.data || null)
    } catch {
      toast.error('Could not load repayment schedule')
    }
  }

  const respondGuarantor = async (id, action) => {
    try {
      await axios.patch(`${API_URL}/loans/guarantors/${id}/${action}`, {}, authHeader())
      toast.success(`Guarantor request ${action === 'accept' ? 'accepted' : 'declined'}`)
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Loans &amp; Guarantor Commitments"
        subtitle="Apply for loans, inspect repayment schedules, and manage guarantor invitations"
        actions={<Button icon={Plus} onClick={() => setShowApply((s) => !s)}>{showApply ? 'Cancel Application' : 'Apply for a Loan'}</Button>}
      />
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadAll} />}

      {showApply && (
        <Card title="Personal Loan Application">
          <form onSubmit={submitApplication} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="text-xs font-bold text-[#746C64]">Loan Product</label>
              <select
                required value={form.loanProductId}
                onChange={(e) => setForm({ ...form, loanProductId: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl mt-1"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.interestRate}% · Max {formatKES(p.maxAmount)})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-[#746C64]">Amount Requested (KES)</label>
              <input
                required type="number" min="1000" value={form.principalAmount}
                onChange={(e) => setForm({ ...form, principalAmount: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#746C64]">Repayment Period (Months)</label>
              <input
                required type="number" min="1" max="60" value={form.termMonths}
                onChange={(e) => setForm({ ...form, termMonths: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#746C64]">Loan Purpose</label>
              <input
                required minLength={10} placeholder="e.g. Home improvement or education fees"
                value={form.purpose}
                onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl mt-1"
              />
            </div>
            {(() => {
              const prod = products.find((p) => p.id === (form.loanProductId || products[0]?.id))
              if (!prod?.requiredDocuments?.length) return null
              return (
                <div className="md:col-span-2 p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] text-xs space-y-1">
                  <p className="font-bold text-[#493326]">Required Supporting Documents ({prod.name}):</p>
                  <ul className="list-disc pl-4 text-[#746C64]">
                    {prod.requiredDocuments.map((d) => (
                      <li key={d.type}>{d.label} ({d.required ? 'Required' : 'Optional'})</li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-[#746C64]">You can upload attachments right after submitting.</p>
                </div>
              )
            })()}
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit">Submit Loan Application</Button>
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
                  <th className="p-3 text-right">Outstanding</th>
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
                    <td className="p-3 text-right font-bold">{formatKES(l.principalAmount)}</td>
                    <td className="p-3 text-right">{formatKES(l.principalBalance)}</td>
                    <td className="p-3 text-xs">{l.termMonths} mo</td>
                    <td className="p-3 text-xs">{formatDate(l.applicationDate)}</td>
                    <td className="p-3"><Badge>{l.status}</Badge></td>
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <button onClick={() => setSelectedLoanId(l.id)} className="text-xs font-bold text-[#493326] hover:underline flex items-center gap-1">
                          <FileCheck2 size={13} /> Track &amp; Docs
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

      {(() => {
        const trackedLoan = myLoans.find((item) => item.id === selectedLoanId)
        if (!trackedLoan) return null
        const tracker = buildMemberMilestones(trackedLoan)
        return (
          <div className="space-y-4">
            <Card title={`Application Progress: ${trackedLoan.loanNumber} (${trackedLoan.product?.name || trackedLoan.type})`}>
              <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 text-xs">
                <div>
                  <span className="text-[#746C64] dark:text-ink-300 uppercase font-semibold">Currently Held By: </span>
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

            <LoanDocumentChecklist
              loanId={trackedLoan.applicationId || trackedLoan.id}
              canReview={false}
              canUpload={true}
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

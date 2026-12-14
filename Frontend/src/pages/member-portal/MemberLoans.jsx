import { useState, useEffect, useMemo } from 'react'
import { toast } from 'react-toastify'
import {
  Plus, Eye, Check, X, ShieldCheck, CheckCircle2, Clock,
  AlertCircle, FileText, RotateCcw,
} from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import UnifiedLoanApplicationForm from '../../components/loans/UnifiedLoanApplicationForm'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatKES, formatDate } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const buildMemberMilestones = (loan) => {
  const m = loan?.milestones || {}
  const raw = String(loan?.rawStatus || loan?.status || '').toUpperCase()
  const isRejected = raw === 'REJECTED'
  const isDeferred = raw === 'DEFERRED' || Boolean(m.isDeferred)
  const isDisbursed = ['DISBURSED', 'ACTIVE', 'PAID_OFF', 'COMPLETED', 'DEFAULTED', 'RESTRUCTURED'].includes(raw)
  const isPaidOff = raw === 'PAID_OFF' || raw === 'COMPLETED'
  const isApproved = raw === 'APPROVED' || isDisbursed
  const isReturned = raw === 'RETURNED' || raw === 'DRAFT' || Boolean(m.isReturned)
  const docSummary = m.documentSummary || {}
  const uploadedCount = (loan?.uploadedDocuments?.length || 0) || ((docSummary.uploaded || 0) + (docSummary.complete || 0))
  const docsVerified = Boolean(loan?.detailsVerified) || (docSummary.complete || 0) > 0
  const loanGuarantors = loan?.guarantors || []
  const acceptedGuarantors = loan?.guarantorSummary?.accepted
    ?? loanGuarantors.filter((g) => String(g.status).toLowerCase() === 'accepted').length
  const declinedGuarantors = loanGuarantors.filter((g) => String(g.status).toLowerCase() === 'declined').length
  const pendingGuarantors = Math.max(0, loanGuarantors.length - acceptedGuarantors - declinedGuarantors)

  let stageHolder = 'Under Review'
  let nextAction = pendingGuarantors > 0
    ? 'Waiting for guarantor acceptance and Administrator review.'
    : 'Your application and supporting documents are under review by the SACCO team.'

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
    stageHolder = 'Returned for Correction'
    nextAction = m.decisionNotes
      ? `Action required: ${m.decisionNotes}`
      : 'Please update your details or documents and resubmit this application.'
  } else if (isDeferred) {
    stageHolder = 'Application Deferred'
    nextAction = m.decisionNotes
      ? `Deferred: ${m.decisionNotes}${m.deferredUntil ? ` (Review date: ${formatDate(m.deferredUntil)})` : ''}`
      : 'Your application has been deferred pending additional review.'
  } else if (isApproved && docsVerified) {
    stageHolder = 'Approved & Verified — Ready for Release'
    nextAction = 'Your documents are verified and your loan is approved for disbursement.'
  } else if (isApproved) {
    stageHolder = 'Approved — Finalizing Release'
    nextAction = 'Your loan is approved and awaiting final verification before disbursement.'
  }

  const steps = [
    {
      label: 'Application Submitted',
      detail: `Received via ${loan?.intakeChannel === 'MEMBER_PORTAL' ? 'Member Portal' : 'Staff Desk'}${uploadedCount > 0 ? ` · ${uploadedCount} document(s) attached` : ''}`,
      timestamp: m.appliedAt || loan?.applicationDate,
      state: 'done',
    },
    {
      label: 'Guarantor Confirmation',
      detail: loanGuarantors.length === 0
        ? 'No guarantors linked'
        : declinedGuarantors > 0
          ? 'One or more guarantors declined'
          : acceptedGuarantors === loanGuarantors.length
            ? `All ${loanGuarantors.length} guarantor(s) accepted`
            : `Accepted ${acceptedGuarantors} of ${loanGuarantors.length} guarantor(s)`,
      timestamp: null,
      state: loanGuarantors.length === 0
        ? 'done'
        : declinedGuarantors > 0
          ? 'attention'
          : acceptedGuarantors === loanGuarantors.length
            ? 'done'
            : 'current',
    },
    {
      label: isRejected ? 'Application Rejected' : isDeferred ? 'Application Deferred' : 'Administrator & Officer Review',
      detail: isRejected
        ? (m.decisionNotes || 'Declined during Administrator review')
        : isReturned
          ? 'Returned for clarification — resubmit after updating'
          : isDeferred
            ? (m.decisionNotes || 'Deferred pending committee follow-up')
            : isApproved && docsVerified
              ? 'Approved & documents verified'
              : isApproved
                ? 'Approved — finalizing verification'
                : 'Under Administrator / Loan Officer review',
      timestamp: isRejected ? (m.decidedAt || m.approvedAt) : (loan?.detailsVerifiedAt || m.approvedAt),
      state: isRejected ? 'rejected' : (isReturned || isDeferred) ? 'attention' : isApproved ? 'done' : 'current',
    },
    {
      label: 'Receive Loan / Disbursement',
      detail: isPaidOff
        ? 'Loan cleared in full'
        : isDisbursed
          ? 'Funds released — repayment schedule active'
          : isRejected
            ? 'Application closed'
            : 'Released after approval & verification',
      timestamp: m.disbursedAt || null,
      state: isDisbursed ? 'done' : isRejected ? 'rejected' : isApproved ? 'current' : 'upcoming',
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
  const [showApply, setShowApply] = useState(true)
  const [selectedLoanId, setSelectedLoanId] = useState(null)
  const [scheduleData, setScheduleData] = useState(null)
  const [scheduleError, setScheduleError] = useState(null)
  const [loadingScheduleId, setLoadingScheduleId] = useState(null)
  const [guarantorBusyId, setGuarantorBusyId] = useState(null)
  const [resubmitBusy, setResubmitBusy] = useState(false)
  const [resubmitForm, setResubmitForm] = useState({ loanId: null, purpose: '', notes: '' })
  const [memberContext, setMemberContext] = useState(null)
  const [loadError, setLoadError] = useState(null)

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
      setProducts(pRes.data?.data || [])
      setMemberContext(ctxRes.data?.data || null)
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

  const handleResubmit = async (e) => {
    e.preventDefault()
    if (!resubmitForm.loanId || resubmitBusy) return
    setResubmitBusy(true)
    try {
      await api.patch(`/api/v1/loans/${resubmitForm.loanId}/resubmit`, {
        purpose: resubmitForm.purpose?.trim() || undefined,
        notes: resubmitForm.notes?.trim() || undefined,
      })
      toast.success('Loan application resubmitted for review')
      setResubmitForm({ loanId: null, purpose: '', notes: '' })
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(parseApiError(err), 'Failed to resubmit application'))
    } finally {
      setResubmitBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Loans &amp; Guarantor Commitments"
        subtitle="Apply for a loan in 4 steps, track guarantor confirmations, and view repayment schedules"
        actions={<Button icon={Plus} onClick={() => setShowApply((s) => !s)}>{showApply ? 'Hide Application Form' : 'Apply for a Loan'}</Button>}
      />
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadAll} />}

      {showApply && (
        <Card>
          <UnifiedLoanApplicationForm
            staffMode={false}
            products={products}
            memberContext={memberContext}
            onSubmitted={(createdLoan, { failedDocs }) => {
              if (!failedDocs?.length) {
                setShowApply(false)
              }
              if (createdLoan?.id) setSelectedLoanId(createdLoan.id)
              loadAll()
            }}
          />
        </Card>
      )}

      <Card>
        <h3 className="text-base font-bold text-[#292521] dark:text-ivory mb-4">
          My Loan Applications &amp; Active Facilities
        </h3>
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
                  <th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700">
                {myLoans.map((l) => (
                  <tr key={l.id} className={selectedLoanId === l.id ? 'bg-[#FAF7F1] dark:bg-ink-900/50' : ''}>
                    <td className="p-3 font-mono-id font-bold text-xs">{l.loanNumber}</td>
                    <td className="p-3 text-xs">{l.product?.name || l.type}</td>
                    <td className="p-3 text-right font-bold tabular-nums">{formatKES(l.principalAmount)}</td>
                    <td className="p-3 text-right tabular-nums">{formatKES(l.totalRepayable)}</td>
                    <td className="p-3 text-xs">{l.termMonths} mo</td>
                    <td className="p-3 text-xs">{formatDate(l.applicationDate)}</td>
                    <td className="p-3"><Badge>{l.status}</Badge></td>
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => setSelectedLoanId((prev) => (prev === l.id ? null : l.id))}
                          className="text-xs font-bold text-[#493326] hover:underline flex items-center gap-1"
                        >
                          <FileText size={13} /> {selectedLoanId === l.id ? 'Hide Details' : 'Details'}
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
        return (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-base font-bold text-[#292521] dark:text-ivory">
                Application Progress: {trackedLoan.loanNumber} ({trackedLoan.product?.name || trackedLoan.type})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {['returned', 'deferred'].includes(trackedLoan.status) && (
                  <Button
                    size="sm"
                    icon={RotateCcw}
                    onClick={() => setResubmitForm({
                      loanId: trackedLoan.id,
                      purpose: trackedLoan.purpose || '',
                      notes: '',
                    })}
                  >
                    Resubmit Application
                  </Button>
                )}
                <button onClick={() => setSelectedLoanId(null)} className="text-xs font-bold text-[#746C64] hover:underline">
                  Close Details
                </button>
              </div>
            </div>
            {resubmitForm.loanId === trackedLoan.id && (
              <form onSubmit={handleResubmit} className="mb-4 p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#79563F]/40 space-y-3 text-xs">
                <p className="font-bold text-[#493326] dark:text-[#D7BE9D]">Update &amp; Resubmit Application</p>
                <div>
                  <label htmlFor="resubmit-purpose" className="block font-semibold text-[#5A524B] dark:text-ink-300 mb-1">Loan Purpose</label>
                  <input
                    id="resubmit-purpose"
                    type="text"
                    required
                    minLength={5}
                    value={resubmitForm.purpose}
                    onChange={(e) => setResubmitForm((f) => ({ ...f, purpose: e.target.value }))}
                    className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-700 rounded-xl bg-white dark:bg-ink-800 text-[#292521] dark:text-ivory"
                  />
                </div>
                <div>
                  <label htmlFor="resubmit-notes" className="block font-semibold text-[#5A524B] dark:text-ink-300 mb-1">Response / Clarification Note</label>
                  <textarea
                    id="resubmit-notes"
                    rows={2}
                    value={resubmitForm.notes}
                    onChange={(e) => setResubmitForm((f) => ({ ...f, notes: e.target.value }))}
                    placeholder="Explain what was updated or attached..."
                    className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-700 rounded-xl bg-white dark:bg-ink-800 text-[#292521] dark:text-ivory"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setResubmitForm({ loanId: null, purpose: '', notes: '' })}>Cancel</Button>
                  <Button type="submit" size="sm" icon={RotateCcw} loading={resubmitBusy}>Submit Revision</Button>
                </div>
              </form>
            )}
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
                    <span className="px-2.5 py-1 rounded-lg bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 font-mono-id text-[#493326] dark:text-[#D7BE9D]">
                      ID Number: <strong>{trackedLoan.nationalId}</strong>
                    </span>
                  )}
                  {trackedLoan.kraPin && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 font-mono-id text-[#493326] dark:text-[#D7BE9D]">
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
                    <span className="text-xs font-semibold text-[#5A524B] dark:text-ink-300 tabular-nums">
                      Accepted: {trackedLoan.guarantorSummary?.accepted ?? 0} / {trackedLoan.guarantors.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {trackedLoan.guarantors.map((g) => (
                      <div key={g.id} className="p-2.5 rounded-lg bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#292521] dark:text-ivory">
                            {g.guarantor?.firstName} {g.guarantor?.lastName}{' '}
                            <span className="font-mono-id font-medium">({g.guarantor?.memberNumber})</span>
                          </p>
                          <p className="text-xs text-[#5A524B] dark:text-ink-300 tabular-nums">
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
                    <p className="text-[#5A524B] dark:text-ink-300">{st.detail}</p>
                    {st.timestamp && (
                      <p className="text-xs font-mono-id text-[#5A524B] dark:text-ink-300">{formatDate(st.timestamp)}</p>
                    )}
                  </div>
                ))}
              </div>
          </Card>
        )
      })()}

      {scheduleError && (
        <InlineErrorAlert error={scheduleError} onRetry={() => setScheduleError(null)} />
      )}

      {scheduleData && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-base font-bold text-[#292521] dark:text-ivory">
              Repayment Schedule: {scheduleData.loan?.loanNumber}
            </h3>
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

      <Card>
        <h3 className="text-base font-bold text-[#292521] dark:text-ivory mb-3">
          My Guarantor Commitments
        </h3>
        {guarantors.length === 0 ? (
          <p className="text-xs text-[#746C64] py-3 flex items-center gap-2">
            <ShieldCheck size={15} className="text-[#79563F]" /> You currently have no guarantor requests or commitments.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {guarantors.map((g) => (
              <div key={g.id} className="flex flex-wrap justify-between items-center p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 gap-2">
                <div>
                  <p className="font-bold text-[#292521] dark:text-ivory">
                    Borrower: {g.loan?.member?.firstName} {g.loan?.member?.lastName}{' '}
                    <span className="font-mono-id font-semibold">({g.loan?.loanNumber})</span>
                  </p>
                  <p className="text-[#5A524B] dark:text-ink-300 tabular-nums">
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

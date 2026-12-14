import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Plus, Check, X, Banknote, Eye, ShieldCheck } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import ConfirmDialog from '../../components/modals/ConfirmDialog'
import Modal from '../../components/modals/Modal'
import { useAuth } from '../../hooks/useAuth'
import { canApproveLoans, canAppraiseLoans, canDisburseLoans } from '../../constants/roles'
import { formatKES, formatDate } from '../../utils/format'
import { createIdempotencyKey, formatErrorMessage } from '../../utils/apiError'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const STATUS_TABS = [
  { key: '', label: 'All' },
  { key: 'pending', label: 'Submitted' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'approved', label: 'Approved' },
  { key: 'disbursed', label: 'Disbursed' },
  { key: 'completed', label: 'Completed' },
  { key: 'defaulted', label: 'Defaulted' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'arrears', label: 'Arrears & Overdue' },
]

const LoanList = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const canCreate = canAppraiseLoans(user?.role)
  const canApprove = canApproveLoans(user?.role)
  const canDisburse = canDisburseLoans(user?.role)

  const [list, setList] = useState([])
  const [arrearsData, setArrearsData] = useState({ summary: {}, items: [] })
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '')
  const [channelFilter, setChannelFilter] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [confirm, setConfirm] = useState(null)
  const [rejectModalLoan, setRejectModalLoan] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [disburseModalLoan, setDisburseModalLoan] = useState(null)
  const [disburseForm, setDisburseForm] = useState({
    disbursementMethod: 'account_credit',
    disbursementReference: '',
    notes: '',
  })
  const [busyId, setBusyId] = useState(null)

  const loadLoans = async () => {
    setLoading(true)
    try {
      if (statusFilter === 'arrears') {
        const res = await axios.get(`${API_URL}/loans/arrears`, authHeader())
        setArrearsData(res.data?.data || { summary: {}, items: [] })
      } else {
        const qsParams = new window.URLSearchParams({ limit: '100' })
        if (statusFilter) qsParams.set('status', statusFilter)
        if (channelFilter) qsParams.set('intakeChannel', channelFilter)
        const res = await axios.get(`${API_URL}/loans?${qsParams.toString()}`, authHeader())
        setList(res.data?.data || [])
      }
    } catch {
      toast.error('Failed to load loans')
      setList([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadLoans()
  }, [statusFilter, channelFilter])

  const handleAction = async () => {
    if (!confirm) return
    const targetLoan = confirm.loan
    const targetId = targetLoan.applicationId || targetLoan.id
    setBusyId(targetLoan.id)
    try {
      if (confirm.action === 'approve') {
        await axios.patch(`${API_URL}/loans/${targetId}/approve`, { notes: 'Approved via Loan Queue' }, authHeader())
        toast.success(`Loan ${targetLoan.loanNumber} approved`)
      } else if (confirm.action === 'verifyDocs') {
        await axios.patch(`${API_URL}/loans/${targetId}/verify-details`, {
          verified: true,
          approveUploadedDocs: true,
          notes: 'ID / KRA documents verified via Loan Queue',
        }, authHeader())
        toast.success(`Documents verified for ${targetLoan.loanNumber}`)
      }
      loadLoans()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Action blocked (verify Maker-Checker separation)'))
    } finally {
      setBusyId(null)
      setConfirm(null)
    }
  }

  const submitReject = async (e) => {
    e.preventDefault()
    if (!rejectModalLoan) return
    if (rejectReason.trim().length < 10) {
      toast.error('Please enter a rejection reason of at least 10 characters.')
      return
    }
    const targetId = rejectModalLoan.applicationId || rejectModalLoan.id
    setBusyId(rejectModalLoan.id)
    try {
      await axios.patch(`${API_URL}/loans/${targetId}/reject`, { reason: rejectReason.trim() }, authHeader())
      toast.success(`Loan ${rejectModalLoan.loanNumber} rejected`)
      setRejectModalLoan(null)
      setRejectReason('')
      loadLoans()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Could not reject loan application'))
    } finally {
      setBusyId(null)
    }
  }

  const submitDisburse = async (e) => {
    e.preventDefault()
    if (!disburseModalLoan) return
    const targetId = disburseModalLoan.applicationId || disburseModalLoan.id
    setBusyId(disburseModalLoan.id)
    try {
      await axios.patch(`${API_URL}/loans/${targetId}/disburse`, {
        disbursementMethod: disburseForm.disbursementMethod || 'account_credit',
        disbursementReference: disburseForm.disbursementReference?.trim() || `DISB-${Date.now()}`,
        notes: disburseForm.notes?.trim() || undefined,
      }, {
        headers: {
          ...authHeader().headers,
          'Idempotency-Key': createIdempotencyKey(`DISB-${String(targetId).slice(0, 8)}`),
        },
      })
      toast.success(`Loan ${disburseModalLoan.loanNumber} disbursed to member account`)
      setDisburseModalLoan(null)
      loadLoans()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Disbursement blocked — ensure ID/KRA docs are uploaded and verified'))
    } finally {
      setBusyId(null)
    }
  }

  const filteredList = list.filter((r) => {
    const q = searchTerm.trim().toLowerCase()
    if (!q) return true
    const hay = [
      r.loanNumber,
      r.applicationNumber,
      r.member?.firstName,
      r.member?.lastName,
      r.member?.memberNumber,
      r.nationalId,
      r.kraPin,
      r.product?.name,
    ].filter(Boolean).join(' ').toLowerCase()
    return hay.includes(q)
  })

  return (
    <div className="space-y-5">
      <PageHeader
        title="Loan Portfolio & Application Pipeline"
        subtitle={`${list.length} loan facilities and applications`}
        actions={canCreate ? <Button icon={Plus} onClick={() => navigate('/loans/apply')}>New Application</Button> : null}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {STATUS_TABS.map((t) => (
            <button
              key={t.key || 'all'}
              onClick={() => setStatusFilter(t.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                statusFilter === t.key ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8] text-[#292521]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search ref, member, ID, or KRA..."
            className="px-3 py-1.5 rounded-xl text-xs bg-white border border-[#E8E1D8] text-[#292521] w-52"
          />
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white border border-[#E8E1D8] text-[#292521]"
          >
            <option value="">All Intake Channels</option>
            <option value="STAFF_ASSISTED">Staff Assisted Desk</option>
            <option value="MEMBER_PORTAL">Member Portal</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8E1D8] shadow-card overflow-x-auto">
        {loading ? (
          <p className="p-6 text-sm text-[#746C64]">Loading loan portfolio...</p>
        ) : statusFilter === 'arrears' ? (
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
              <div className="p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8]">
                <span className="text-[#746C64]">Loans in Arrears</span>
                <p className="text-lg font-bold text-[#1F1B18] mt-1">{arrearsData.summary?.totalArrearsLoans || 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-[#FEF3F2] border border-[#FECDCA]">
                <span className="text-[#912018]">Overdue Installments Total</span>
                <p className="text-lg font-bold text-[#B42318] mt-1">{formatKES(arrearsData.summary?.totalOverdueAmount || 0)}</p>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8]">
                <span className="text-[#746C64]">At-Risk Principal + Interest</span>
                <p className="text-lg font-bold text-[#493326] mt-1">{formatKES(arrearsData.summary?.totalAtRiskBalance || 0)}</p>
              </div>
              <div className="p-3 rounded-xl bg-[#FFFAEB] border border-[#FEDF89]">
                <span className="text-[#B54708]">Pending Late Penalties</span>
                <p className="text-lg font-bold text-[#B54708] mt-1">{formatKES(arrearsData.summary?.totalPendingPenalties || 0)}</p>
              </div>
            </div>

            {(!arrearsData.items || arrearsData.items.length === 0) ? (
              <p className="p-6 text-center text-sm text-[#746C64]">No loans currently in arrears.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b bg-[#FAF7F1] uppercase text-[#746C64]">
                    <th className="p-3">Loan #</th>
                    <th className="p-3">Member</th>
                    <th className="p-3 text-right">Days Past Due</th>
                    <th className="p-3">Risk Classification</th>
                    <th className="p-3 text-right">Overdue Amount</th>
                    <th className="p-3 text-right">Pending Penalties</th>
                    <th className="p-3">Latest Follow-up</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y tabular-nums">
                  {arrearsData.items.map((item) => (
                    <tr key={item.loanId} className="hover:bg-[#FAF7F1]">
                      <td className="p-3 font-mono-id font-bold">{item.loanNumber}</td>
                      <td className="p-3">
                        <p className="font-semibold text-[#1F1B18]">{item.memberName}</p>
                        <p className="font-mono-id text-[#746C64]">{item.memberNumber}{item.phone ? ` · ${item.phone}` : ''}</p>
                      </td>
                      <td className="p-3 text-right font-bold text-[#B42318]">{item.daysPastDue}d</td>
                      <td className="p-3"><Badge variant={item.daysPastDue > 30 ? 'danger' : 'warning'}>{item.riskBucket}</Badge></td>
                      <td className="p-3 text-right font-bold text-[#B42318]">{formatKES(item.overdueAmount)}</td>
                      <td className="p-3 text-right">{formatKES(item.pendingPenalties)}</td>
                      <td className="p-3 text-[#4B433C]">{item.latestFollowupOutcome || 'No follow-up logged'}</td>
                      <td className="p-3">
                        <button
                          onClick={() => navigate(`/loans/${item.loanId}`)}
                          className="px-2.5 py-1 rounded-lg border border-[#E8E1D8] bg-white hover:bg-[#FAF7F1] text-[#493326] font-semibold"
                        >
                          Manage / Follow-up
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : filteredList.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#746C64]">No loan applications match this filter.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                <th className="p-3">Reference</th>
                <th className="p-3">Member &amp; Identity</th>
                <th className="p-3">Product</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3">Docs</th>
                <th className="p-3">Applied</th>
                <th className="p-3">Status</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredList.map((r) => {
                const docsCount = r.uploadedDocuments?.length || 0
                const busy = busyId === r.id
                return (
                <tr key={r.id} className="hover:bg-[#FAF7F1] dark:hover:bg-ink-700/30">
                  <td className="p-3 font-mono-id font-bold text-xs">
                    {r.loanNumber || r.applicationNumber}
                    <div className="text-xs font-sans font-medium text-[#5A524B] dark:text-ink-300 mt-0.5">
                      {r.intakeChannel === 'MEMBER_PORTAL' ? 'Member Portal' : 'Staff Assisted'}
                    </div>
                  </td>
                  <td className="p-3">
                    <p className="font-semibold text-xs text-[#292521] dark:text-ivory">{r.member ? `${r.member.firstName} ${r.member.lastName}` : '—'}</p>
                    <p className="text-xs font-mono-id text-[#5A524B] dark:text-ink-300">{r.member?.memberNumber}</p>
                    {(r.nationalId || r.kraPin) && (
                      <p className="text-xs font-mono-id text-[#79563F] dark:text-[#D7BE9D] mt-0.5">
                        {r.nationalId ? `ID: ${r.nationalId}` : ''}
                        {r.nationalId && r.kraPin ? ' · ' : ''}
                        {r.kraPin ? `KRA: ${r.kraPin}` : ''}
                      </p>
                    )}
                  </td>
                  <td className="p-3 text-xs">{r.product?.name || r.type}</td>
                  <td className="p-3 text-right font-bold tabular-nums">
                    {formatKES(r.principalAmount)}
                    <div className="text-xs font-normal text-[#5A524B] dark:text-ink-300">{r.termMonths} mo</div>
                  </td>
                  <td className="p-3 text-xs">
                    {r.detailsVerified ? (
                      <Badge variant="success">Verified ({docsCount})</Badge>
                    ) : docsCount > 0 ? (
                      <Badge variant="info">{docsCount} Uploaded</Badge>
                    ) : (
                      <Badge variant="warning">Pending Upload</Badge>
                    )}
                  </td>
                  <td className="p-3 text-xs">{formatDate(r.applicationDate)}</td>
                  <td className="p-3"><Badge>{r.status}</Badge></td>
                  <td className="p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={() => navigate(`/loans/${r.id}`)}
                        className="px-2 py-1 rounded-lg border border-[#E8E1D8] bg-white hover:bg-[#FAF7F1] text-[#493326] text-xs font-semibold flex items-center gap-1"
                      >
                        <Eye size={13} /> Open
                      </button>
                      {canApprove && ['pending', 'under_review'].includes(r.status) && (
                        <button
                          disabled={busy}
                          onClick={() => setConfirm({ loan: r, action: 'approve' })}
                          className="px-2.5 py-1 rounded-lg bg-[#287A52] hover:bg-[#1f6241] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                          title="Approve Loan"
                        >
                          <Check size={13} /> Approve
                        </button>
                      )}
                      {canApprove && ['pending', 'under_review', 'approved'].includes(r.status) && (
                        <button
                          disabled={busy}
                          onClick={() => { setRejectModalLoan(r); setRejectReason('') }}
                          className="px-2.5 py-1 rounded-lg bg-[#B42318] hover:bg-[#911b12] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                          title="Reject Loan"
                        >
                          <X size={13} /> Reject
                        </button>
                      )}
                      {canCreate && ['pending', 'under_review', 'approved'].includes(r.status) && docsCount > 0 && !r.detailsVerified && (
                        <button
                          disabled={busy}
                          onClick={() => setConfirm({ loan: r, action: 'verifyDocs' })}
                          className="px-2.5 py-1 rounded-lg bg-[#79563F] hover:bg-[#614432] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <ShieldCheck size={13} /> Verify Docs
                        </button>
                      )}
                      {canDisburse && r.status === 'approved' && (
                        <button
                          disabled={busy}
                          onClick={() => {
                            setDisburseModalLoan(r)
                            setDisburseForm({
                              disbursementMethod: 'account_credit',
                              disbursementReference: `DISB-${Date.now().toString().slice(-6)}`,
                              notes: '',
                            })
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#493326] hover:bg-[#3A271C] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <Banknote size={13} /> Disburse
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={handleAction}
        title={
          confirm?.action === 'approve'
            ? 'Approve Loan Application?'
            : 'Verify Uploaded ID / KRA Documents?'
        }
        description={`Confirm ${confirm?.action === 'approve' ? 'approval' : 'document verification'} on ${confirm?.loan?.loanNumber || ''} for KES ${Number(confirm?.loan?.principalAmount || 0).toLocaleString()}.`}
        confirmLabel={confirm?.action === 'approve' ? 'Approve' : 'Verify Docs'}
      />

      <Modal
        open={!!rejectModalLoan}
        onClose={() => setRejectModalLoan(null)}
        title={`Reject Loan ${rejectModalLoan?.loanNumber || ''}`}
      >
        <form onSubmit={submitReject} className="space-y-4 text-sm">
          <p className="text-xs text-[#746C64]">
            Provide a rejection reason (minimum 10 characters). The member will see this explanation on their portal.
          </p>
          <textarea
            required
            minLength={10}
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="e.g. Uploaded ID scan is unclear or eligibility limit exceeded..."
            className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl text-xs"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectModalLoan(null)}>Cancel</Button>
            <Button type="submit" loading={busyId === rejectModalLoan?.id}>Confirm Rejection</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!disburseModalLoan}
        onClose={() => setDisburseModalLoan(null)}
        title={`Disburse Loan ${disburseModalLoan?.loanNumber || ''}`}
      >
        <form onSubmit={submitDisburse} className="space-y-4 text-sm">
          <div className="p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] text-xs space-y-1">
            <p className="font-bold text-[#292521]">
              {disburseModalLoan?.member?.firstName} {disburseModalLoan?.member?.lastName} ({disburseModalLoan?.member?.memberNumber})
            </p>
            <p className="text-[#746C64]">
              Principal: <strong>{formatKES(disburseModalLoan?.principalAmount || 0)}</strong> · Term: {disburseModalLoan?.termMonths} months
            </p>
          </div>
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
            <label className="text-xs font-bold text-[#746C64]">Notes (Optional)</label>
            <textarea
              rows={2}
              value={disburseForm.notes}
              onChange={(e) => setDisburseForm((f) => ({ ...f, notes: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl text-xs mt-1"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDisburseModalLoan(null)}>Cancel</Button>
            <Button type="submit" icon={Banknote} loading={busyId === disburseModalLoan?.id}>Confirm Disbursement</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default LoanList

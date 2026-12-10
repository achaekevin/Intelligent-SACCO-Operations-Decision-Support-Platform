import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Plus, Check, X, Banknote, Eye } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import ConfirmDialog from '../../components/modals/ConfirmDialog'
import { useAuth } from '../../hooks/useAuth'
import { formatKES, formatDate } from '../../utils/format'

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
]

const LoanList = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const roleLower = (user?.role || '').toLowerCase()

  const canCreate = ['sacco_admin', 'manager', 'loan_officer'].includes(roleLower)
  const canApprove = ['sacco_admin', 'manager'].includes(roleLower)
  const canDisburse = ['accountant', 'sacco_admin'].includes(roleLower)

  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '')
  const [channelFilter, setChannelFilter] = useState('')
  const [confirm, setConfirm] = useState(null)

  const loadLoans = async () => {
    setLoading(true)
    try {
      const qsParams = new window.URLSearchParams({ limit: '100' })
      if (statusFilter) qsParams.set('status', statusFilter)
      if (channelFilter) qsParams.set('intakeChannel', channelFilter)
      const res = await axios.get(`${API_URL}/loans?${qsParams.toString()}`, authHeader())
      setList(res.data?.data || [])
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
    try {
      const targetId = confirm.loan.applicationId || confirm.loan.id
      if (confirm.action === 'approve') {
        await axios.patch(`${API_URL}/loans/${targetId}/approve`, { notes: 'Approved via Loan Queue' }, authHeader())
        toast.success(`Loan ${confirm.loan.loanNumber} approved`)
      } else if (confirm.action === 'reject') {
        await axios.patch(`${API_URL}/loans/${targetId}/reject`, { reason: 'Application declined during committee review' }, authHeader())
        toast.success(`Loan ${confirm.loan.loanNumber} rejected`)
      } else if (confirm.action === 'disburse') {
        await axios.patch(`${API_URL}/loans/${targetId}/disburse`, {
          disbursementMethod: 'account_credit',
          disbursementReference: `DISB-${Date.now()}`,
        }, authHeader())
        toast.success(`Loan ${confirm.loan.loanNumber} disbursed to member account`)
      }
      loadLoans()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action blocked (verify Maker-Checker separation)')
    } finally {
      setConfirm(null)
    }
  }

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

      <div className="bg-white rounded-2xl border border-[#E8E1D8] shadow-card overflow-x-auto">
        {loading ? (
          <p className="p-6 text-sm text-[#746C64]">Loading loan portfolio...</p>
        ) : list.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#746C64]">No loan applications match this status.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                <th className="p-3">Reference</th>
                <th className="p-3">Member</th>
                <th className="p-3">Product</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3">Term</th>
                <th className="p-3">Applied</th>
                <th className="p-3">Status</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.map((r) => (
                <tr key={r.id} className="hover:bg-[#FAF7F1]">
                  <td className="p-3 font-mono font-bold text-xs">
                    {r.loanNumber || r.applicationNumber}
                    <div className="text-[10px] font-sans font-semibold text-[#746C64]">
                      {r.intakeChannel === 'MEMBER_PORTAL' ? 'Member Portal' : 'Staff Assisted'}
                    </div>
                  </td>
                  <td className="p-3 font-semibold">{r.member ? `${r.member.firstName} ${r.member.lastName}` : '—'}</td>
                  <td className="p-3 text-xs">{r.product?.name || r.type}</td>
                  <td className="p-3 text-right font-bold">{formatKES(r.principalAmount)}</td>
                  <td className="p-3 text-xs">{r.termMonths} mo</td>
                  <td className="p-3 text-xs">{formatDate(r.applicationDate)}</td>
                  <td className="p-3"><Badge>{r.status}</Badge></td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => navigate(`/loans/${r.id}`)}
                        className="text-[#493326] text-xs font-bold hover:underline flex items-center gap-1"
                      >
                        <Eye size={13} /> Open
                      </button>
                      {canApprove && ['pending', 'under_review'].includes(r.status) && (
                        <>
                          <button
                            onClick={() => setConfirm({ loan: r, action: 'approve' })}
                            className="p-1 rounded text-[#287A52] hover:bg-[#EAF5EF]"
                            title="Approve Loan"
                          >
                            <Check size={15} />
                          </button>
                          <button
                            onClick={() => setConfirm({ loan: r, action: 'reject' })}
                            className="p-1 rounded text-[#B42318] hover:bg-[#FDECEC]"
                            title="Reject Loan"
                          >
                            <X size={15} />
                          </button>
                        </>
                      )}
                      {canDisburse && r.status === 'approved' && (
                        <button
                          onClick={() => setConfirm({ loan: r, action: 'disburse' })}
                          className="px-2 py-1 rounded bg-[#493326] text-white text-[11px] font-bold flex items-center gap-1"
                        >
                          <Banknote size={12} /> Disburse
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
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
            : confirm?.action === 'disburse'
              ? 'Disburse Approved Loan?'
              : 'Reject Loan Application?'
        }
        description={`Confirm ${confirm?.action} on ${confirm?.loan?.loanNumber || ''} for KES ${Number(confirm?.loan?.principalAmount || 0).toLocaleString()}.`}
        confirmLabel={confirm?.action === 'approve' ? 'Approve' : confirm?.action === 'disburse' ? 'Disburse' : 'Reject'}
        danger={confirm?.action === 'reject'}
      />
    </div>
  )
}

export default LoanList

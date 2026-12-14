import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { DollarSign, TrendingUp, Users, Eye, Plus, ArrowLeftRight, SlidersHorizontal } from 'lucide-react'
import { toast } from 'react-toastify'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import DataTable from '../../components/tables/DataTable'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import Modal from '../../components/modals/Modal'
import { useAuth } from '../../hooks/useAuth'
import { formatKES, formatDate, formatDateTime } from '../../utils/format'
import { createIdempotencyKey, formatErrorMessage } from '../../utils/apiError'

const ShareCapital = () => {
  const navigate = useNavigate()
  const { user } = useAuth()
  const roleLower = String(user?.role || '').toLowerCase()
  const canManageEquity = ['sacco_admin', 'accountant', 'manager'].includes(roleLower)
  const canAdjust = ['sacco_admin', 'accountant'].includes(roleLower)

  const [tab, setTab] = useState('accounts')
  const [accounts, setAccounts] = useState([])
  const [transactions, setTransactions] = useState([])
  const [members, setMembers] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const [contribOpen, setContribOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [adjustOpen, setAdjustOpen] = useState(false)

  const [contribForm, setContribForm] = useState({ memberId: '', amount: '', paymentMethod: 'CASH', externalReference: '', description: '' })
  const [transferForm, setTransferForm] = useState({ fromMemberId: '', toMemberId: '', amount: '', reason: '' })
  const [adjustForm, setAdjustForm] = useState({ memberId: '', amountDelta: '', reason: '' })

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [accRes, txRes, memRes] = await Promise.all([
        api.get('/api/v1/shares/accounts'),
        api.get('/api/v1/shares/transactions?limit=100'),
        api.get('/api/v1/members?limit=100').catch(() => ({ data: { data: [] } })),
      ])
      setAccounts(accRes.data?.data || [])
      setTransactions(txRes.data?.data || [])
      setMembers(memRes.data?.data || [])
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to load share capital records'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const submitContribution = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await api.post('/api/v1/shares/contribute', {
        ...contribForm,
        amount: parseFloat(contribForm.amount),
      }, { headers: { 'Idempotency-Key': createIdempotencyKey('SHR-CONT') } })
      toast.success('Share capital contribution posted and journalized')
      setContribOpen(false)
      setContribForm({ memberId: '', amount: '', paymentMethod: 'CASH', externalReference: '', description: '' })
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to post share contribution'))
    } finally {
      setBusy(false)
    }
  }

  const submitTransfer = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const res = await api.post('/api/v1/shares/transfer', {
        ...transferForm,
        amount: parseFloat(transferForm.amount),
      }, { headers: { 'Idempotency-Key': createIdempotencyKey('SHR-TRF') } })
      toast.success(res.data?.message || 'Share transfer submitted')
      setTransferOpen(false)
      setTransferForm({ fromMemberId: '', toMemberId: '', amount: '', reason: '' })
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Share transfer request failed'))
    } finally {
      setBusy(false)
    }
  }

  const submitAdjustment = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await api.post('/api/v1/shares/adjust', {
        memberId: adjustForm.memberId,
        amountDelta: parseFloat(adjustForm.amountDelta),
        reason: adjustForm.reason,
      }, { headers: { 'Idempotency-Key': createIdempotencyKey('SHR-ADJ') } })
      toast.success('Authorized share capital adjustment recorded')
      setAdjustOpen(false)
      setAdjustForm({ memberId: '', amountDelta: '', reason: '' })
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Share adjustment failed'))
    } finally {
      setBusy(false)
    }
  }

  const columns = [
    {
      key: 'member',
      label: 'Member',
      render: (r) => (
        <div>
          <p className="font-medium text-ink-800 dark:text-ink-50">
            {r.member ? `${r.member.firstName} ${r.member.lastName}` : 'N/A'}
          </p>
          <p className="text-xs font-mono-id text-[#5A524B] dark:text-ink-300">{r.member?.memberNumber || 'N/A'}</p>
        </div>
      ),
    },
    {
      key: 'accountNumber',
      label: 'Share Account',
      render: (r) => <span className="font-mono-id text-xs font-medium">{r.accountNumber}</span>,
    },
    {
      key: 'totalShares',
      label: 'Shares',
      align: 'right',
      render: (r) => <span className="tabular-nums font-medium">{Number(r.totalShares || 0).toLocaleString()}</span>,
    },
    {
      key: 'balance',
      label: 'Share Capital (Non-Withdrawable)',
      align: 'right',
      render: (r) => (
        <span className="font-semibold text-[#79563F] dark:text-[#D7BE9D] tabular-nums">
          {formatKES(r.balance)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => {
        const isBelowMinimum = parseFloat(r.balance) < parseFloat(r.minimumBalance || 0)
        return isBelowMinimum ? <Badge variant="warning">Below Minimum</Badge> : <Badge>{r.status}</Badge>
      },
    },
    {
      key: 'lastTransactionAt',
      label: 'Last Contribution',
      render: (r) => (r.lastTransactionAt ? formatDate(r.lastTransactionAt) : 'No contributions'),
    },
    {
      key: 'actions',
      label: '',
      sortable: false,
      render: (r) => (
        <button
          type="button"
          onClick={() => navigate(`/members/${r.memberId}/statement?category=shares`)}
          className="flex items-center gap-1 text-[#493326] dark:text-[#D7BE9D] text-xs font-semibold hover:underline"
        >
          <Eye size={14} /> Statement
        </button>
      ),
    },
  ]

  const txColumns = [
    { key: 'reference', label: 'Reference', render: (r) => <span className="font-mono-id text-xs font-bold">{r.reference}</span> },
    { key: 'memberName', label: 'Member', render: (r) => `${r.memberName} (${r.memberNumber})` },
    { key: 'transactionType', label: 'Type', render: (r) => <Badge>{r.transactionType}</Badge> },
    { key: 'sharesCount', label: 'Shares', align: 'right', render: (r) => <span className="tabular-nums">{r.sharesCount}</span> },
    { key: 'totalAmount', label: 'Amount', align: 'right', render: (r) => <span className="font-bold tabular-nums">{formatKES(r.totalAmount)}</span> },
    { key: 'createdAt', label: 'Date', render: (r) => formatDateTime(r.createdAt) },
  ]

  if (loading) {
    return (
      <div>
        <PageHeader title="Share Capital Management" subtitle="Loading..." />
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#493326]" />
        </div>
      </div>
    )
  }

  const totalShareCapital = accounts.reduce((sum, acc) => sum + parseFloat(acc.balance || 0), 0)
  const activeHolders = accounts.filter((acc) => acc.status === 'active').length
  const belowMinimum = accounts.filter((acc) => parseFloat(acc.balance) < parseFloat(acc.minimumBalance || 0)).length
  const averageContribution = activeHolders > 0 ? totalShareCapital / activeHolders : 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Share Capital Management"
        subtitle="Member non-withdrawable equity holdings, share purchases, transfers, and adjustments"
        actions={
          canManageEquity && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={Plus} onClick={() => setContribOpen(true)}>Contribute Shares</Button>
              <Button size="sm" variant="outline" icon={ArrowLeftRight} onClick={() => setTransferOpen(true)}>Transfer Shares</Button>
              {canAdjust && (
                <Button size="sm" variant="outline" icon={SlidersHorizontal} onClick={() => setAdjustOpen(true)}>Adjust Shares</Button>
              )}
            </div>
          )
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 tabular-nums">
        <Card>
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-[#5A524B] uppercase tracking-wide font-medium">Total Share Capital</p>
              <p className="text-2xl font-display font-bold text-ink-800 dark:text-ink-50 mt-2">{formatKES(totalShareCapital)}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-[#F1ECE4] flex items-center justify-center">
              <DollarSign className="text-[#79563F]" size={20} />
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-[#5A524B] uppercase tracking-wide font-medium">Shareholders</p>
              <p className="text-2xl font-display font-bold text-ink-800 dark:text-ink-50 mt-2">{activeHolders}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8] flex items-center justify-center">
              <Users className="text-[#493326]" size={20} />
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-ink-400 uppercase tracking-wide font-medium">Average Holding</p>
              <p className="text-2xl font-display font-bold text-ink-800 dark:text-ink-50 mt-2">{formatKES(averageContribution)}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-success-light flex items-center justify-center">
              <TrendingUp className="text-success" size={20} />
            </div>
          </div>
        </Card>

        <Card>
          <div>
            <p className="text-xs text-ink-400 uppercase tracking-wide font-medium">Below Minimum</p>
            <p className="text-2xl font-display font-bold text-warning mt-2">{belowMinimum}</p>
            <p className="text-xs text-ink-400 mt-1">Policy: Non-withdrawable equity</p>
          </div>
        </Card>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('accounts')}
          className={`px-4 py-2 rounded-xl text-xs font-bold ${tab === 'accounts' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8]'}`}
        >
          Shareholder Accounts ({accounts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('transactions')}
          className={`px-4 py-2 rounded-xl text-xs font-bold ${tab === 'transactions' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8]'}`}
        >
          Share Transactions ({transactions.length})
        </button>
      </div>

      {tab === 'accounts' ? (
        <Card>
          <DataTable columns={columns} data={accounts} title="share-capital-accounts" exportable />
        </Card>
      ) : (
        <Card>
          <DataTable columns={txColumns} data={transactions} title="share-capital-transactions" exportable />
        </Card>
      )}

      <Modal open={contribOpen} onClose={() => setContribOpen(false)} title="Record Share Capital Contribution">
        <form onSubmit={submitContribution} className="space-y-3 text-xs">
          <div>
            <label htmlFor="sh-cont-member" className="block font-bold text-[#746C64] mb-1">Member</label>
            <select
              id="sh-cont-member"
              required
              value={contribForm.memberId}
              onChange={(e) => setContribForm((f) => ({ ...f, memberId: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
            >
              <option value="">Select active member...</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.firstName} {m.lastName} ({m.memberNumber})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sh-cont-amt" className="block font-bold text-[#746C64] mb-1">Amount (KES)</label>
              <input
                id="sh-cont-amt"
                type="number"
                required
                min="100"
                step="0.01"
                value={contribForm.amount}
                onChange={(e) => setContribForm((f) => ({ ...f, amount: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl"
              />
            </div>
            <div>
              <label htmlFor="sh-cont-method" className="block font-bold text-[#746C64] mb-1">Funding Source</label>
              <select
                id="sh-cont-method"
                value={contribForm.paymentMethod}
                onChange={(e) => setContribForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
              >
                <option value="CASH">Cash Counter</option>
                <option value="MPESA">M-Pesa Paybill</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="SAVINGS_TRANSFER">Transfer from Withdrawable Savings</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="sh-cont-ref" className="block font-bold text-[#746C64] mb-1">External Reference (Optional)</label>
            <input
              id="sh-cont-ref"
              type="text"
              value={contribForm.externalReference}
              onChange={(e) => setContribForm((f) => ({ ...f, externalReference: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl font-mono-id"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setContribOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Post Share Purchase</Button>
          </div>
        </form>
      </Modal>

      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="Transfer Non-Withdrawable Shares">
        <form onSubmit={submitTransfer} className="space-y-3 text-xs">
          <p className="text-[#746C64]">Share capital is permanent equity and may only be transferred between active SACCO members with Maker-Checker sign-off.</p>
          <div>
            <label htmlFor="sh-trf-from" className="block font-bold text-[#746C64] mb-1">From Member</label>
            <select
              id="sh-trf-from"
              required
              value={transferForm.fromMemberId}
              onChange={(e) => setTransferForm((f) => ({ ...f, fromMemberId: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
            >
              <option value="">Select source shareholder...</option>
              {accounts.map((a) => (
                <option key={a.memberId} value={a.memberId}>{a.member?.firstName} {a.member?.lastName} ({formatKES(a.balance)})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sh-trf-to" className="block font-bold text-[#746C64] mb-1">To Member</label>
            <select
              id="sh-trf-to"
              required
              value={transferForm.toMemberId}
              onChange={(e) => setTransferForm((f) => ({ ...f, toMemberId: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
            >
              <option value="">Select receiving member...</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.firstName} {m.lastName} ({m.memberNumber})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sh-trf-amt" className="block font-bold text-[#746C64] mb-1">Amount (KES)</label>
            <input
              id="sh-trf-amt"
              type="number"
              required
              min="100"
              value={transferForm.amount}
              onChange={(e) => setTransferForm((f) => ({ ...f, amount: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl"
            />
          </div>
          <div>
            <label htmlFor="sh-trf-reason" className="block font-bold text-[#746C64] mb-1">Reason</label>
            <textarea
              id="sh-trf-reason"
              required
              minLength={5}
              rows={2}
              value={transferForm.reason}
              onChange={(e) => setTransferForm((f) => ({ ...f, reason: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Submit Transfer Request</Button>
          </div>
        </form>
      </Modal>

      <Modal open={adjustOpen} onClose={() => setAdjustOpen(false)} title="Authorized Share Capital Adjustment">
        <form onSubmit={submitAdjustment} className="space-y-3 text-xs">
          <div>
            <label htmlFor="sh-adj-mem" className="block font-bold text-[#746C64] mb-1">Member</label>
            <select
              id="sh-adj-mem"
              required
              value={adjustForm.memberId}
              onChange={(e) => setAdjustForm((f) => ({ ...f, memberId: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
            >
              <option value="">Select shareholder...</option>
              {accounts.map((a) => (
                <option key={a.memberId} value={a.memberId}>{a.member?.firstName} {a.member?.lastName} ({formatKES(a.balance)})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sh-adj-amt" className="block font-bold text-[#746C64] mb-1">Adjustment Amount (KES, + or -)</label>
            <input
              id="sh-adj-amt"
              type="number"
              required
              step="0.01"
              value={adjustForm.amountDelta}
              onChange={(e) => setAdjustForm((f) => ({ ...f, amountDelta: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl"
            />
          </div>
          <div>
            <label htmlFor="sh-adj-reason" className="block font-bold text-[#746C64] mb-1">Audit Justification</label>
            <textarea
              id="sh-adj-reason"
              required
              minLength={5}
              rows={2}
              value={adjustForm.reason}
              onChange={(e) => setAdjustForm((f) => ({ ...f, reason: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAdjustOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Record Adjustment</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default ShareCapital

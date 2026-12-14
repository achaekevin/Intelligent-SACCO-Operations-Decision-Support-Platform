import { useState, useEffect, useCallback } from 'react'
import { toast } from 'react-toastify'
import { PiggyBank, Coins, Plus } from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import DataTable from '../../components/tables/DataTable'
import StatCard from '../../components/cards/StatCard'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import Modal from '../../components/modals/Modal'
import { formatKES, formatDate } from '../../utils/format'
import { createIdempotencyKey, formatErrorMessage, parseApiError } from '../../utils/apiError'

const MemberSavings = () => {
  const [stats, setStats] = useState({ savingsBalance: 0, shareCapitalBalance: 0 })
  const [savingsTx, setSavingsTx] = useState([])
  const [shareData, setShareData] = useState({ account: null, transactions: [], policy: { parValue: 100, minimumShareCapital: 500 } })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [buyOpen, setBuyOpen] = useState(false)
  const [buyBusy, setBuyBusy] = useState(false)
  const [buyForm, setBuyForm] = useState({ amount: '1000', paymentMethod: 'SAVINGS_TRANSFER' })

  const loadSavings = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [statsRes, txRes, shRes] = await Promise.all([
        api.get('/api/v1/dashboard/member/stats'),
        api.get('/api/v1/dashboard/member/transactions?limit=20'),
        api.get('/api/v1/shares/my').catch(() => ({ data: { data: { account: null, transactions: [], policy: { parValue: 100, minimumShareCapital: 500 } } } })),
      ])
      if (statsRes.data?.data) setStats(statsRes.data.data)
      const tx = txRes.data?.data || []
      setSavingsTx(tx.filter((t) => ['deposit', 'withdrawal'].includes((t.type || '').toLowerCase())))
      if (shRes.data?.data) setShareData(shRes.data.data)
    } catch (err) {
      const parsed = parseApiError(err)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load savings and share summary'))
      setSavingsTx([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSavings()
  }, [loadSavings])

  const submitShareContribution = async (e) => {
    e.preventDefault()
    if (buyBusy) return
    setBuyBusy(true)
    try {
      await api.post('/api/v1/shares/contribute', {
        amount: parseFloat(buyForm.amount),
        paymentMethod: buyForm.paymentMethod,
        description: 'Member Portal Share Capital Contribution',
      }, { headers: { 'Idempotency-Key': createIdempotencyKey('MEM-SHR') } })
      toast.success('Share capital contribution completed')
      setBuyOpen(false)
      loadSavings()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Unable to complete share contribution'))
    } finally {
      setBuyBusy(false)
    }
  }

  const cols = [
    {
      key: 'reference',
      label: 'Ref',
      render: (r) => <span className="font-mono-id text-xs font-medium">{r.reference || r.id}</span>,
    },
    { key: 'type', label: 'Type' },
    { key: 'amount', label: 'Amount', align: 'right', render: (r) => formatKES(r.amount) },
    { key: 'channel', label: 'Channel', render: (r) => r.channel || 'cash' },
    { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
    { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
  ]

  const shareTxCols = [
    { key: 'reference', label: 'Ref', render: (r) => <span className="font-mono-id text-xs font-bold">{r.reference}</span> },
    { key: 'transactionType', label: 'Type', render: (r) => <Badge>{r.transactionType}</Badge> },
    { key: 'sharesCount', label: 'Shares', align: 'right', render: (r) => <span className="tabular-nums">{r.sharesCount}</span> },
    { key: 'totalAmount', label: 'Amount', align: 'right', render: (r) => <span className="font-semibold tabular-nums">{formatKES(r.totalAmount)}</span> },
    { key: 'createdAt', label: 'Date', render: (r) => formatDate(r.createdAt) },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Savings & Share Capital"
        subtitle="Withdrawable member deposits are tracked separately from permanent non-withdrawable share capital"
        actions={
          <Button size="sm" icon={Plus} onClick={() => setBuyOpen(true)}>
            Contribute Share Capital
          </Button>
        }
      />

      {loadError && <InlineErrorAlert error={loadError} onRetry={loadSavings} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 tabular-nums">
        <StatCard label="Withdrawable Savings" value={formatKES(stats.savingsBalance || 0)} icon={PiggyBank} accent="teal" />
        <StatCard label="Share Capital (Permanent Equity)" value={formatKES(shareData.account?.totalAmount ?? stats.shareCapitalBalance ?? 0)} icon={Coins} accent="gold" />
        <Card title="Share Units Held">
          <p className="text-2xl font-display font-bold text-[#493326] dark:text-[#D7BE9D]">
            {Number(shareData.account?.totalShares || 0).toLocaleString()} shares
          </p>
          <p className="text-xs text-[#746C64] mt-1">
            Par value {formatKES(shareData.policy?.parValue || 100)} / share · Non-withdrawable
          </p>
        </Card>
      </div>

      <Card title="Recent Withdrawable Savings Transactions">
        <DataTable columns={cols} data={savingsTx} loading={loading} title="my-savings" exportable={false} />
      </Card>

      <Card title="Share Capital Ledger (Purchases & Transfers)">
        <DataTable columns={shareTxCols} data={shareData.transactions || []} loading={loading} title="my-shares" exportable={false} />
      </Card>

      <Modal open={buyOpen} onClose={() => setBuyOpen(false)} title="Contribute to Share Capital">
        <form onSubmit={submitShareContribution} className="space-y-3 text-xs">
          <p className="text-[#746C64]">
            Share Capital builds your SACCO equity and qualifies for annual dividends. Shares are permanent and non-withdrawable.
          </p>
          <div>
            <label htmlFor="mem-sh-amt" className="block font-bold text-[#746C64] mb-1">Contribution Amount (KES)</label>
            <input
              id="mem-sh-amt"
              type="number"
              required
              min="100"
              step="100"
              value={buyForm.amount}
              onChange={(e) => setBuyForm((f) => ({ ...f, amount: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl"
            />
          </div>
          <div>
            <label htmlFor="mem-sh-method" className="block font-bold text-[#746C64] mb-1">Payment Channel</label>
            <select
              id="mem-sh-method"
              value={buyForm.paymentMethod}
              onChange={(e) => setBuyForm((f) => ({ ...f, paymentMethod: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
            >
              <option value="SAVINGS_TRANSFER">Transfer from Withdrawable Savings</option>
              <option value="MPESA">M-Pesa Paybill</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setBuyOpen(false)}>Cancel</Button>
            <Button type="submit" loading={buyBusy}>Confirm Share Contribution</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default MemberSavings

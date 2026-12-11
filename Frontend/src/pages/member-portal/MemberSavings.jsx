import { useState, useEffect, useCallback } from 'react'
import { toast } from 'react-toastify'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import DataTable from '../../components/tables/DataTable'
import StatCard from '../../components/cards/StatCard'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { PiggyBank, Coins } from 'lucide-react'
import Badge from '../../components/common/Badge'
import { formatKES, formatDate } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const MemberSavings = () => {
  const [stats, setStats] = useState({ savingsBalance: 0, shareCapitalBalance: 0 })
  const [savingsTx, setSavingsTx] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const loadSavings = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [statsRes, txRes] = await Promise.all([
        api.get('/api/v1/dashboard/member/stats'),
        api.get('/api/v1/dashboard/member/transactions?limit=20'),
      ])
      if (statsRes.data?.data) setStats(statsRes.data.data)
      const tx = txRes.data?.data || []
      setSavingsTx(tx.filter((t) => ['deposit', 'withdrawal'].includes((t.type || '').toLowerCase())))
    } catch (err) {
      const parsed = parseApiError(err)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load savings summary'))
      setSavingsTx([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSavings()
  }, [loadSavings])

  const cols = [
    { key: 'reference', label: 'Ref', render: (r) => r.reference || r.id },
    { key: 'type', label: 'Type' },
    { key: 'amount', label: 'Amount', render: (r) => formatKES(r.amount) },
    { key: 'channel', label: 'Channel', render: (r) => r.channel || 'cash' },
    { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
    { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
  ]

  return (
    <div className="space-y-4">
      <PageHeader title="Savings" subtitle="Your savings and share capital balances" />
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadSavings} />}
      <div className="grid grid-cols-2 gap-4 mb-6 max-w-md">
        <StatCard label="Savings Balance" value={formatKES(stats.savingsBalance || 0)} icon={PiggyBank} accent="teal" />
        <StatCard label="Share Capital" value={formatKES(stats.shareCapitalBalance || 0)} icon={Coins} accent="gold" />
      </div>
      <DataTable columns={cols} data={savingsTx} loading={loading} title="my-savings" exportable={false} />
    </div>
  )
}

export default MemberSavings

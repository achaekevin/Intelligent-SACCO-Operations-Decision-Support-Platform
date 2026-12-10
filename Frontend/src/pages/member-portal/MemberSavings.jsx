import { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import PageHeader from '../../components/common/PageHeader'
import DataTable from '../../components/tables/DataTable'
import StatCard from '../../components/cards/StatCard'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { PiggyBank, Coins } from 'lucide-react'
import Badge from '../../components/common/Badge'
import { formatKES, formatDate } from '../../utils/format'
import { parseApiError } from '../../utils/apiError'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const MemberSavings = () => {
  const [stats, setStats] = useState({ savingsBalance: 0, shareCapitalBalance: 0 })
  const [savingsTx, setSavingsTx] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const loadSavings = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const token = localStorage.getItem('accessToken')
      const headers = { Authorization: `Bearer ${token}` }
      const [statsRes, txRes] = await Promise.all([
        axios.get(`${API_URL}/dashboard/member/stats`, { headers }),
        axios.get(`${API_URL}/dashboard/member/transactions?limit=20`, { headers }),
      ])
      if (statsRes.data?.data) setStats(statsRes.data.data)
      const tx = txRes.data?.data || []
      setSavingsTx(tx.filter((t) => ['deposit', 'withdrawal'].includes((t.type || '').toLowerCase())))
    } catch (err) {
      setLoadError(parseApiError(err))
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

import { useState, useEffect, useCallback } from 'react'
import { toast } from 'react-toastify'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import DataTable from '../../components/tables/DataTable'
import Badge from '../../components/common/Badge'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatKES, formatDate } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const MemberTransactions = () => {
  const [myTx, setMyTx] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const loadTx = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await api.get('/api/v1/dashboard/member/transactions?limit=50')
      setMyTx(res.data?.data || [])
    } catch (err) {
      const parsed = parseApiError(err)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load transaction history'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadTx()
  }, [loadTx])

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

  return (
    <div className="space-y-4">
      <PageHeader title="Transaction History" subtitle="All your deposits, withdrawals, and repayments" />
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadTx} />}
      <DataTable columns={cols} data={myTx} loading={loading} title="my-transaction-history" />
    </div>
  )
}

export default MemberTransactions

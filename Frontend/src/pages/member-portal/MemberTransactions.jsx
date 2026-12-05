import { useState, useEffect } from 'react'
import axios from 'axios'
import PageHeader from '../../components/common/PageHeader'
import DataTable from '../../components/tables/DataTable'
import Badge from '../../components/common/Badge'
import { formatKES, formatDate } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const MemberTransactions = () => {
  const [myTx, setMyTx] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadTx = async () => {
      try {
        const token = localStorage.getItem('accessToken')
        const res = await axios.get(`${API_URL}/dashboard/member/transactions?limit=50`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        setMyTx(res.data?.data || [])
      } catch {
        setMyTx([])
      } finally {
        setLoading(false)
      }
    }
    loadTx()
  }, [])

  const cols = [
    { key: 'reference', label: 'Ref', render: (r) => r.reference || r.id },
    { key: 'type', label: 'Type' },
    { key: 'amount', label: 'Amount', render: (r) => formatKES(r.amount) },
    { key: 'channel', label: 'Channel', render: (r) => r.channel || 'cash' },
    { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
    { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
  ]

  return (
    <div>
      <PageHeader title="Transaction History" subtitle="All your deposits, withdrawals, and repayments" />
      <DataTable columns={cols} data={myTx} loading={loading} title="my-transaction-history" />
    </div>
  )
}

export default MemberTransactions

import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { Plus } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import DataTable from '../../components/tables/DataTable'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import { formatKES, formatDate } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const MemberLoans = () => {
  const navigate = useNavigate()
  const [myLoans, setMyLoans] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadLoans = async () => {
      try {
        const token = localStorage.getItem('accessToken')
        const res = await axios.get(`${API_URL}/dashboard/member/loans`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        setMyLoans(res.data?.data || [])
      } catch {
        setMyLoans([])
      } finally {
        setLoading(false)
      }
    }
    loadLoans()
  }, [])

  const cols = [
    { key: 'loanNumber', label: 'Loan ID', render: (r) => r.loanNumber || r.id },
    { key: 'type', label: 'Type' },
    { key: 'principal', label: 'Principal', render: (r) => formatKES(r.principal) },
    { key: 'balance', label: 'Balance', render: (r) => formatKES(r.balance) },
    { key: 'applicationDate', label: 'Applied', render: (r) => formatDate(r.applicationDate) },
    { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
  ]

  return (
    <div>
      <PageHeader
        title="My Loans"
        subtitle="Apply for loans and track repayment"
        actions={<Button icon={Plus} onClick={() => navigate('/loans/apply')}>Apply for a Loan</Button>}
      />
      <DataTable columns={cols} data={myLoans} loading={loading} title="my-loans" exportable={false} />
    </div>
  )
}

export default MemberLoans

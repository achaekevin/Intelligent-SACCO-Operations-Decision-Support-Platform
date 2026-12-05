import { useState, useEffect } from 'react'
import axios from 'axios'
import PageHeader from '../../components/common/PageHeader'
import DataTable from '../../components/tables/DataTable'
import Badge from '../../components/common/Badge'
import { formatDateTime } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const AuditLogs = () => {
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadLogs = async () => {
      try {
        const token = localStorage.getItem('accessToken')
        const res = await axios.get(`${API_URL}/audit-logs?limit=50`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        setLogs(res.data?.data || [])
      } catch {
        setLogs([])
      } finally {
        setLoading(false)
      }
    }
    loadLogs()
  }, [])

  const columns = [
    { key: 'id', label: 'Log ID' },
    { key: 'userEmail', label: 'User', render: (r) => r.userEmail || r.user || 'System' },
    { key: 'action', label: 'Action' },
    { key: 'createdAt', label: 'Date & Time', render: (r) => formatDateTime(r.createdAt || r.date) },
    { key: 'ipAddress', label: 'IP Address', render: (r) => r.ipAddress || r.ip || '—' },
    { key: 'status', label: 'Status', render: (r) => <Badge>{r.status || 'logged'}</Badge> },
  ]

  return (
    <div>
      <PageHeader title="Audit Logs" subtitle="System-wide activity, login history, and approval trail" />
      <DataTable columns={columns} data={logs} loading={loading} title="audit-logs" />
    </div>
  )
}

export default AuditLogs

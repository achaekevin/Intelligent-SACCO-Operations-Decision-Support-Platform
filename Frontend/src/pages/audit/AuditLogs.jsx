import { useState, useEffect } from 'react'
import axios from 'axios'
import { ShieldAlert, ScrollText, Lock } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import DataTable from '../../components/tables/DataTable'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import { formatDateTime } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const AuditLogs = () => {
  const [tab, setTab] = useState('audit')
  const [logs, setLogs] = useState([])
  const [security, setSecurity] = useState({ metrics: {}, loginHistory: [], securityAlerts: [] })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadAll = async () => {
      try {
        const [aRes, sRes] = await Promise.all([
          axios.get(`${API_URL}/audit-logs?limit=100`, authHeader()),
          axios.get(`${API_URL}/admin/security-summary`, authHeader()).catch(() => ({ data: { data: { metrics: {}, loginHistory: [], securityAlerts: [] } } })),
        ])
        setLogs(aRes.data?.data || [])
        if (sRes.data?.data) setSecurity(sRes.data.data)
      } catch {
        setLogs([])
      } finally {
        setLoading(false)
      }
    }
    loadAll()
  }, [])

  const columns = [
    { key: 'userEmail', label: 'Actor', render: (r) => r.userEmail || r.user || 'System' },
    { key: 'action', label: 'Action', render: (r) => <Badge>{r.action}</Badge> },
    { key: 'entity', label: 'Entity / Module', render: (r) => r.entity || r.entityName || '—' },
    { key: 'createdAt', label: 'Date & Time', render: (r) => formatDateTime(r.createdAt || r.date) },
    { key: 'ipAddress', label: 'IP Address', render: (r) => r.ipAddress || r.ip || '—' },
  ]

  const loginColumns = [
    { key: 'email', label: 'Account', render: (r) => r.email || `${r.first_name || ''} ${r.last_name || ''}`.trim() || 'Unknown' },
    { key: 'login_status', label: 'Outcome', render: (r) => <Badge>{r.login_status}</Badge> },
    { key: 'failure_reason', label: 'Reason', render: (r) => r.failure_reason || 'Authenticated' },
    { key: 'ip_address', label: 'IP', render: (r) => r.ip_address || '—' },
    { key: 'created_at', label: 'Timestamp', render: (r) => formatDateTime(r.created_at) },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="Audit Trail & Security Monitoring" subtitle="Immutable operational log, login telemetry, and access-control alerts" />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card title="Failed Logins (24h)">
          <p className="text-3xl font-black text-[#292521]">{security.metrics?.failedLogins24h || 0}</p>
        </Card>
        <Card title="403 Access Denied (24h)">
          <p className="text-3xl font-black text-[#B42318]">{security.metrics?.accessDenied24h || 0}</p>
        </Card>
        <Card title="Locked / Inactive Users">
          <p className="text-3xl font-black text-[#493326]">{security.metrics?.lockedUsers || 0}</p>
        </Card>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setTab('audit')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${tab === 'audit' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8]'}`}
        >
          <ScrollText size={14} /> System Audit Logs ({logs.length})
        </button>
        <button
          onClick={() => setTab('logins')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${tab === 'logins' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8]'}`}
        >
          <Lock size={14} /> Login History ({security.loginHistory?.length || 0})
        </button>
        <button
          onClick={() => setTab('alerts')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${tab === 'alerts' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8]'}`}
        >
          <ShieldAlert size={14} /> Security Alerts ({security.securityAlerts?.length || 0})
        </button>
      </div>

      {tab === 'audit' && <DataTable columns={columns} data={logs} loading={loading} title="audit-logs" />}
      {tab === 'logins' && <DataTable columns={loginColumns} data={security.loginHistory || []} loading={loading} title="login-history" />}
      {tab === 'alerts' && (
        <Card title="Recent Security & Access-Denied Events">
          {(security.securityAlerts || []).length === 0 ? (
            <p className="text-sm text-[#746C64] py-4">No security violations logged.</p>
          ) : (
            <div className="space-y-2">
              {security.securityAlerts.map((a) => (
                <div key={a.id} className="p-3 rounded-xl border bg-[#FEF6EB] text-xs flex justify-between items-center">
                  <div>
                    <span className="font-bold uppercase text-[#B42318]">{a.action}</span> · {a.email || 'Unknown actor'} ({a.entity_name})
                  </div>
                  <span className="text-[#746C64]">{formatDateTime(a.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  )
}

export default AuditLogs

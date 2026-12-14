import { useState, useEffect, useCallback } from 'react'
import { ShieldAlert, ScrollText, Lock, Bug, Search, Download } from 'lucide-react'
import { toast } from 'react-toastify'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import DataTable from '../../components/tables/DataTable'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatDateTime } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const AUDIT_CATEGORIES = [
  { key: '', label: 'All Events' },
  { key: 'financial', label: 'Financial Transactions' },
  { key: 'loan_decisions', label: 'Loan Decisions' },
  { key: 'member_changes', label: 'Member Changes' },
  { key: 'permission_changes', label: 'Permission Changes' },
  { key: 'staff_deactivations', label: 'Staff Deactivations' },
  { key: 'security', label: 'Security & Logins' },
]

const AuditLogs = ({ initialTab = 'audit' }) => {
  const [tab, setTab] = useState(initialTab)
  const [logs, setLogs] = useState([])
  const [auditSearch, setAuditSearch] = useState('')
  const [auditCategory, setAuditCategory] = useState('')
  const [auditStartDate, setAuditStartDate] = useState('')
  const [auditEndDate, setAuditEndDate] = useState('')
  const [selectedLog, setSelectedLog] = useState(null)
  const [security, setSecurity] = useState({ metrics: {}, loginHistory: [], securityAlerts: [] })
  const [diagnostics, setDiagnostics] = useState([])
  const [diagSearch, setDiagSearch] = useState('')
  const [diagLookupResult, setDiagLookupResult] = useState(null)
  const [diagStatusFilter, setDiagStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [diagLoading, setDiagLoading] = useState(false)
  const [exportingCsv, setExportingCsv] = useState(false)
  const [loadError, setLoadError] = useState(null)

  const loadAll = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const aParams = new window.URLSearchParams({ limit: '100' })
      if (auditSearch.trim()) aParams.set('search', auditSearch.trim())
      if (auditCategory) aParams.set('category', auditCategory)
      if (auditStartDate) aParams.set('startDate', auditStartDate)
      if (auditEndDate) aParams.set('endDate', auditEndDate)

      const [aRes, sRes, dRes] = await Promise.all([
        api.get(`/api/v1/audit-logs?${aParams.toString()}`),
        api.get('/api/v1/admin/security-summary').catch(() => ({ data: { data: { metrics: {}, loginHistory: [], securityAlerts: [] } } })),
        api.get('/api/v1/admin/error-diagnostics?limit=50').catch(() => ({ data: { data: [] } })),
      ])
      setLogs(aRes.data?.data || [])
      if (sRes.data?.data) setSecurity(sRes.data.data)
      setDiagnostics(dRes.data?.data || [])
    } catch (err) {
      setLoadError(parseApiError(err))
      setLogs([])
    } finally {
      setLoading(false)
    }
  }, [auditSearch, auditCategory, auditStartDate, auditEndDate])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const exportAuditCsv = async () => {
    setExportingCsv(true)
    try {
      const aParams = new window.URLSearchParams()
      if (auditSearch.trim()) aParams.set('search', auditSearch.trim())
      if (auditCategory) aParams.set('category', auditCategory)
      if (auditStartDate) aParams.set('startDate', auditStartDate)
      if (auditEndDate) aParams.set('endDate', auditEndDate)
      const res = await api.get(`/api/v1/audit-logs/export?${aParams.toString()}`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Unable to export audit logs CSV'))
    } finally {
      setExportingCsv(false)
    }
  }

  const searchDiagnostics = async (e) => {
    if (e) e.preventDefault()
    setDiagLoading(true)
    setDiagLookupResult(null)
    try {
      const q = diagSearch.trim()
      if (q && /^ERR-[A-Z0-9-]+$/i.test(q)) {
        const res = await api.get(`/api/v1/admin/error-diagnostics/${encodeURIComponent(q)}`)
        setDiagLookupResult(res.data?.data || null)
        return
      }
      const params = new window.URLSearchParams({ limit: '50' })
      if (q) params.set('search', q)
      if (diagStatusFilter) params.set('statusCode', diagStatusFilter)
      const res = await api.get(`/api/v1/admin/error-diagnostics?${params.toString()}`)
      setDiagnostics(res.data?.data || [])
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Unable to look up error diagnostics'))
    } finally {
      setDiagLoading(false)
    }
  }

  const columns = [
    { key: 'userEmail', label: 'Actor', render: (r) => r.userEmail || r.user || 'System' },
    { key: 'action', label: 'Action', render: (r) => <Badge>{r.action}</Badge> },
    { key: 'entity', label: 'Entity / Module', render: (r) => r.entity || r.entityName || r.module || '—' },
    { key: 'createdAt', label: 'Date & Time', render: (r) => formatDateTime(r.createdAt || r.date) },
    { key: 'ipAddress', label: 'IP Address', render: (r) => r.ipAddress || r.ip || '—' },
    {
      key: 'inspect',
      label: 'Details',
      render: (r) => (
        <button
          type="button"
          onClick={() => setSelectedLog((prev) => (prev?.id === r.id ? null : r))}
          className="text-xs font-bold text-[#493326] hover:underline"
        >
          {selectedLog?.id === r.id ? 'Hide' : 'Inspect'}
        </button>
      ),
    },
  ]

  const loginColumns = [
    { key: 'email', label: 'Account', render: (r) => r.email || `${r.first_name || ''} ${r.last_name || ''}`.trim() || 'Unknown' },
    { key: 'login_status', label: 'Outcome', render: (r) => <Badge>{r.login_status}</Badge> },
    { key: 'failure_reason', label: 'Reason', render: (r) => r.failure_reason || 'Authenticated' },
    { key: 'ip_address', label: 'IP', render: (r) => r.ip_address || '—' },
    { key: 'created_at', label: 'Timestamp', render: (r) => formatDateTime(r.created_at) },
  ]

  const diagColumns = [
    {
      key: 'referenceId',
      label: 'Reference ID',
      render: (r) => <code className="font-mono text-xs font-semibold text-[#493326]">{r.referenceId}</code>,
    },
    {
      key: 'statusCode',
      label: 'Status',
      render: (r) => (
        <span className={`px-2 py-0.5 rounded text-xs font-bold ${r.statusCode >= 500 ? 'bg-danger-light text-danger' : 'bg-warning-light text-warning'}`}>
          {r.statusCode} · {r.errorCode}
        </span>
      ),
    },
    { key: 'moduleName', label: 'Module', render: (r) => r.moduleName || 'system' },
    { key: 'message', label: 'Safe Summary', render: (r) => <span className="text-xs">{r.message}</span> },
    { key: 'requestPath', label: 'Endpoint', render: (r) => <span className="font-mono text-xs">{r.httpMethod} {r.requestPath}</span> },
    { key: 'userRole', label: 'Role', render: (r) => r.userRole || 'anonymous' },
    { key: 'timestamp', label: 'Timestamp', render: (r) => formatDateTime(r.timestamp) },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="Audit Trail & Security Monitoring" subtitle="Immutable operational log, login telemetry, access alerts, and error reference diagnostics" />

      {loadError && <InlineErrorAlert error={loadError} onRetry={loadAll} />}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card title="Failed Logins (24h)">
          <p className="text-3xl font-black text-[#292521] dark:text-ivory">{security.metrics?.failedLogins24h || 0}</p>
        </Card>
        <Card title="403 Access Denied (24h)">
          <p className="text-3xl font-black text-[#B42318]">{security.metrics?.accessDenied24h || 0}</p>
        </Card>
        <Card title="Locked / Inactive Users">
          <p className="text-3xl font-black text-[#493326] dark:text-[#D7BE9D]">{security.metrics?.lockedUsers || 0}</p>
        </Card>
        <Card title="Active Sessions">
          <p className="text-3xl font-black text-[#287A52]">{security.metrics?.activeSessions || 0}</p>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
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
        <button
          onClick={() => setTab('diagnostics')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${tab === 'diagnostics' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8]'}`}
        >
          <Bug size={14} /> Error Reference Lookup ({diagnostics.length})
        </button>
      </div>

      {tab === 'audit' && (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap gap-2 mb-3">
              {AUDIT_CATEGORIES.map((c) => (
                <button
                  key={c.key || 'all'}
                  type="button"
                  onClick={() => setAuditCategory(c.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                    auditCategory === c.key ? 'bg-[#493326] text-white' : 'bg-[#FAF7F1] border border-[#E8E1D8] text-[#292521]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-3 items-end text-xs">
              <div className="flex-1 min-w-[200px]">
                <label htmlFor="audit-search-input" className="block font-semibold text-[#746C64] mb-1">Search actor, action or entity</label>
                <input
                  id="audit-search-input"
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Email, LOAN_APPROVED, user ID..."
                  className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
                />
              </div>
              <div>
                <label htmlFor="audit-start-date" className="block font-semibold text-[#746C64] mb-1">From</label>
                <input
                  id="audit-start-date"
                  type="date"
                  value={auditStartDate}
                  onChange={(e) => setAuditStartDate(e.target.value)}
                  className="px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
                />
              </div>
              <div>
                <label htmlFor="audit-end-date" className="block font-semibold text-[#746C64] mb-1">To</label>
                <input
                  id="audit-end-date"
                  type="date"
                  value={auditEndDate}
                  onChange={(e) => setAuditEndDate(e.target.value)}
                  className="px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
                />
              </div>
              <Button size="sm" variant="outline" icon={Download} loading={exportingCsv} onClick={exportAuditCsv}>
                Export CSV
              </Button>
            </div>
          </Card>

          {selectedLog && (
            <Card title={`Audit Record Details (${selectedLog.action})`}>
              <div className="text-xs space-y-2">
                <p><strong>Actor:</strong> {selectedLog.userEmail || 'System'} ({selectedLog.userRole || 'system'}) · <strong>Entity ID:</strong> {selectedLog.entityId || '—'}</p>
                {selectedLog.oldValues && (
                  <pre className="p-2.5 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] overflow-x-auto">
                    Previous: {typeof selectedLog.oldValues === 'string' ? selectedLog.oldValues : JSON.stringify(selectedLog.oldValues, null, 2)}
                  </pre>
                )}
                {selectedLog.metadata && (
                  <pre className="p-2.5 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] overflow-x-auto">
                    Payload: {typeof selectedLog.metadata === 'string' ? selectedLog.metadata : JSON.stringify(selectedLog.metadata, null, 2)}
                  </pre>
                )}
              </div>
            </Card>
          )}

          <DataTable columns={columns} data={logs} loading={loading} title="audit-logs" />
        </div>
      )}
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
      {tab === 'diagnostics' && (
        <div className="space-y-4">
          <Card title="Inspect Error by Reference ID or Filter">
            <form onSubmit={searchDiagnostics} className="flex flex-wrap gap-3 items-center text-sm">
              <input
                value={diagSearch}
                onChange={(e) => setDiagSearch(e.target.value)}
                placeholder="Enter Reference ID (e.g. ERR-20261210-A4F9C2) or path..."
                className="flex-1 min-w-[240px] px-3 py-2 border border-[#E8E1D8] rounded-xl text-sm"
              />
              <select
                value={diagStatusFilter}
                onChange={(e) => setDiagStatusFilter(e.target.value)}
                className="px-3 py-2 border border-[#E8E1D8] rounded-xl text-sm"
              >
                <option value="">All Status Codes</option>
                <option value="500">500 Server Error</option>
                <option value="503">503 Unavailable</option>
                <option value="502">502 Bad Gateway</option>
                <option value="403">403 Forbidden</option>
                <option value="408">408 Timeout</option>
                <option value="422">422 Validation</option>
                <option value="429">429 Rate Limit</option>
              </select>
              <Button type="submit" icon={Search} loading={diagLoading}>Lookup Diagnostics</Button>
            </form>

            {diagLookupResult && (
              <div className="mt-4 p-4 rounded-xl bg-[#FAF7F1] border border-[#D7BE9D] text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#493326]">{diagLookupResult.referenceId}</span>
                  <Badge>{diagLookupResult.statusCode} · {diagLookupResult.errorCode}</Badge>
                </div>
                <p className="font-semibold text-[#292521]">{diagLookupResult.message}</p>
                <p className="text-[#746C64]">
                  Endpoint: <span className="font-mono">{diagLookupResult.httpMethod} {diagLookupResult.requestPath}</span> · Module: {diagLookupResult.moduleName} · Role: {diagLookupResult.userRole || 'anonymous'}
                </p>
                <p className="text-[#746C64]">
                  Request ID: <span className="font-mono">{diagLookupResult.requestId || '—'}</span> · Recorded: {formatDateTime(diagLookupResult.timestamp)}
                </p>
              </div>
            )}
          </Card>

          <DataTable columns={diagColumns} data={diagnostics} loading={diagLoading || loading} title="error-diagnostics" />
        </div>
      )}
    </div>
  )
}

export default AuditLogs

import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-hot-toast'
import {
  ShieldAlert, FileText, AlertOctagon, Scale,
  RefreshCw, Landmark, BookOpen, FileSpreadsheet,
} from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import StatCard from '../../components/cards/StatCard'
import { SkeletonCard } from '../../components/loaders/Skeleton'
import DataTable from '../../components/tables/DataTable'
import Button from '../../components/common/Button'
import Card from '../../components/common/Card'
import { useAuth } from '../../hooks/useAuth'
import { formatKES, formatDate, formatNumber } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const AuditorDashboard = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [auditStats, setAuditStats] = useState({
    trialBalanceStatus: 'BALANCED',
    totalJournalsMTD: 0,
    reversalsCount: 0,
    highRiskAuditEvents: 0,
  })
  const [auditLogs, setAuditLogs] = useState([])
  const [reversals, setReversals] = useState([])

  useEffect(() => {
    fetchAuditorData()
  }, [])

  const fetchAuditorData = async (showToast = false) => {
    if (showToast) setRefreshing(true)
    else setLoading(true)

    try {
      const token = localStorage.getItem('accessToken')
      const headers = { Authorization: `Bearer ${token}` }

      const res = await axios.get(`${API_URL}/dashboard/auditor/stats`, { headers })
      const payload = res.data?.data || {}

      if (payload.auditStats) {
        setAuditStats(payload.auditStats)
      }
      setAuditLogs(payload.auditLogs || [])
      setReversals(payload.reversals || [])

      if (showToast) toast.success('Audit Desk refreshed')
    } catch (error) {
      window.console.error('Failed to fetch auditor data:', error)
      toast.error('Failed to load audit metrics')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  const auditColumns = [
    { key: 'action', label: 'Action Event' },
    { key: 'entityName', label: 'Module / Entity' },
    { key: 'userEmail', label: 'Executed By' },
    { key: 'ipAddress', label: 'IP Address' },
    { key: 'createdAt', label: 'Timestamp', render: (r) => formatDate(r.createdAt) }
  ]

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <PageHeader
        title={`Financial Audit & Compliance Center | ${user?.firstName || 'Auditor'}`}
        subtitle="Independent verification of ledger balance integrity, journal entries, security logs, and reversals."
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={RefreshCw}
              loading={refreshing}
              onClick={() => fetchAuditorData(true)}
            >
              Refresh Audit Desk
            </Button>
            <Button
              size="sm"
              icon={FileSpreadsheet}
              onClick={() => navigate('/accounting/trial-balance')}
            >
              Inspect Trial Balance
            </Button>
          </div>
        }
      />

      {/* Audit KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
        ) : (
          <>
            <StatCard
              label="General Ledger Status"
              value={auditStats.trialBalanceStatus}
              icon={Scale}
              accent="teal"
              onClick={() => navigate('/accounting/trial-balance')}
              subtitle="Debit == Credit balanced"
            />
            <StatCard
              label="Journal Entries (MTD)"
              value={formatNumber(auditStats.totalJournalsMTD)}
              icon={BookOpen}
              accent="info"
              onClick={() => navigate('/accounting/journals')}
              subtitle="Posted GL journals"
            />
            <StatCard
              label="Transaction Reversals"
              value={formatNumber(auditStats.reversalsCount)}
              icon={AlertOctagon}
              accent="gold"
              onClick={() => navigate('/transactions')}
              subtitle="Reversal entries flagged"
            />
            <StatCard
              label="High-Risk Audit Triggers"
              value={formatNumber(auditStats.highRiskAuditEvents)}
              icon={ShieldAlert}
              accent="danger"
              onClick={() => navigate('/audit')}
              subtitle="System security events"
            />
          </>
        )}
      </div>

      {/* Auditor Navigation Toolbar */}
      <Card className="p-4 bg-[#493326] text-white rounded-xl border border-[#3A271C]">
        <h3 className="text-sm font-semibold text-[#D7BE9D] mb-3 uppercase tracking-wider">
          Compliance & Audit Tools
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <button
            onClick={() => navigate('/accounting/trial-balance')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <Scale className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">Trial Balance</span>
          </button>
          <button
            onClick={() => navigate('/accounting/ledgers')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <BookOpen className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">General Ledger</span>
          </button>
          <button
            onClick={() => navigate('/accounting/balance-sheet')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <Landmark className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">Balance Sheet</span>
          </button>
          <button
            onClick={() => navigate('/accounting/profit-and-loss')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <FileText className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">Profit & Loss</span>
          </button>
          <button
            onClick={() => navigate('/audit')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <ShieldAlert className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">Audit Logs</span>
          </button>
          <button
            onClick={() => navigate('/reports')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <FileSpreadsheet className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">Regulatory Brief</span>
          </button>
        </div>
      </Card>

      {/* Main Grid: Audit Trail Stream & Reversals List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Card className="p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-[#292521] dark:text-ivory">
                  Security & Administrative Audit Logs
                </h2>
                <p className="text-xs text-[#746C64]">Real-time system events, role updates, and configuration changes</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/audit')}>
                Full Audit Trail
              </Button>
            </div>
            <DataTable
              columns={auditColumns}
              data={auditLogs}
              loading={loading}
              emptyMessage="No audit logs available."
            />
          </Card>
        </div>

        <div>
          <Card className="p-4 sm:p-6">
            <h3 className="text-md font-bold text-[#292521] dark:text-ivory mb-2 flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-warning" />
              Recent Reversals & Exceptions
            </h3>
            <p className="text-xs text-[#746C64] mb-4">Transaction reversals subject to compliance audit</p>
            <div className="space-y-3">
              {reversals.length === 0 ? (
                <p className="text-xs text-[#746C64] py-4 text-center">No reversed transactions recorded.</p>
              ) : (
                reversals.map((item) => (
                  <div key={item.id} className="p-3 rounded-lg bg-warning-light dark:bg-bronze-950/30 border border-[#D7BE9D] dark:border-bronze-800/40">
                    <div className="flex justify-between items-start mb-1">
                      <span className="text-xs font-bold text-[#493326] dark:text-[#D7BE9D]">{item.reference}</span>
                      <span className="text-xs font-semibold text-warning">{formatKES(item.amount)}</span>
                    </div>
                    {item.reversedBy && (
                      <p className="text-xs text-[#746C64] dark:text-ink-400">Reversed by: {item.reversedBy}</p>
                    )}
                    {item.reason && (
                      <p className="text-xs italic text-[#746C64] mt-1">Reason: &ldquo;{item.reason}&rdquo;</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

export default AuditorDashboard

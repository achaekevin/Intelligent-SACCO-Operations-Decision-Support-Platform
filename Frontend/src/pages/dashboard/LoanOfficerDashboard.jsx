import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import {
  AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts'
import {
  HandCoins, FileText, Clock, AlertTriangle,
  TrendingUp, Search,
  UserCheck, DollarSign, RefreshCw
} from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import StatCard from '../../components/cards/StatCard'
import ChartCard from '../../components/charts/ChartCard'
import { SkeletonCard } from '../../components/loaders/Skeleton'
import Badge from '../../components/common/Badge'
import DataTable from '../../components/tables/DataTable'
import Button from '../../components/common/Button'
import Card from '../../components/common/Card'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { useAuth } from '../../hooks/useAuth'
import { formatKES, formatNumber } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const LoanOfficerDashboard = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [stats, setStats] = useState({
    activePortfolio: 0,
    pendingApplications: 0,
    outstandingLoans: 0,
    portfolioAtRisk: 0,
    overdueLoansCount: 0,
    monthlyDisbursed: 0,
  })
  const [pendingLoans, setPendingLoans] = useState([])
  const [overdueLoans, setOverdueLoans] = useState([])
  const [portfolioTrend, setPortfolioTrend] = useState([])

  useEffect(() => {
    fetchLoanOfficerData()
  }, [])

  const fetchLoanOfficerData = async (showToast = false) => {
    if (showToast) setRefreshing(true)
    else setLoading(true)
    setLoadError(null)

    try {
      const token = localStorage.getItem('accessToken')
      const headers = { Authorization: `Bearer ${token}` }

      const res = await axios.get(`${API_URL}/dashboard/loan-officer/stats`, { headers })
      const payload = res.data?.data || {}

      if (payload.stats) {
        setStats(payload.stats)
      }
      setPendingLoans(payload.pendingLoans || [])
      setOverdueLoans(payload.overdueLoans || [])
      setPortfolioTrend(payload.portfolioTrend || [])

      if (showToast) toast.success('Loan Officer Dashboard refreshed')
    } catch (error) {
      const parsed = parseApiError(error)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load loan metrics'), { toastId: 'loan-dash-err' })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  const pendingColumns = [
    {
      key: 'applicationNumber',
      label: 'App No',
      render: (r) => <span className="font-mono-id font-semibold text-xs">{r.applicationNumber}</span>,
    },
    { key: 'memberName', label: 'Member Name' },
    { key: 'productName', label: 'Product' },
    { key: 'amount', label: 'Requested Amount', align: 'right', render: (r) => formatKES(r.amount) },
    { key: 'durationMonths', label: 'Term', render: (r) => `${r.durationMonths} Mos` },
    {
      key: 'guarantorsStatus',
      label: 'Guarantors',
      render: (r) => (
        <Badge variant={r.guarantorsStatus === 'VERIFIED' ? 'success' : 'warning'}>
          {r.guarantorsStatus}
        </Badge>
      ),
    },
    {
      key: 'actions',
      label: 'Review Action',
      sortable: false,
      render: (r) => (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate(`/loans/${r.id}`)}
          >
            Assess
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <PageHeader
        title={`Credit & Lending Portal · ${user?.firstName || 'Loan Officer'}`}
        subtitle="Manage loan applications, credit risk evaluations, guarantors, and portfolio performance."
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={RefreshCw}
              loading={refreshing}
              onClick={() => fetchLoanOfficerData(true)}
            >
              Refresh
            </Button>
            <Button
              size="sm"
              icon={HandCoins}
              onClick={() => navigate('/loans/apply')}
            >
              New Loan Application
            </Button>
          </div>
        }
      />

      {/* Primary Credit Key Metrics */}
      {loadError && <InlineErrorAlert error={loadError} onRetry={() => fetchLoanOfficerData(false)} />}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
        ) : (
          <>
            <StatCard
              label="Active Loan Portfolio"
              value={formatKES(stats.activePortfolio)}
              icon={HandCoins}
              accent="info"
              onClick={() => navigate('/loans')}
              subtitle="Total outstanding principal"
            />
            <StatCard
              label="Pending Applications"
              value={formatNumber(stats.pendingApplications)}
              icon={Clock}
              accent="gold"
              onClick={() => navigate('/loans?status=pending')}
              subtitle="Awaiting credit assessment"
            />
            <StatCard
              label="Portfolio at Risk (PAR > 30)"
              value={`${stats.portfolioAtRisk}%`}
              icon={AlertTriangle}
              accent="danger"
              onClick={() => navigate('/loans?status=arrears')}
              subtitle={`${stats.overdueLoansCount} overdue loans`}
            />
            <StatCard
              label="Monthly Disbursed (MTD)"
              value={formatKES(stats.monthlyDisbursed)}
              icon={TrendingUp}
              accent="teal"
              onClick={() => navigate('/loans')}
              subtitle="Approved & paid out"
            />
          </>
        )}
      </div>

      {/* Loan Officer Quick Command Toolbar */}
      <Card className="p-4 bg-[#493326] text-white rounded-xl border border-[#3A271C]">
        <h3 className="text-sm font-semibold text-[#D7BE9D] mb-3 uppercase tracking-wider">
          Credit Quick Action Desk
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <button
            onClick={() => navigate('/loans/apply')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <HandCoins className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">New Application</span>
          </button>
          <button
            onClick={() => navigate('/loans?status=pending')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <Clock className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">Credit Reviews</span>
          </button>
          <button
            onClick={() => navigate('/loans/guarantors')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <UserCheck className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">Guarantors</span>
          </button>
          <button
            onClick={() => navigate('/loans?status=disbursed')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <DollarSign className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">Active Loans</span>
          </button>
          <button
            onClick={() => navigate('/enterprise/eligibility')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <Search className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">Check Eligibility</span>
          </button>
          <button
            onClick={() => navigate('/reports')}
            className="flex flex-col items-center justify-center p-3 rounded-lg bg-[#5E4232] hover:bg-[#79563F] text-[#FAF7F1] transition border border-[#D7BE9D]/30"
          >
            <FileText className="w-5 h-5 text-[#D7BE9D] mb-1" />
            <span className="text-xs font-medium">Portfolio Reports</span>
          </button>
        </div>
      </Card>

      {/* Main Content Grid: Pending Applications & Portfolio Growth */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Pending Loan Applications Table */}
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-lg font-bold text-[#292521] dark:text-ivory">
                  Loan Applications Awaiting Review
                </h2>
                <p className="text-xs text-[#5A524B] dark:text-ink-300">Requires credit assessment and guarantor verification</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/loans?status=pending')}>
                View All
              </Button>
            </div>
            <DataTable
              columns={pendingColumns}
              data={pendingLoans}
              loading={loading}
              title="pending-loans"
            />
          </Card>
        </div>

        {/* Portfolio Risk & Overdue Alerts Sidebar */}
        <div className="space-y-6">
          <Card>
            <h3 className="text-md font-bold text-[#292521] dark:text-ivory mb-2 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-warning" />
              Overdue &amp; Arrears Watchlist
            </h3>
            <p className="text-xs text-[#5A524B] dark:text-ink-300 mb-4">Loans requiring immediate collection follow-up</p>
            <div className="space-y-3">
              {overdueLoans.length === 0 ? (
                <p className="text-xs text-[#5A524B] dark:text-ink-300 py-4 text-center">No overdue loans in the system.</p>
              ) : (
                overdueLoans.map((item) => (
                  <div key={item.id} className="p-3 rounded-lg bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 flex justify-between items-center gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-[#292521] dark:text-ivory truncate">{item.memberName}</p>
                        <span className="px-2 py-0.5 rounded text-xs font-semibold bg-danger-light text-danger dark:bg-[#5E1A14] dark:text-[#FECACA] shrink-0 tabular-nums">
                          {item.daysOverdue}d overdue
                        </span>
                      </div>
                      <p className="text-xs text-[#5A524B] dark:text-ink-300 font-mono-id mt-0.5">{item.loanNumber}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-danger tabular-nums">{formatKES(item.amountOverdue)}</p>
                      <button
                        onClick={() => navigate(`/loans/${item.id}`)}
                        className="text-xs font-semibold text-[#493326] dark:text-[#D7BE9D] hover:underline"
                      >
                        Follow Up
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <ChartCard
            title="Loan Disbursements vs Repayments (Millions KES)"
            subtitle="6-month trend"
          >
            {!portfolioTrend.some((t) => Number(t.Disbursed || 0) > 0 || Number(t.Repaid || 0) > 0) ? (
              <div className="h-[220px] flex items-center justify-center text-xs text-[#5A524B] dark:text-ink-300 text-center px-4">
                No loan disbursements or repayments recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={portfolioTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E1D8" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#5A524B' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#5A524B' }} />
                  <Tooltip formatter={(value) => `${value}M KES`} contentStyle={{ borderColor: '#E8E1D8', backgroundColor: '#FFFFFF', color: '#292521' }} />
                  <Area type="monotone" dataKey="Disbursed" stroke="#493326" fill="#D7BE9D" fillOpacity={0.35} />
                  <Area type="monotone" dataKey="Repaid" stroke="#287A52" fill="#EAF5EF" fillOpacity={0.5} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>
      </div>
    </div>
  )
}

export default LoanOfficerDashboard

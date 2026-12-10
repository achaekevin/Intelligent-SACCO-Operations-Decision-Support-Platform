import { useState, useEffect } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import LoanOfficerDashboard from './LoanOfficerDashboard'
import AccountantDashboard from './AccountantDashboard'
import BranchManagerDashboard from './BranchManagerDashboard'
import ConfigurableDashboardGrid from '../../components/dashboard/ConfigurableDashboardGrid'
import axios from 'axios'
import { toast } from 'react-toastify'
import {
  AreaChart, Area, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import { Users, PiggyBank, HandCoins, Clock, Landmark, TrendingUp, AlertTriangle, Wallet } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import StatCard from '../../components/cards/StatCard'
import ChartCard from '../../components/charts/ChartCard'
import { SkeletonCard } from '../../components/loaders/Skeleton'
import DataTable from '../../components/tables/DataTable'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { useAuth } from '../../hooks/useAuth'
import { isAdminRole } from '../../constants/roles'
import { formatKES, formatNumber, formatDate } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const Dashboard = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [stats, setStats] = useState(null)
  const [transactions, setTransactions] = useState([])
  const [savingsGrowth, setSavingsGrowth] = useState([])
  const [memberGrowth, setMemberGrowth] = useState([])

  const normalizedRole = user?.role?.toLowerCase() || ''
  const isAdmin = isAdminRole(normalizedRole)

  useEffect(() => {
    if (isAdmin) {
      fetchDashboardData()
    }
  }, [isAdmin])

  // Route to specialized Role Dashboards
  if (normalizedRole === 'loan_officer' || normalizedRole === 'credit_officer') {
    return <LoanOfficerDashboard />
  }
  if (normalizedRole === 'accountant' || normalizedRole === 'finance_manager') {
    return <AccountantDashboard />
  }
  if (normalizedRole === 'manager' || normalizedRole === 'branch_manager') {
    return <BranchManagerDashboard />
  }
  if (normalizedRole === 'member') {
    return <Navigate to="/portal" replace />
  }
  if (!isAdmin) {
    return <Navigate to="/unauthorized" replace />
  }

  const fetchDashboardData = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const token = localStorage.getItem('accessToken')
      const headers = { Authorization: `Bearer ${token}` }

      const [statsRes, txRes, savingsRes, membersRes] = await Promise.all([
        axios.get(`${API_URL}/dashboard/admin/stats`, { headers }),
        axios.get(`${API_URL}/dashboard/admin/transactions?limit=6`, { headers }).catch(() => ({ data: { data: [] } })),
        axios.get(`${API_URL}/dashboard/charts/savings-growth?months=6`, { headers }).catch(() => ({ data: { data: [] } })),
        axios.get(`${API_URL}/dashboard/charts/member-growth?months=6`, { headers }).catch(() => ({ data: { data: [] } })),
      ])

      setStats(statsRes.data?.data || null)
      setTransactions(txRes.data?.data || [])
      setSavingsGrowth(savingsRes.data?.data || [])
      setMemberGrowth(membersRes.data?.data || [])
    } catch (error) {
      const parsed = parseApiError(error)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load live dashboard metrics'), { toastId: 'admin-dash-err' })
      setStats(null)
    } finally {
      setLoading(false)
    }
  }

  const txColumns = [
    { key: 'reference', label: 'Ref' },
    { 
      key: 'member', 
      label: 'Member',
      render: (r) => r.member ? r.member.name : 'N/A'
    },
    { key: 'type', label: 'Type' },
    { key: 'amount', label: 'Amount', render: (r) => formatKES(r.amount) },
    { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
    { 
      key: 'status', 
      label: 'Status', 
      render: (r) => (
        <span className={`px-2 py-1 rounded text-xs font-semibold ${
          r.status === 'completed' ? 'bg-success-light text-success' :
          r.status === 'pending' ? 'bg-warning-light text-warning' :
          'bg-danger-light text-danger'
        }`}>
          {r.status}
        </span>
      )
    },
  ]

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <ConfigurableDashboardGrid userRole={user?.role || 'SYSTEM_ADMIN'} />
      <PageHeader
        title={`Welcome back, ${user?.firstName || 'there'}`}
        subtitle="Monitor system-wide member balances, lending activity, and daily postings."
      />

      {loadError && <InlineErrorAlert error={loadError} onRetry={fetchDashboardData} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {loading ? (
          Array.from({ length: 12 }).map((_, i) => <SkeletonCard key={i} />)
        ) : stats ? (
          <>
            <StatCard 
              label="Total Members" 
              value={formatNumber(stats.totalMembers)} 
              icon={Users} 
              accent="teal" 
              onClick={() => navigate('/members')}
              subtitle={`${stats.activeMembers || 0} active`}
            />
            <StatCard 
              label="Total Savings" 
              value={formatKES(stats.totalSavings)} 
              icon={PiggyBank} 
              accent="gold" 
              onClick={() => navigate('/savings')}
            />
            <StatCard 
              label="Active Loans" 
              value={formatNumber(stats.activeLoans)} 
              icon={HandCoins} 
              accent="info" 
              onClick={() => navigate('/loans')}
            />
            <StatCard 
              label="Pending Loans" 
              value={formatNumber(stats.pendingLoans)} 
              icon={Clock} 
              accent="gold" 
              onClick={() => navigate('/loans?status=pending')}
            />
            <StatCard 
              label="Outstanding Loans" 
              value={formatKES(stats.outstandingLoans)} 
              icon={HandCoins} 
              accent="danger" 
              onClick={() => navigate('/loans?status=disbursed')}
            />
            <StatCard 
              label="Total Deposits (MTD)" 
              value={formatKES(stats.totalDeposits)} 
              icon={Wallet} 
              accent="teal" 
              onClick={() => navigate('/savings/deposits')}
              subtitle={`Withdrawals: ${formatKES(stats.totalWithdrawals)}`}
            />
            <StatCard 
              label="Net Cash Flow (MTD)" 
              value={formatKES(stats.netCashFlow)} 
              icon={TrendingUp} 
              accent={stats.netCashFlow >= 0 ? 'teal' : 'danger'} 
              onClick={() => navigate('/transactions')}
            />
            <StatCard 
              label="Monthly Revenue" 
              value={formatKES(stats.monthlyIncome)} 
              icon={TrendingUp} 
              accent="info" 
              onClick={() => navigate('/reports/financial')}
              subtitle="Interest + Fees"
            />
            <StatCard 
              label="YTD Revenue" 
              value={formatKES(stats.yearToDateRevenue)} 
              icon={TrendingUp} 
              accent="info" 
              onClick={() => navigate('/reports/financial')}
              subtitle="Year to Date"
            />
            <StatCard 
              label="Total Branches" 
              value={formatNumber(stats.totalBranches ?? 0)} 
              icon={Landmark} 
              accent="teal" 
              onClick={() => navigate('/branches')}
            />
            <StatCard 
              label="Loan Default Rate" 
              value={`${Number(stats.loanDefaultRate ?? 0).toFixed(2)}%`} 
              icon={AlertTriangle} 
              accent="danger" 
              onClick={() => navigate('/loans?status=defaulted')}
            />
            {(() => {
              const hasLoans =
                Number(stats.totalLoans ?? 0) > 0 ||
                Number(stats.activeLoans ?? 0) > 0 ||
                Number(stats.outstandingLoans ?? 0) > 0
              return (
                <StatCard 
                  label="Portfolio Health" 
                  value={hasLoans ? `${(100 - Number(stats.loanDefaultRate ?? 0)).toFixed(2)}%` : '0.00%'} 
                  icon={TrendingUp} 
                  accent="teal" 
                  onClick={() => navigate('/loans')}
                  subtitle={hasLoans ? 'Performing Loans' : 'No active loans'}
                />
              )
            })()}
          </>
        ) : (
          <div className="col-span-4 text-center py-8 text-[#746C64] dark:text-ink-300">Failed to load statistics</div>
        )}
      </div>

      {!loading && savingsGrowth.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 mb-4">
          <ChartCard title="Savings Growth" subtitle="Total savings vs. share capital (KES millions)">
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={savingsGrowth}>
                <defs>
                  <linearGradient id="savingsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#493326" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#493326" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8E1D8" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#746C64' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#746C64' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderColor: '#E8E1D8', backgroundColor: '#FFFFFF', color: '#292521' }} />
                <Area type="monotone" dataKey="savings" name="Savings" stroke="#493326" strokeWidth={2} fill="url(#savingsGrad)" />
                <Line type="monotone" dataKey="shareCapital" name="Share Capital" stroke="#79563F" strokeWidth={2} dot={false} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Member Growth" subtitle="Cumulative registered members">
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={memberGrowth}>
                <defs>
                  <linearGradient id="memberGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#79563F" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#79563F" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8E1D8" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#746C64' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#746C64' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderColor: '#E8E1D8', backgroundColor: '#FFFFFF', color: '#292521' }} />
                <Area type="monotone" dataKey="members" stroke="#79563F" strokeWidth={2} fill="url(#memberGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      )}

      {!loading && transactions.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <h3 className="font-semibold text-ink-800 dark:text-ink-50 mb-3 text-sm sm:text-base">Recent Transactions</h3>
          <div className="min-w-full">
            <DataTable columns={txColumns} data={transactions} title="recent-transactions" pageSize={6} exportable={false} />
          </div>
        </div>
      )}
    </div>
  )
}

export default Dashboard

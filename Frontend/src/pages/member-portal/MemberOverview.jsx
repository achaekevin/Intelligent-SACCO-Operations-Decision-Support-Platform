import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'
import { PiggyBank, Coins, HandCoins, Calendar, Megaphone } from 'lucide-react'
import StatCard from '../../components/cards/StatCard'
import ChartCard from '../../components/charts/ChartCard'
import DataTable from '../../components/tables/DataTable'
import { SkeletonCard } from '../../components/loaders/Skeleton'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { useAuth } from '../../hooks/useAuth'
import { formatKES, formatDate } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const MemberOverview = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [stats, setStats] = useState(null)
  const [transactions, setTransactions] = useState([])
  const [savingsGrowth, setSavingsGrowth] = useState([])
  const [announcements, setAnnouncements] = useState([])

  useEffect(() => {
    fetchMemberDashboard()
  }, [])

  const fetchMemberDashboard = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const token = localStorage.getItem('accessToken')
      const headers = { Authorization: `Bearer ${token}` }

      const [statsRes, txRes, savingsRes, annRes] = await Promise.all([
        axios.get(`${API_URL}/dashboard/member/stats`, { headers }),
        axios.get(`${API_URL}/dashboard/member/transactions?limit=5`, { headers }),
        axios.get(`${API_URL}/dashboard/charts/savings-growth?months=6`, { headers }),
        axios.get(`${API_URL}/operations/announcements`, { headers }).catch(() => ({ data: { data: [] } })),
      ])

      setStats(statsRes.data.data)
      setTransactions(txRes.data.data || [])
      setSavingsGrowth(savingsRes.data.data || [])
      setAnnouncements(annRes.data?.data || [])
    } catch (error) {
      const parsed = parseApiError(error)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load dashboard data'), { toastId: 'member-dash-err' })
    } finally {
      setLoading(false)
    }
  }

  const txCols = [
    { key: 'reference', label: 'Ref' },
    { key: 'type', label: 'Type' },
    { key: 'amount', label: 'Amount', render: (r) => formatKES(r.amount) },
    { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
    { 
      key: 'status', 
      label: 'Status', 
      render: (r) => (
        <span className={`px-2 py-1 rounded text-xs font-semibold ${
          r.status === 'completed' ? 'bg-success-light text-success dark:bg-green-900 dark:text-green-200' :
          r.status === 'pending' ? 'bg-warning-light text-warning dark:bg-yellow-900 dark:text-yellow-200' :
          'bg-danger-light text-danger dark:bg-red-900 dark:text-red-200'
        }`}>
          {r.status}
        </span>
      )
    },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#292521] dark:text-ivory mb-1">
          Welcome back, {user?.firstName || 'Member'}
        </h1>
        <p className="text-sm text-[#746C64] dark:text-ink-300">Overview of your savings, share capital, and loan balances.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
        ) : stats ? (
          <>
            <StatCard 
              label="Savings Balance" 
              value={formatKES(stats.savingsBalance)} 
              icon={PiggyBank} 
              accent="teal"
              onClick={() => navigate('/portal/savings')}
            />
            <StatCard 
              label="Share Capital" 
              value={formatKES(stats.shareCapitalBalance)} 
              icon={Coins} 
              accent="gold"
              onClick={() => navigate('/portal/products')}
            />
            <StatCard 
              label="Active Loans" 
              value={stats.activeLoans} 
              icon={HandCoins} 
              accent="info"
              onClick={() => navigate('/portal/loans')}
            />
            <StatCard 
              label="Loan Balance" 
              value={formatKES(stats.totalLoanBalance)} 
              icon={HandCoins} 
              accent="danger"
              onClick={() => navigate('/portal/loans')}
            />
          </>
        ) : (
          <div className="col-span-4">
            <InlineErrorAlert
              error={loadError}
              message="Failed to load your account statistics."
              onRetry={fetchMemberDashboard}
            />
          </div>
        )}
      </div>

      {!loading && stats?.memberSince && (
        <div className="p-4 bg-[#FAF7F1] dark:bg-ink-800 rounded-lg border border-[#E8E1D8] dark:border-ink-700">
          <div className="flex items-center gap-2 text-[#493326] dark:text-[#D7BE9D]">
            <Calendar size={18} />
            <span className="text-sm font-medium">
              Member Since: {formatDate(stats.memberSince)}
            </span>
          </div>
        </div>
      )}

      {!loading && announcements.length > 0 && (
        <div className="bg-white dark:bg-ink-800 rounded-2xl p-5 border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-2">
          <h3 className="text-sm font-bold text-[#493326] dark:text-[#D7BE9D] flex items-center gap-2">
            <Megaphone size={16} /> SACCO Announcements
          </h3>
          {announcements.slice(0, 3).map((a) => (
            <div key={a.id} className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 text-xs">
              <p className="font-bold text-[#292521] dark:text-ivory">{a.title}</p>
              <p className="text-[#746C64] dark:text-ink-300 mt-0.5">{a.message}</p>
            </div>
          ))}
        </div>
      )}

      {!loading && savingsGrowth.length > 0 && (
        <ChartCard title="Your Savings Growth" subtitle="Last 6 months (KES millions)" height={240}>
          <ResponsiveContainer>
            <AreaChart data={savingsGrowth}>
              <defs>
                <linearGradient id="mySavings" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#493326" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#493326" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8E1D8" />
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#746C64' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#746C64' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ borderRadius: '0.75rem', borderColor: '#E8E1D8', backgroundColor: '#FFFFFF' }} />
              <Area type="monotone" dataKey="savings" stroke="#493326" strokeWidth={2} fill="url(#mySavings)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {!loading && transactions.length > 0 && (
        <div>
          <h3 className="font-semibold text-[#292521] dark:text-ivory mb-3">Recent Transactions</h3>
          <DataTable columns={txCols} data={transactions} title="my-transactions" exportable={false} pageSize={5} />
        </div>
      )}

      {!loading && transactions.length === 0 && (
        <div className="text-center py-8 text-[#746C64] dark:text-ink-300">
          No transactions yet
        </div>
      )}
    </div>
  )
}

export default MemberOverview

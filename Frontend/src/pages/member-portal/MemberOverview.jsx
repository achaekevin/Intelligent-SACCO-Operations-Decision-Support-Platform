import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'
import { PiggyBank, Coins, HandCoins, Calendar, Megaphone, AlertTriangle, FileCheck2, ArrowRight, ReceiptText } from 'lucide-react'
import api from '../../services/api'
import StatCard from '../../components/cards/StatCard'
import ChartCard from '../../components/charts/ChartCard'
import DataTable from '../../components/tables/DataTable'
import Badge from '../../components/common/Badge'
import { SkeletonCard } from '../../components/loaders/Skeleton'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import ErrorBoundary from '../../components/errors/ErrorBoundary'
import { useAuth } from '../../hooks/useAuth'
import { formatKES, formatDate } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const MemberOverview = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [partialError, setPartialError] = useState(null)
  const [stats, setStats] = useState(null)
  const [transactions, setTransactions] = useState([])
  const [repaymentSummary, setRepaymentSummary] = useState({ repayments: [], debts: [], totalRepaid: 0, totalOutstanding: 0 })
  const [myLoans, setMyLoans] = useState([])
  const [savingsGrowth, setSavingsGrowth] = useState([])
  const [announcements, setAnnouncements] = useState([])

  useEffect(() => {
    fetchMemberDashboard()
  }, [])

  const fetchMemberDashboard = async () => {
    setLoading(true)
    setLoadError(null)
    setPartialError(null)
    try {
      let secondaryError = null
      const [statsRes, txRes, loansRes, repaymentsRes, savingsRes, annRes] = await Promise.all([
        api.get('/api/v1/dashboard/member/stats'),
        api.get('/api/v1/dashboard/member/transactions?limit=5'),
        api.get('/api/v1/loans/my?limit=10').catch((err) => {
          secondaryError = secondaryError || parseApiError(err)
          return { data: { data: [] } }
        }),
        api.get('/api/v1/dashboard/member/repayments'),
        api.get('/api/v1/dashboard/charts/savings-growth?months=6'),
        api.get('/api/v1/operations/announcements').catch((err) => {
          secondaryError = secondaryError || parseApiError(err)
          return { data: { data: [] } }
        }),
      ])

      setStats(statsRes.data.data)
      setTransactions(txRes.data.data || [])
      setMyLoans(loansRes.data?.data || [])
      setRepaymentSummary(repaymentsRes.data?.data || { repayments: [], debts: [], totalRepaid: 0, totalOutstanding: 0 })
      setSavingsGrowth(savingsRes.data.data || [])
      setAnnouncements(annRes.data?.data || [])
      if (secondaryError) setPartialError(secondaryError)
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

  const repaymentCols = [
    { key: 'reference', label: 'Receipt' },
    { key: 'loanNumber', label: 'Loan' },
    { key: 'amountPaid', label: 'Amount Paid', render: (r) => formatKES(r.amountPaid) },
    { key: 'paymentDate', label: 'Payment Date', render: (r) => formatDate(r.paymentDate) },
    { key: 'paymentMethod', label: 'Method' },
    { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
  ]

  const debtCols = [
    { key: 'loanNumber', label: 'Loan' },
    { key: 'principal', label: 'Original Amount', render: (r) => formatKES(r.principal) },
    { key: 'outstanding', label: 'Outstanding', render: (r) => formatKES(r.outstanding) },
    { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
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

      {!loading && partialError && !loadError && (
        <InlineErrorAlert
          error={partialError}
          message="Some secondary dashboard sections (loans or announcements) could not be loaded."
          onRetry={fetchMemberDashboard}
        />
      )}

      {!loading && !loadError && (
        <section className="space-y-4" aria-labelledby="repayment-summary-heading">
          <div className="flex items-center gap-2">
            <ReceiptText size={18} className="text-[#493326] dark:text-[#D7BE9D]" />
            <h2 id="repayment-summary-heading" className="text-base font-bold text-[#493326] dark:text-[#D7BE9D]">
              Repayments &amp; Outstanding Debts
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <StatCard label="Total Repaid" value={formatKES(repaymentSummary.totalRepaid)} icon={ReceiptText} accent="teal" />
            <StatCard label="Outstanding Debt" value={formatKES(repaymentSummary.totalOutstanding)} icon={HandCoins} accent="danger" />
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[#292521] dark:text-ivory">Your Repayment History</h3>
            {repaymentSummary.repayments.length > 0 ? (
              <DataTable columns={repaymentCols} data={repaymentSummary.repayments} title="my-repayments" pageSize={8} />
            ) : (
              <p className="rounded-xl border border-[#E8E1D8] dark:border-ink-700 bg-white dark:bg-ink-800 p-4 text-sm text-[#746C64] dark:text-ink-300">
                You have not made any loan repayments yet.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[#292521] dark:text-ivory">Loans With Outstanding Balances</h3>
            {repaymentSummary.debts.length > 0 ? (
              <DataTable columns={debtCols} data={repaymentSummary.debts} title="my-outstanding-loans" pageSize={5} exportable={false} />
            ) : (
              <p className="rounded-xl border border-[#E8E1D8] dark:border-ink-700 bg-white dark:bg-ink-800 p-4 text-sm text-[#746C64] dark:text-ink-300">
                You have no outstanding loan balances.
              </p>
            )}
          </div>
        </section>
      )}

      {!loading && myLoans.length > 0 && (
        <div className="bg-white dark:bg-ink-800 rounded-2xl p-5 border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#493326] dark:text-[#D7BE9D] flex items-center gap-2">
              <FileCheck2 size={16} /> My Loan Applications &amp; Status
            </h3>
            <button
              type="button"
              onClick={() => navigate('/portal/loans')}
              className="text-xs font-semibold text-[#493326] dark:text-[#D7BE9D] hover:underline flex items-center gap-1"
            >
              Manage Loans &amp; Upload ID/KRA <ArrowRight size={13} />
            </button>
          </div>
          <div className="space-y-2.5">
            {myLoans.slice(0, 4).map((loan) => {
              const isRejected = loan.status === 'rejected'
              const uploadedDocsCount = (loan.uploadedDocuments?.length || 0) || ((loan.milestones?.documentSummary?.uploaded || 0) + (loan.milestones?.documentSummary?.complete || 0))
              const needsUpload = !['disbursed', 'completed', 'rejected'].includes(loan.status) && uploadedDocsCount === 0
              return (
                <div
                  key={loan.id}
                  className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isRejected
                      ? 'bg-[#FDECEC] border-[#F7C5C5] text-[#7A1B14]'
                      : 'bg-[#FAF7F1] dark:bg-ink-900/60 border-[#E8E1D8] dark:border-ink-700'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold">{loan.loanNumber}</span>
                      <span className="font-semibold">{loan.product?.name || loan.type}</span>
                      <Badge>{loan.status}</Badge>
                    </div>
                    <p className="font-medium">
                      Requested: {formatKES(loan.principalAmount)} · Total Repayable: {formatKES(loan.totalRepayable)} ({loan.termMonths} months)
                    </p>
                    {isRejected && (
                      <p className="font-semibold flex items-center gap-1.5 text-[#B42318]">
                        <AlertTriangle size={13} />
                        Declined: {loan.milestones?.decisionNotes || 'Your application did not pass verification or credit review.'}
                      </p>
                    )}
                    {!isRejected && needsUpload && (
                      <p className="text-[#9A5B13] font-semibold">
                        Action needed: Upload your National ID card or KRA PIN form to complete verification.
                      </p>
                    )}
                    {!isRejected && !needsUpload && ['pending', 'under_review', 'approved'].includes(loan.status) && (
                      <p className="text-[#287A52] font-semibold">
                        {uploadedDocsCount} verification document(s) uploaded — {loan.detailsVerified ? 'verified and ready for release' : 'awaiting Administrator document processing'}.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/portal/loans')}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      isRejected
                        ? 'bg-[#B42318] text-white hover:bg-[#911b12]'
                        : 'bg-[#493326] text-white hover:bg-[#3A271C]'
                    }`}
                  >
                    {isRejected ? 'View & Re-apply' : needsUpload ? 'Upload ID / KRA' : 'View Progress'}
                  </button>
                </div>
              )
            })}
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

      {!loading && !loadError && savingsGrowth.length > 0 && (
        <ErrorBoundary scope="route" homeTo="/portal">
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
        </ErrorBoundary>
      )}

      {!loading && !loadError && transactions.length > 0 && (
        <div>
          <h3 className="font-semibold text-[#292521] dark:text-ivory mb-3">Recent Transactions</h3>
          <DataTable columns={txCols} data={transactions} title="my-transactions" exportable={false} pageSize={5} />
        </div>
      )}

      {!loading && !loadError && transactions.length === 0 && (
        <div className="text-center py-8 text-[#746C64] dark:text-ink-300">
          No transactions yet
        </div>
      )}
    </div>
  )
}

export default MemberOverview

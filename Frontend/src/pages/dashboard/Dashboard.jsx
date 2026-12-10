import { useState, useEffect } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import LoanOfficerDashboard from './LoanOfficerDashboard'
import AccountantDashboard from './AccountantDashboard'
import BranchManagerDashboard from './BranchManagerDashboard'
import ConfigurableDashboardGrid from '../../components/dashboard/ConfigurableDashboardGrid'
import { toast } from 'react-toastify'
import {
  AreaChart, Area, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import {
  Users, PiggyBank, HandCoins, Clock, Landmark, TrendingUp,
  AlertTriangle, Wallet, Check, X, Eye, ShieldCheck, Banknote,
} from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import StatCard from '../../components/cards/StatCard'
import ChartCard from '../../components/charts/ChartCard'
import { SkeletonCard } from '../../components/loaders/Skeleton'
import DataTable from '../../components/tables/DataTable'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import Modal from '../../components/modals/Modal'
import LoanDocumentChecklist from '../../components/loans/LoanDocumentChecklist'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { useAuth } from '../../hooks/useAuth'
import { isAdminRole } from '../../constants/roles'
import { formatKES, formatNumber, formatDate } from '../../utils/format'
import { createIdempotencyKey, formatErrorMessage, parseApiError } from '../../utils/apiError'

const Dashboard = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [stats, setStats] = useState(null)
  const [transactions, setTransactions] = useState([])
  const [savingsGrowth, setSavingsGrowth] = useState([])
  const [memberGrowth, setMemberGrowth] = useState([])
  const [loanQueue, setLoanQueue] = useState([])
  const [reviewLoan, setReviewLoan] = useState(null)
  const [rejectModalLoan, setRejectModalLoan] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [loanBusyId, setLoanBusyId] = useState(null)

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
      const [statsRes, txRes, savingsRes, membersRes, loansRes] = await Promise.all([
        api.get('/api/v1/dashboard/admin/stats'),
        api.get('/api/v1/dashboard/admin/transactions?limit=6').catch(() => ({ data: { data: [] } })),
        api.get('/api/v1/dashboard/charts/savings-growth?months=6').catch(() => ({ data: { data: [] } })),
        api.get('/api/v1/dashboard/charts/member-growth?months=6').catch(() => ({ data: { data: [] } })),
        api.get('/api/v1/loans?limit=30').catch(() => ({ data: { data: [] } })),
      ])

      setStats(statsRes.data?.data || null)
      setTransactions(txRes.data?.data || [])
      setSavingsGrowth(savingsRes.data?.data || [])
      setMemberGrowth(membersRes.data?.data || [])
      const allLoans = loansRes.data?.data || []
      const actionable = allLoans.filter((l) => ['pending', 'under_review', 'approved'].includes(l.status))
      setLoanQueue(actionable)
      setReviewLoan((prev) => (prev ? allLoans.find((item) => item.id === prev.id) || prev : null))
    } catch (error) {
      const parsed = parseApiError(error)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load live dashboard metrics'), { toastId: 'admin-dash-err' })
      setStats(null)
    } finally {
      setLoading(false)
    }
  }

  const handleApproveLoan = async (loan) => {
    const targetId = loan.applicationId || loan.id
    setLoanBusyId(loan.id)
    try {
      await api.patch(`/api/v1/loans/${targetId}/approve`, { notes: 'Approved from Administrator dashboard' })
      toast.success(`Loan ${loan.loanNumber} approved.`)
      await fetchDashboardData()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Could not approve loan application'))
    } finally {
      setLoanBusyId(null)
    }
  }

  const handleRejectLoan = async (e) => {
    e.preventDefault()
    if (!rejectModalLoan) return
    if (rejectReason.trim().length < 10) {
      toast.error('Please enter a disapproval reason of at least 10 characters.')
      return
    }
    const targetId = rejectModalLoan.applicationId || rejectModalLoan.id
    setLoanBusyId(rejectModalLoan.id)
    try {
      await api.patch(`/api/v1/loans/${targetId}/reject`, { reason: rejectReason.trim() })
      toast.success(`Loan ${rejectModalLoan.loanNumber} declined.`)
      setRejectModalLoan(null)
      setRejectReason('')
      if (reviewLoan?.id === rejectModalLoan.id) setReviewLoan(null)
      await fetchDashboardData()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Could not decline loan application'))
    } finally {
      setLoanBusyId(null)
    }
  }

  const handleVerifyLoanDetails = async (loan) => {
    const targetId = loan.applicationId || loan.id
    setLoanBusyId(loan.id)
    try {
      await api.patch(`/api/v1/loans/${targetId}/verify-details`, {
        verified: true,
        approveUploadedDocs: true,
        notes: 'Applicant details & required documents verified from Admin dashboard',
      })
      toast.success(`Details and required documents verified for ${loan.loanNumber}.`)
      await fetchDashboardData()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Verification incomplete — check member details & required documents'))
    } finally {
      setLoanBusyId(null)
    }
  }

  const handleDisburseLoan = async (loan) => {
    const targetId = loan.applicationId || loan.id
    setLoanBusyId(loan.id)
    try {
      await api.patch(
        `/api/v1/loans/${targetId}/disburse`,
        {
          disbursementMethod: loan.applicantDetails?.payoutMethod || 'account_credit',
          disbursementReference: `DISB-${Date.now()}`,
        },
        {
          headers: {
            'Idempotency-Key': createIdempotencyKey(`DISB-${String(targetId).slice(0, 8)}`),
          },
        }
      )
      toast.success(`Loan ${loan.loanNumber} disbursed to member.`)
      setReviewLoan(null)
      await fetchDashboardData()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Disbursement blocked — ensure member verification is complete'))
    } finally {
      setLoanBusyId(null)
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

      {!loading && (
        <div className="bg-white dark:bg-ink-800 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E1D8] dark:border-ink-700 pb-3">
            <div>
              <h3 className="font-semibold text-ink-800 dark:text-ink-50 text-sm sm:text-base">
                Loan Applications — Approval &amp; Verification Queue
              </h3>
              <p className="text-xs text-[#746C64] dark:text-ink-300">
                Approve or decline member loan requests directly from your dashboard, verify member details &amp; required documents, and disburse.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/loans')}
              className="text-xs font-semibold text-[#493326] dark:text-[#D7BE9D] hover:underline"
            >
              Open Full Loan Queue &rarr;
            </button>
          </div>

          {loanQueue.length === 0 ? (
            <p className="text-xs text-[#746C64] dark:text-ink-300 py-3">
              No pending or awaiting-verification loan applications right now.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b bg-[#FAF7F1] dark:bg-ink-900/50 text-xs uppercase text-[#746C64] dark:text-ink-300">
                    <th className="p-3">Reference</th>
                    <th className="p-3">Applicant</th>
                    <th className="p-3">Product</th>
                    <th className="p-3 text-right">Amount / Total</th>
                    <th className="p-3">Docs &amp; Details</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Decision &amp; Verify</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700">
                  {loanQueue.slice(0, 8).map((loan) => {
                    const docSum = loan.milestones?.documentSummary || {}
                    const uploadedOrComplete = (docSum.complete || 0) + (docSum.uploaded || 0)
                    const totalDocs = docSum.total || 0
                    const busy = loanBusyId === loan.id
                    return (
                      <tr key={loan.id} className="hover:bg-[#FAF7F1]/70 dark:hover:bg-ink-700/30">
                        <td className="p-3 font-mono font-bold text-xs">
                          {loan.loanNumber}
                          <div className="text-[10px] font-sans font-semibold text-[#746C64]">
                            {loan.intakeChannel === 'MEMBER_PORTAL' ? 'Member Portal' : 'Staff Assisted'}
                          </div>
                        </td>
                        <td className="p-3">
                          <p className="font-semibold text-[#292521] dark:text-ivory">
                            {loan.member ? `${loan.member.firstName} ${loan.member.lastName}` : '—'}
                          </p>
                          <p className="text-[11px] text-[#746C64]">{loan.member?.memberNumber}</p>
                        </td>
                        <td className="p-3 text-xs">{loan.product?.name || loan.type}</td>
                        <td className="p-3 text-right tabular-nums">
                          <p className="font-bold">{formatKES(loan.principalAmount)}</p>
                          <p className="text-[11px] text-[#746C64]">Total: {formatKES(loan.totalRepayable)}</p>
                        </td>
                        <td className="p-3 text-xs space-y-1">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            loan.detailsVerified
                              ? 'bg-[#EAF5EF] text-[#287A52]'
                              : loan.detailsConfirmedByMember
                                ? 'bg-[#EEF2F6] text-[#355070]'
                                : 'bg-[#FEF6EB] text-[#9A5B13]'
                          }`}>
                            {loan.detailsVerified
                              ? 'Verified'
                              : loan.detailsConfirmedByMember
                                ? 'Details Confirmed'
                                : 'Details Pending'}
                          </span>
                          {totalDocs > 0 && (
                            <p className="text-[11px] text-[#746C64]">
                              Docs: {uploadedOrComplete}/{totalDocs} attached
                            </p>
                          )}
                        </td>
                        <td className="p-3"><Badge>{loan.status}</Badge></td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setReviewLoan(loan)}
                              className="px-2 py-1 rounded-lg border border-[#E8E1D8] bg-white hover:bg-[#FAF7F1] text-[#493326] text-xs font-semibold flex items-center gap-1"
                            >
                              <Eye size={13} /> Inspect
                            </button>
                            {['pending', 'under_review'].includes(loan.status) && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleApproveLoan(loan)}
                                  title="Approve Application"
                                  className="px-2 py-1 rounded-lg bg-[#287A52] hover:bg-[#1f6241] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                                >
                                  <Check size={13} /> Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => { setRejectModalLoan(loan); setRejectReason('') }}
                                  title="Disapprove Application"
                                  className="px-2 py-1 rounded-lg bg-[#B42318] hover:bg-[#911b12] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                                >
                                  <X size={13} /> Decline
                                </button>
                              </>
                            )}
                            {loan.status === 'approved' && !loan.detailsVerified && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleVerifyLoanDetails(loan)}
                                className="px-2 py-1 rounded-lg bg-[#79563F] hover:bg-[#614432] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                              >
                                <ShieldCheck size={13} /> Verify Details
                              </button>
                            )}
                            {loan.status === 'approved' && loan.detailsVerified && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDisburseLoan(loan)}
                                className="px-2 py-1 rounded-lg bg-[#493326] hover:bg-[#3A271C] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                              >
                                <Banknote size={13} /> Disburse
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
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

      <Modal
        open={!!reviewLoan}
        onClose={() => setReviewLoan(null)}
        size="xl"
        title={reviewLoan ? `Inspect Loan Application: ${reviewLoan.loanNumber}` : 'Loan Inspection'}
        footer={
          reviewLoan && (
            <>
              <Button variant="outline" onClick={() => navigate(`/loans/${reviewLoan.id}`)}>
                Open Full Workspace
              </Button>
              {['pending', 'under_review'].includes(reviewLoan.status) && (
                <>
                  <Button variant="outline" onClick={() => { setRejectModalLoan(reviewLoan); setRejectReason('') }}>
                    Disapprove
                  </Button>
                  <Button icon={Check} loading={loanBusyId === reviewLoan.id} onClick={() => handleApproveLoan(reviewLoan)}>
                    Approve Application
                  </Button>
                </>
              )}
              {['pending', 'under_review', 'approved'].includes(reviewLoan.status) && !reviewLoan.detailsVerified && (
                <Button icon={ShieldCheck} loading={loanBusyId === reviewLoan.id} onClick={() => handleVerifyLoanDetails(reviewLoan)}>
                  Verify Details &amp; Docs
                </Button>
              )}
              {reviewLoan.status === 'approved' && reviewLoan.detailsVerified && (
                <Button icon={Banknote} loading={loanBusyId === reviewLoan.id} onClick={() => handleDisburseLoan(reviewLoan)}>
                  Disburse Loan
                </Button>
              )}
            </>
          )
        }
      >
        {reviewLoan && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8]">
              <div>
                <p className="text-[#746C64]">Applicant</p>
                <p className="font-bold text-[#292521]">{reviewLoan.member?.firstName} {reviewLoan.member?.lastName}</p>
              </div>
              <div>
                <p className="text-[#746C64]">Principal / Interest</p>
                <p className="font-bold text-[#292521]">{formatKES(reviewLoan.principalAmount)} (+{formatKES(reviewLoan.totalInterest)})</p>
              </div>
              <div>
                <p className="text-[#746C64]">Total Repayable</p>
                <p className="font-bold text-[#292521]">{formatKES(reviewLoan.totalRepayable)} ({reviewLoan.termMonths}m)</p>
              </div>
              <div>
                <p className="text-[#746C64]">Status</p>
                <Badge>{reviewLoan.status}</Badge>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-[#E8E1D8] bg-white space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-bold text-[#493326] uppercase">Submitted Member Details</p>
                <span className="font-semibold text-[#746C64]">
                  {reviewLoan.detailsVerified
                    ? 'Verified by Administration'
                    : reviewLoan.detailsConfirmedByMember
                      ? 'Confirmed by Member'
                      : 'Not Yet Confirmed by Member'}
                </span>
              </div>
              {reviewLoan.applicantDetails ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <p><span className="text-[#746C64]">Name:</span> {reviewLoan.applicantDetails.fullName || '—'}</p>
                  <p><span className="text-[#746C64]">Phone:</span> {reviewLoan.applicantDetails.phone || '—'}</p>
                  <p><span className="text-[#746C64]">National ID:</span> {reviewLoan.applicantDetails.nationalId || '—'}</p>
                  <p><span className="text-[#746C64]">Business/Work:</span> {reviewLoan.applicantDetails.occupationOrBusiness || '—'}</p>
                  <p><span className="text-[#746C64]">Monthly Income:</span> {reviewLoan.applicantDetails.monthlyIncome !== null && reviewLoan.applicantDetails.monthlyIncome !== undefined ? formatKES(reviewLoan.applicantDetails.monthlyIncome) : '—'}</p>
                  <p><span className="text-[#746C64]">Location:</span> {reviewLoan.applicantDetails.physicalAddress || '—'}</p>
                </div>
              ) : (
                <p className="text-[#746C64]">Member has not submitted verification details yet.</p>
              )}
              <p className="text-[#746C64]"><span className="font-semibold text-[#292521]">Purpose:</span> {reviewLoan.purpose}</p>
            </div>

            <LoanDocumentChecklist
              loanId={reviewLoan.applicationId || reviewLoan.id}
              canReview={true}
              canUpload={false}
              onUpdated={fetchDashboardData}
            />
          </div>
        )}
      </Modal>

      <Modal
        open={!!rejectModalLoan}
        onClose={() => setRejectModalLoan(null)}
        title={`Disapprove Application ${rejectModalLoan?.loanNumber || ''}`}
      >
        <form onSubmit={handleRejectLoan} className="space-y-4 text-sm">
          <p className="text-xs text-[#746C64]">
            Provide a clear reason for declining this loan request (minimum 10 characters). The member will see this explanation on their portal.
          </p>
          <textarea
            required
            minLength={10}
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="e.g. Incomplete income evidence or missing business permit..."
            className="w-full px-3 py-2 border border-[#E8E1D8] rounded-xl text-xs"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectModalLoan(null)}>Cancel</Button>
            <Button type="submit" loading={loanBusyId === rejectModalLoan?.id}>Confirm Decline</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default Dashboard

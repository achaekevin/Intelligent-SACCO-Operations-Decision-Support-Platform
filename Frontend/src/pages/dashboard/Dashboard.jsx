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
  AlertTriangle, Wallet, Check, X, Eye, ShieldCheck, Banknote, Download, FileText,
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
  const [loanQueueError, setLoanQueueError] = useState(null)
  const [loanViewTab, setLoanViewTab] = useState('actionable')
  const [loanSearch, setLoanSearch] = useState('')
  const [reviewLoan, setReviewLoan] = useState(null)
  const [rejectModalLoan, setRejectModalLoan] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [disburseModalLoan, setDisburseModalLoan] = useState(null)
  const [disburseForm, setDisburseForm] = useState({
    disbursementMethod: 'account_credit',
    disbursementReference: '',
    notes: '',
  })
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
    setLoanQueueError(null)
    try {
      const [statsRes, txRes, savingsRes, membersRes, loansRes] = await Promise.all([
        api.get('/api/v1/dashboard/admin/stats'),
        api.get('/api/v1/dashboard/admin/transactions?limit=6').catch(() => ({ data: { data: [] } })),
        api.get('/api/v1/dashboard/charts/savings-growth?months=6').catch(() => ({ data: { data: [] } })),
        api.get('/api/v1/dashboard/charts/member-growth?months=6').catch(() => ({ data: { data: [] } })),
        api.get('/api/v1/loans?limit=100').catch((loanErr) => ({ __loanError: parseApiError(loanErr), data: { data: [] } })),
      ])

      setStats(statsRes.data?.data || null)
      setTransactions(txRes.data?.data || [])
      setSavingsGrowth(savingsRes.data?.data || [])
      setMemberGrowth(membersRes.data?.data || [])
      if (loansRes?.__loanError) {
        setLoanQueueError(loansRes.__loanError)
        setLoanQueue([])
      } else {
        const allLoans = loansRes.data?.data || []
        setLoanQueue(allLoans)
        setReviewLoan((prev) => (prev ? allLoans.find((item) => item.id === prev.id) || prev : null))
      }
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
        notes: 'Uploaded ID/KRA document verified from Admin dashboard',
      })
      toast.success(`Uploaded verification documents verified for ${loan.loanNumber}.`)
      await fetchDashboardData()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Verification blocked — member has not uploaded ID card or KRA form yet'))
    } finally {
      setLoanBusyId(null)
    }
  }

  const handleDownloadLoanDoc = async (loan, doc) => {
    const targetId = loan.applicationId || loan.id
    try {
      const res = await api.get(`/api/v1/loans/${targetId}/documents/${doc.id}/download`, {
        responseType: 'blob',
      })
      const url = window.URL.createObjectURL(res.data)
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', doc.fileName || 'loan-document')
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch {
      toast.error('Failed to download member document')
    }
  }

  const openDisburseModal = (loan) => {
    setDisburseModalLoan(loan)
    setDisburseForm({
      disbursementMethod: 'account_credit',
      disbursementReference: `DISB-${Date.now().toString().slice(-6)}`,
      notes: '',
    })
  }

  const handleDisburseLoan = async (e) => {
    if (e?.preventDefault) e.preventDefault()
    const targetLoan = disburseModalLoan
    if (!targetLoan) return
    const targetId = targetLoan.applicationId || targetLoan.id
    setLoanBusyId(targetLoan.id)
    try {
      await api.patch(
        `/api/v1/loans/${targetId}/disburse`,
        {
          disbursementMethod: disburseForm.disbursementMethod || 'account_credit',
          disbursementReference: disburseForm.disbursementReference?.trim() || `DISB-${Date.now()}`,
          notes: disburseForm.notes?.trim() || undefined,
        },
        {
          headers: {
            'Idempotency-Key': createIdempotencyKey(`DISB-${String(targetId).slice(0, 8)}`),
          },
        }
      )
      toast.success(`Loan ${targetLoan.loanNumber} disbursed to member.`)
      setDisburseModalLoan(null)
      setReviewLoan(null)
      await fetchDashboardData()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Disbursement blocked — ensure ID/KRA document is uploaded and verified'))
    } finally {
      setLoanBusyId(null)
    }
  }

  const txColumns = [
    {
      key: 'reference',
      label: 'Ref',
      render: (r) => <span className="font-mono-id text-xs font-medium">{r.reference}</span>,
    },
    {
      key: 'member',
      label: 'Member',
      render: (r) => (r.member ? r.member.name : 'N/A'),
    },
    { key: 'type', label: 'Type' },
    { key: 'amount', label: 'Amount', align: 'right', render: (r) => formatKES(r.amount) },
    { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge>{r.status}</Badge>,
    },
  ]

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <ConfigurableDashboardGrid userRole={user?.role || 'SYSTEM_ADMIN'} />
      <PageHeader
        title={`Welcome back, ${user?.firstName || 'there'}`}
        subtitle="Monitor system-wide member balances, lending activity, and daily postings."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              icon={ShieldCheck}
              onClick={() => navigate('/enterprise/approvals')}
            >
              Approvals Desk
            </Button>
            <Button
              size="sm"
              icon={HandCoins}
              onClick={() => navigate('/loans')}
            >
              Manage Member Loans
            </Button>
          </div>
        }
      />

      {!loading && (() => {
        const pendingApprovalCount = loanQueue.filter((l) => ['pending', 'under_review'].includes(l.status)).length
        const approvedCount = loanQueue.filter((l) => l.status === 'approved').length
        if (pendingApprovalCount === 0 && approvedCount === 0) return null
        return (
          <div className="p-4 rounded-2xl border border-[#D7BE9D] bg-[#FAF7F1] dark:bg-ink-800 dark:border-ink-700 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#493326] text-white flex items-center justify-center shrink-0">
                <HandCoins size={18} />
              </div>
              <div className="text-xs sm:text-sm">
                <p className="font-bold text-[#292521] dark:text-ivory">
                  Member Loan Action Required:{' '}
                  {pendingApprovalCount > 0 ? `${pendingApprovalCount} awaiting approval` : ''}
                  {pendingApprovalCount > 0 && approvedCount > 0 ? ' · ' : ''}
                  {approvedCount > 0 ? `${approvedCount} approved awaiting verification / disbursement` : ''}
                </p>
                <p className="text-xs text-[#746C64] dark:text-ink-300">
                  Approve, reject with reasons, verify uploaded ID / KRA documents, or release approved loans directly below.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => {
                  setLoanViewTab(pendingApprovalCount > 0 ? 'pending' : 'approved')
                  document.getElementById('admin-loan-control')?.scrollIntoView({ behavior: 'smooth' })
                }}
              >
                {pendingApprovalCount > 0 ? 'Approve Member Loans' : 'Review Approved Loans'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => navigate('/loans')}>
                Open Full Queue
              </Button>
            </div>
          </div>
        )
      })()}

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

      {!loading && (() => {
        const searchLower = loanSearch.trim().toLowerCase()
        const matchTab = (l) => {
          if (loanViewTab === 'actionable') return ['pending', 'under_review', 'approved'].includes(l.status)
          if (loanViewTab === 'pending') return ['pending', 'under_review'].includes(l.status)
          if (loanViewTab === 'approved') return l.status === 'approved'
          if (loanViewTab === 'disbursed') return ['disbursed', 'restructured', 'completed', 'defaulted'].includes(l.status)
          if (loanViewTab === 'rejected') return l.status === 'rejected'
          return true
        }
        const matchSearch = (l) => {
          if (!searchLower) return true
          const hay = [
            l.loanNumber,
            l.member?.firstName,
            l.member?.lastName,
            l.member?.memberNumber,
            l.nationalId,
            l.kraPin,
            l.product?.name,
          ].filter(Boolean).join(' ').toLowerCase()
          return hay.includes(searchLower)
        }
        const visibleLoans = loanQueue.filter((l) => matchTab(l) && matchSearch(l))
        const tabs = [
          { key: 'actionable', label: `Action Queue (${loanQueue.filter((l) => ['pending', 'under_review', 'approved'].includes(l.status)).length})` },
          { key: 'pending', label: `Pending Approval (${loanQueue.filter((l) => ['pending', 'under_review'].includes(l.status)).length})` },
          { key: 'approved', label: `Approved (${loanQueue.filter((l) => l.status === 'approved').length})` },
          { key: 'disbursed', label: `Disbursed (${loanQueue.filter((l) => ['disbursed', 'restructured', 'completed', 'defaulted'].includes(l.status)).length})` },
          { key: 'rejected', label: `Rejected (${loanQueue.filter((l) => l.status === 'rejected').length})` },
          { key: 'all', label: `All Loans (${loanQueue.length})` },
        ]
        return (
        <div id="admin-loan-control" className="bg-white dark:bg-ink-800 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E1D8] dark:border-ink-700 pb-3">
            <div>
              <h3 className="font-semibold text-ink-800 dark:text-ink-50 text-sm sm:text-base">
                Member Loan Control Center — Approve, Reject, Verify ID/KRA &amp; Disburse
              </h3>
              <p className="text-xs text-[#746C64] dark:text-ink-300">
                Inspect declared Kenyan National ID, KRA PIN, uploaded documents, approve or decline applications, and release verified loans.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="search"
                value={loanSearch}
                onChange={(e) => setLoanSearch(e.target.value)}
                placeholder="Search loan #, member, ID, or KRA..."
                className="px-3 py-1.5 rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900 text-xs text-[#292521] dark:text-ivory outline-none focus:ring-2 focus:ring-[#79563F] w-56"
              />
              <button
                type="button"
                onClick={() => navigate('/loans')}
                className="text-xs font-semibold text-[#493326] dark:text-[#D7BE9D] hover:underline ml-1"
              >
                Full Queue &rarr;
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {tabs.map((tabItem) => (
              <button
                key={tabItem.key}
                type="button"
                onClick={() => setLoanViewTab(tabItem.key)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  loanViewTab === tabItem.key
                    ? 'bg-[#493326] text-white border-[#493326]'
                    : 'bg-white dark:bg-ink-900 text-[#493326] dark:text-[#D7BE9D] border-[#E8E1D8] hover:bg-[#FAF7F1]'
                }`}
              >
                {tabItem.label}
              </button>
            ))}
          </div>

          {loanQueueError && <InlineErrorAlert error={loanQueueError} onRetry={fetchDashboardData} />}

          {visibleLoans.length === 0 ? (
            <p className="text-xs text-[#746C64] dark:text-ink-300 py-3">
              No loan applications match this filter right now.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b bg-[#FAF7F1] dark:bg-ink-900/50 text-xs uppercase text-[#746C64] dark:text-ink-300">
                    <th className="p-3">Reference</th>
                    <th className="p-3">Applicant &amp; Identity</th>
                    <th className="p-3">Product &amp; Purpose</th>
                    <th className="p-3 text-right">Amount / Total</th>
                    <th className="p-3">Uploaded Documents</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700">
                  {visibleLoans.slice(0, 25).map((loan) => {
                    const uploadedDocs = loan.uploadedDocuments || loan.milestones?.documentSummary?.uploadedDocuments || []
                    const busy = loanBusyId === loan.id
                    const hasVerifiedDocs = Boolean(loan.detailsVerified) || uploadedDocs.some((d) => d.status === 'COMPLETE')
                    return (
                      <tr key={loan.id} className="hover:bg-[#FAF7F1]/70 dark:hover:bg-ink-700/30">
                        <td className="p-3 font-mono-id font-bold text-xs">
                          {loan.loanNumber}
                          <div className="text-xs font-sans font-medium text-[#5A524B] dark:text-ink-300 mt-0.5">
                            {loan.intakeChannel === 'MEMBER_PORTAL' ? 'Member Portal' : 'Staff Assisted'}
                          </div>
                        </td>
                        <td className="p-3">
                          <p className="font-semibold text-[#292521] dark:text-ivory">
                            {loan.member ? `${loan.member.firstName} ${loan.member.lastName}` : '—'}
                          </p>
                          <p className="text-xs font-mono-id text-[#5A524B] dark:text-ink-300">{loan.member?.memberNumber}</p>
                          {(loan.nationalId || loan.kraPin) && (
                            <p className="text-xs font-mono-id text-[#79563F] dark:text-[#D7BE9D] mt-0.5">
                              {loan.nationalId ? `ID: ${loan.nationalId}` : ''}
                              {loan.nationalId && loan.kraPin ? ' · ' : ''}
                              {loan.kraPin ? `KRA: ${loan.kraPin}` : ''}
                            </p>
                          )}
                        </td>
                        <td className="p-3 text-xs max-w-[200px]">
                          <p className="font-semibold text-[#292521] dark:text-ivory">{loan.product?.name || loan.type}</p>
                          {loan.purpose && <p className="text-xs text-[#5A524B] dark:text-ink-300 truncate" title={loan.purpose}>{loan.purpose}</p>}
                        </td>
                        <td className="p-3 text-right tabular-nums">
                          <p className="font-bold">{formatKES(loan.principalAmount)}</p>
                          <p className="text-xs text-[#5A524B] dark:text-ink-300">Total: {formatKES(loan.totalRepayable)}</p>
                        </td>
                        <td className="p-3 text-xs space-y-1.5">
                          {uploadedDocs.length === 0 ? (
                            <Badge variant="warning">No ID / KRA uploaded</Badge>
                          ) : (
                            <div className="flex flex-col gap-1">
                              {uploadedDocs.map((doc) => (
                                <button
                                  key={doc.id}
                                  type="button"
                                  onClick={() => handleDownloadLoanDoc(loan, doc)}
                                  title={`Download ${doc.fileName}`}
                                  className="inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900 hover:border-[#79563F] text-left text-xs font-medium text-[#292521] dark:text-ivory transition-colors"
                                >
                                  <span className="flex items-center gap-1.5 truncate max-w-[180px]">
                                    <FileText size={13} className="text-[#493326] dark:text-[#D7BE9D] shrink-0" />
                                    <span className="truncate">{doc.documentLabel}</span>
                                  </span>
                                  <span className="flex items-center gap-1 shrink-0 font-bold text-[#493326] dark:text-[#D7BE9D]">
                                    <span className={doc.status === 'COMPLETE' ? 'text-[#287A52] dark:text-[#A7F3D0]' : 'text-[#52677A] dark:text-[#BFDBFE]'}>
                                      {doc.status === 'COMPLETE' ? 'Verified' : 'Uploaded'}
                                    </span>
                                    <Download size={12} />
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="p-3"><Badge>{loan.status}</Badge></td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {['pending', 'under_review'].includes(loan.status) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleApproveLoan(loan)}
                                title="Approve Application"
                                className="px-2.5 py-1 rounded-lg bg-[#287A52] hover:bg-[#1f6241] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                              >
                                <Check size={13} /> Approve
                              </button>
                            )}
                            {['pending', 'under_review', 'approved'].includes(loan.status) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => { setRejectModalLoan(loan); setRejectReason('') }}
                                title="Decline / Reject Application"
                                className="px-2.5 py-1 rounded-lg bg-[#B42318] hover:bg-[#911b12] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                              >
                                <X size={13} /> Reject
                              </button>
                            )}
                            {['pending', 'under_review', 'approved'].includes(loan.status) && uploadedDocs.length > 0 && !hasVerifiedDocs && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleVerifyLoanDetails(loan)}
                                className="px-2.5 py-1 rounded-lg bg-[#79563F] hover:bg-[#614432] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                              >
                                <ShieldCheck size={13} /> Verify Docs
                              </button>
                            )}
                            {loan.status === 'approved' && hasVerifiedDocs && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openDisburseModal(loan)}
                                className="px-2.5 py-1 rounded-lg bg-[#493326] hover:bg-[#3A271C] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                              >
                                <Banknote size={13} /> Disburse
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setReviewLoan(loan)}
                              className="px-2 py-1 rounded-lg border border-[#E8E1D8] bg-white hover:bg-[#FAF7F1] text-[#493326] text-xs font-semibold flex items-center gap-1"
                            >
                              <Eye size={13} /> Docs
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/loans/${loan.id}`)}
                              className="px-2 py-1 rounded-lg border border-[#E8E1D8] bg-[#FAF7F1] hover:border-[#79563F] text-[#493326] text-xs font-semibold"
                            >
                              Open
                            </button>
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
        )
      })()}

      {!loading && (() => {
        const hasSavingsActivity = savingsGrowth.some(
          (d) => Number(d.savings || 0) > 0 || Number(d.shareCapital || 0) > 0
        )
        const hasMemberActivity = memberGrowth.some((d) => Number(d.members || 0) > 0)
        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 mb-4">
            <ChartCard title="Savings Growth" subtitle="Total savings vs. share capital (KES millions)">
              {!hasSavingsActivity ? (
                <div className="h-[300px] flex items-center justify-center text-sm text-[#746C64] dark:text-ink-300 text-center px-4">
                  No savings or share capital balances posted yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={300}>
                  <AreaChart data={savingsGrowth}>
                    <defs>
                      <linearGradient id="savingsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#493326" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="#493326" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8E1D8" />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#5A524B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 12, fill: '#5A524B' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ fontSize: 12, borderColor: '#E8E1D8', backgroundColor: '#FFFFFF', color: '#292521' }} />
                    <Area type="monotone" dataKey="savings" name="Savings" stroke="#493326" strokeWidth={2} fill="url(#savingsGrad)" />
                    <Line type="monotone" dataKey="shareCapital" name="Share Capital" stroke="#79563F" strokeWidth={2} dot={false} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </ChartCard>

            <ChartCard title="Member Growth" subtitle="Cumulative registered members">
              {!hasMemberActivity ? (
                <div className="h-[300px] flex items-center justify-center text-sm text-[#746C64] dark:text-ink-300 text-center px-4">
                  No member growth activity recorded yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={300}>
                  <AreaChart data={memberGrowth}>
                    <defs>
                      <linearGradient id="memberGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#79563F" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="#79563F" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8E1D8" />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#5A524B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 12, fill: '#5A524B' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ fontSize: 12, borderColor: '#E8E1D8', backgroundColor: '#FFFFFF', color: '#292521' }} />
                    <Area type="monotone" dataKey="members" stroke="#79563F" strokeWidth={2} fill="url(#memberGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
          </div>
        )
      })()}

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
              {['pending', 'under_review', 'approved'].includes(reviewLoan.status) && (
                <Button variant="outline" onClick={() => { setRejectModalLoan(reviewLoan); setRejectReason('') }}>
                  Decline
                </Button>
              )}
              {['pending', 'under_review'].includes(reviewLoan.status) && (
                <Button icon={Check} loading={loanBusyId === reviewLoan.id} onClick={() => handleApproveLoan(reviewLoan)}>
                  Approve Application
                </Button>
              )}
              {['pending', 'under_review', 'approved'].includes(reviewLoan.status) && !reviewLoan.detailsVerified && (
                <Button icon={ShieldCheck} loading={loanBusyId === reviewLoan.id} onClick={() => handleVerifyLoanDetails(reviewLoan)}>
                  Verify ID / KRA Docs
                </Button>
              )}
              {reviewLoan.status === 'approved' && reviewLoan.detailsVerified && (
                <Button icon={Banknote} loading={loanBusyId === reviewLoan.id} onClick={() => openDisburseModal(reviewLoan)}>
                  Disburse Loan
                </Button>
              )}
            </>
          )
        }
      >
        {reviewLoan && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700">
              <div>
                <p className="text-[#5A524B] dark:text-ink-300">Applicant</p>
                <p className="font-bold text-[#292521] dark:text-ivory">{reviewLoan.member?.firstName} {reviewLoan.member?.lastName}</p>
              </div>
              <div>
                <p className="text-[#5A524B] dark:text-ink-300">Principal / Interest</p>
                <p className="font-bold text-[#292521] dark:text-ivory tabular-nums">{formatKES(reviewLoan.principalAmount)} (+{formatKES(reviewLoan.totalInterest)})</p>
              </div>
              <div>
                <p className="text-[#5A524B] dark:text-ink-300">Total Repayable</p>
                <p className="font-bold text-[#292521] dark:text-ivory tabular-nums">{formatKES(reviewLoan.totalRepayable)} ({reviewLoan.termMonths}m)</p>
              </div>
              <div>
                <p className="text-[#5A524B] dark:text-ink-300">Status</p>
                <Badge>{reviewLoan.status}</Badge>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-[#E8E1D8] dark:border-ink-700 bg-white dark:bg-ink-800 space-y-1.5">
              <p className="text-[#5A524B] dark:text-ink-300"><span className="font-semibold text-[#292521] dark:text-ivory">Purpose:</span> {reviewLoan.purpose}</p>
              {(reviewLoan.nationalId || reviewLoan.kraPin) && (
                <p className="text-[#5A524B] dark:text-ink-300 font-mono-id">
                  <span className="font-sans font-semibold text-[#292521] dark:text-ivory">Declared Identity:</span>{' '}
                  {reviewLoan.nationalId ? `National ID ${reviewLoan.nationalId}` : ''}
                  {reviewLoan.nationalId && reviewLoan.kraPin ? ' · ' : ''}
                  {reviewLoan.kraPin ? `KRA PIN ${reviewLoan.kraPin}` : ''}
                </p>
              )}
              <p className="text-[#5A524B] dark:text-ink-300">
                <span className="font-semibold text-[#292521] dark:text-ivory">Verification Status:</span>{' '}
                {reviewLoan.detailsVerified ? 'Verified by Administration' : 'Pending Document Verification'}
              </p>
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
          <label htmlFor="admin-reject-reason" className="block text-xs text-[#5A524B] dark:text-ink-300">
            Provide a clear reason for declining this loan request (minimum 10 characters). The member will see this explanation on their portal.
          </label>
          <textarea
            id="admin-reject-reason"
            required
            minLength={10}
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="e.g. Incomplete income evidence or missing business permit..."
            className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 text-[#292521] dark:text-ivory rounded-xl text-sm focus:ring-2 focus:ring-[#79563F] focus:outline-none"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setRejectModalLoan(null)}>Cancel</Button>
            <Button type="submit" size="sm" variant="danger" loading={loanBusyId === rejectModalLoan?.id}>Confirm Decline</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!disburseModalLoan}
        onClose={() => setDisburseModalLoan(null)}
        title={`Disburse Approved Loan ${disburseModalLoan?.loanNumber || ''}`}
      >
        <form onSubmit={handleDisburseLoan} className="space-y-4 text-sm">
          <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 text-xs space-y-1">
            <p className="font-bold text-[#292521] dark:text-ivory">
              {disburseModalLoan?.member?.firstName} {disburseModalLoan?.member?.lastName}{' '}
              <span className="font-mono-id font-medium">({disburseModalLoan?.member?.memberNumber})</span>
            </p>
            <p className="text-[#5A524B] dark:text-ink-300 tabular-nums">
              Amount: <strong>{formatKES(disburseModalLoan?.principalAmount || 0)}</strong> · Term: {disburseModalLoan?.termMonths} months
            </p>
          </div>
          <div>
            <label htmlFor="admin-disburse-method" className="block text-xs font-bold text-[#5A524B] dark:text-ink-300">Disbursement Method</label>
            <select
              id="admin-disburse-method"
              value={disburseForm.disbursementMethod}
              onChange={(e) => setDisburseForm((f) => ({ ...f, disbursementMethod: e.target.value }))}
              className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl text-sm mt-1 bg-white dark:bg-ink-900 text-[#292521] dark:text-ivory"
            >
              <option value="account_credit">Member Savings Account Credit</option>
              <option value="mpesa">M-Pesa B2C Payout</option>
              <option value="bank_transfer">Bank Transfer / EFT</option>
              <option value="cash">SACCO Counter Cash</option>
            </select>
          </div>
          <div>
            <label htmlFor="admin-disburse-ref" className="block text-xs font-bold text-[#5A524B] dark:text-ink-300">Disbursement Reference</label>
            <input
              id="admin-disburse-ref"
              type="text"
              value={disburseForm.disbursementReference}
              onChange={(e) => setDisburseForm((f) => ({ ...f, disbursementReference: e.target.value }))}
              placeholder="e.g. DISB-20261211"
              className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl text-sm mt-1 font-mono-id bg-white dark:bg-ink-900 text-[#292521] dark:text-ivory"
            />
          </div>
          <div>
            <label htmlFor="admin-disburse-notes" className="block text-xs font-bold text-[#5A524B] dark:text-ink-300">Optional Notes</label>
            <textarea
              id="admin-disburse-notes"
              rows={2}
              value={disburseForm.notes}
              onChange={(e) => setDisburseForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Optional disbursement remarks..."
              className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl text-sm mt-1 bg-white dark:bg-ink-900 text-[#292521] dark:text-ivory"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setDisburseModalLoan(null)}>Cancel</Button>
            <Button type="submit" size="sm" icon={Banknote} loading={loanBusyId === disburseModalLoan?.id}>Confirm Disbursement</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default Dashboard

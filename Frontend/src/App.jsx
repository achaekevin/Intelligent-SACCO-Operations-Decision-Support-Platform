import { useEffect } from 'react'
import { Routes, Route, useNavigate } from 'react-router-dom'
import { useSelector, useDispatch } from 'react-redux'
import { MotionConfig } from 'framer-motion'
import { ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import ProtectedRoute from './routes/ProtectedRoute'
import { ROLES, ROUTE_ACCESS } from './constants/roles'
import NetworkStatusBanner from './components/errors/NetworkStatusBanner'
import StatusErrorPage from './pages/errors/StatusErrorPage'
import { installGlobalAxiosInterceptors, setAppNavigator } from './services/api'
import { logout } from './redux/slices/authSlice'

// Layouts
import AuthLayout from './layouts/AuthLayout'
import DashboardLayout from './layouts/DashboardLayout'
import MemberLayout from './layouts/MemberLayout'

// Auth pages
import Login from './pages/auth/AnimatedLogin'
import MemberRegister from './pages/auth/MemberRegister'
import ForgotPassword from './pages/auth/ForgotPassword'
import ResetPassword from './pages/auth/ResetPassword'
import VerifyEmail from './pages/auth/VerifyEmail'
import ChangePassword from './pages/auth/ChangePassword'

// Dashboard
import Dashboard from './pages/dashboard/Dashboard'

// Members
import MemberList from './pages/members/MemberList'
import RegisterMember from './pages/members/RegisterMember'
import ViewMember from './pages/members/ViewMember'
import EditMember from './pages/members/EditMember'
import MemberSearch from './pages/members/MemberSearch'

// Branches
import BranchList from './pages/branches/BranchList'
import CreateBranch from './pages/branches/CreateBranch'
import EditBranch from './pages/branches/EditBranch'
import BranchDetails from './pages/branches/BranchDetails'

// Savings
import SavingsAccounts from './pages/savings/SavingsAccounts'
import AccountDetails from './pages/savings/AccountDetails'
import Deposits from './pages/savings/Deposits'
import Withdrawals from './pages/savings/Withdrawals'
import FixedDeposits from './pages/savings/FixedDeposits'
import ShareCapital from './pages/savings/ShareCapital'
import DepositManagement from './pages/savings/DepositManagement'
import FundTransfer from './pages/savings/FundTransfer'

// Loans
import LoanList from './pages/loans/LoanList'
import LoanApplication from './pages/loans/LoanApplication'
import LoanDetail from './pages/loans/LoanDetail'
import GuarantorList from './pages/loans/GuarantorList'
import LoanRepayment from './pages/loans/LoanRepayment'

// Transactions
import TransactionList from './pages/transactions/TransactionList'

// Accounting
import ChartOfAccounts from './pages/accounting/ChartOfAccounts'
import Journals from './pages/accounting/Journals'
import Ledgers from './pages/accounting/Ledgers'
import IncomeExpenses from './pages/accounting/IncomeExpenses'
import TrialBalance from './pages/accounting/TrialBalance'
import ProfitAndLoss from './pages/accounting/ProfitAndLoss'
import BalanceSheet from './pages/accounting/BalanceSheet'
import ReconciliationsPage from './pages/accounting/ReconciliationsPage'
import FinancialPeriodsPage from './pages/accounting/FinancialPeriodsPage'
import InterestVerificationPage from './pages/accounting/InterestVerificationPage'

// Admin & Operations Governance
import UsersAndRoles from './pages/admin/UsersAndRoles'
import BackupsPage from './pages/admin/BackupsPage'
import ComplaintsDesk from './pages/operations/ComplaintsDesk'
import DividendsManagement from './pages/operations/DividendsManagement'
import EmployerCheckoff from './pages/operations/EmployerCheckoff'
import StandingOrdersPage from './pages/operations/StandingOrdersPage'

// Reports
import ReportsHub from './pages/reports/ReportsHub'

// Notifications
import Notifications from './pages/notifications/Notifications'

// Audit
import AuditLogs from './pages/audit/AuditLogs'

// Settings
import GeneralSettings from './pages/settings/GeneralSettings'
import LoanSettings from './pages/settings/LoanSettings'
import SavingsSettings from './pages/settings/SavingsSettings'
import InterestRates from './pages/settings/InterestRates'
import BranchSettings from './pages/settings/BranchSettings'
import NotificationSettings from './pages/settings/NotificationSettings'

// Profile
import Profile from './pages/profile/Profile'

// Member portal
import MemberOverview from './pages/member-portal/MemberOverview'
import MemberSavings from './pages/member-portal/MemberSavings'
import MemberLoans from './pages/member-portal/MemberLoans'
import MemberTransactions from './pages/member-portal/MemberTransactions'
import MemberStatements from './pages/member-portal/MemberStatements'
import MemberProducts from './pages/member-portal/MemberProducts'
import MemberSupport from './pages/member-portal/MemberSupport'
import MemberErrorPage from './pages/member-portal/MemberErrorPage'

// Public pages
import LandingPage from './pages/public/LandingPage'
import LandingSectionPage from './pages/public/LandingSectionPage'
import LegalPage from './pages/public/LegalPage'

// Misc
import NotFound from './pages/NotFound'
import Unauthorized from './pages/Unauthorized'

import LoanEligibilityEvaluator from './pages/enterprise/LoanEligibilityEvaluator'
import WorkflowManager from './pages/enterprise/WorkflowManager'
import RuleEngineManager from './pages/enterprise/RuleEngineManager'
import DigitalDocumentCenter from './pages/enterprise/DigitalDocumentCenter'
import FinancialHealthPage from './pages/enterprise/FinancialHealthPage'
import SmartAlertsCenter from './pages/enterprise/SmartAlertsCenter'
import FraudMonitoringPage from './pages/enterprise/FraudMonitoringPage'
import CentralApprovalPage from './pages/enterprise/CentralApprovalPage'
import DynamicProductBuilderPage from './pages/enterprise/DynamicProductBuilderPage'
import ProcessAutomationPage from './pages/enterprise/ProcessAutomationPage'
import InternalMessagingPage from './pages/enterprise/InternalMessagingPage'
import AnalyticsCenterPage from './pages/enterprise/AnalyticsCenterPage'

function App() {
  const navigate = useNavigate()
  const dispatch = useDispatch()
  const { theme } = useSelector((s) => s.ui || {})

  useEffect(() => {
    installGlobalAxiosInterceptors()
    setAppNavigator(navigate)
    return () => setAppNavigator(null)
  }, [navigate])

  useEffect(() => {
    const syncLogoutAcrossTabs = (event) => {
      if (event.key === 'accessToken' && !event.newValue) {
        dispatch(logout())
        navigate('/login', { replace: true })
      }
    }
    window.addEventListener('storage', syncLogoutAcrossTabs)
    return () => window.removeEventListener('storage', syncLogoutAcrossTabs)
  }, [dispatch, navigate])

  return (
    <MotionConfig reducedMotion="user">
      <Routes>
      {/* Auth */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<Login />} />
        <Route path="/join-member" element={<MemberRegister />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
      </Route>

      {/* Staff dashboard */}
      <Route
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />

        {/* Enterprise Suite Features */}
        <Route path="/enterprise/eligibility" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseLoan}><LoanEligibilityEvaluator /></ProtectedRoute>} />
        <Route path="/enterprise/workflows" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseApprovals}><WorkflowManager /></ProtectedRoute>} />
        <Route path="/enterprise/rules" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseAdmin}><RuleEngineManager /></ProtectedRoute>} />
        <Route path="/enterprise/documents" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseDocs}><DigitalDocumentCenter /></ProtectedRoute>} />
        <Route path="/enterprise/financial-health" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseFinance}><FinancialHealthPage /></ProtectedRoute>} />
        <Route path="/enterprise/smart-alerts" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseApprovals}><SmartAlertsCenter /></ProtectedRoute>} />
        <Route path="/enterprise/fraud-monitoring" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseApprovals}><FraudMonitoringPage /></ProtectedRoute>} />
        <Route path="/enterprise/approvals" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseApprovals}><CentralApprovalPage /></ProtectedRoute>} />
        <Route path="/enterprise/product-builder" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseAdmin}><DynamicProductBuilderPage /></ProtectedRoute>} />
        <Route path="/enterprise/automation" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseAdmin}><ProcessAutomationPage /></ProtectedRoute>} />
        <Route path="/enterprise/messaging" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseMessages}><InternalMessagingPage /></ProtectedRoute>} />
        <Route path="/enterprise/analytics" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseFinance}><AnalyticsCenterPage /></ProtectedRoute>} />

        <Route path="/members" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.members}><MemberList /></ProtectedRoute>} />
        <Route path="/members/search" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.members}><MemberSearch /></ProtectedRoute>} />
        <Route path="/members/register" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.members}><RegisterMember /></ProtectedRoute>} />
        <Route path="/members/:id" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.members}><ViewMember /></ProtectedRoute>} />
        <Route path="/members/:id/edit" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.members}><EditMember /></ProtectedRoute>} />
        <Route path="/members/:id/statement" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.members}><MemberStatements /></ProtectedRoute>} />

        <Route path="/branches" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.branches}><BranchList /></ProtectedRoute>} />
        <Route path="/branches/create" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.branches}><CreateBranch /></ProtectedRoute>} />
        <Route path="/branches/:id" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.branches}><BranchDetails /></ProtectedRoute>} />
        <Route path="/branches/:id/edit" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.branches}><EditBranch /></ProtectedRoute>} />

        <Route path="/savings" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.savings}><SavingsAccounts /></ProtectedRoute>} />
        <Route path="/savings/deposit" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.savingsCounter}><DepositManagement /></ProtectedRoute>} />
        <Route path="/savings/transfer" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.savingsCounter}><FundTransfer /></ProtectedRoute>} />
        <Route path="/savings/accounts/:id" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.savings}><AccountDetails /></ProtectedRoute>} />
        <Route path="/savings/deposits" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.savingsCounter}><Deposits /></ProtectedRoute>} />
        <Route path="/savings/withdrawals" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.savingsCounter}><Withdrawals /></ProtectedRoute>} />
        <Route path="/savings/fixed-deposits" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.savings}><FixedDeposits /></ProtectedRoute>} />
        <Route path="/savings/share-capital" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.savings}><ShareCapital /></ProtectedRoute>} />

        <Route path="/loans" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.loans}><LoanList /></ProtectedRoute>} />
        <Route path="/loans/apply" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.loanCreate}><LoanApplication /></ProtectedRoute>} />
        <Route path="/loans/repayment" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.loanFinancials}><LoanRepayment /></ProtectedRoute>} />
        <Route path="/loans/guarantors" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.loanCreate}><GuarantorList /></ProtectedRoute>} />
        <Route path="/loans/:id" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.loans}><LoanDetail /></ProtectedRoute>} />

        <Route path="/transactions" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.transactions}><TransactionList /></ProtectedRoute>} />

        <Route path="/accounting" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><ChartOfAccounts /></ProtectedRoute>} />
        <Route path="/accounting/journals" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><Journals /></ProtectedRoute>} />
        <Route path="/accounting/ledgers" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><Ledgers /></ProtectedRoute>} />
        <Route path="/accounting/income-expenses" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><IncomeExpenses /></ProtectedRoute>} />
        <Route path="/accounting/reconciliations" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><ReconciliationsPage /></ProtectedRoute>} />
        <Route path="/accounting/periods" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><FinancialPeriodsPage /></ProtectedRoute>} />
        <Route path="/accounting/interest-verification" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><InterestVerificationPage /></ProtectedRoute>} />
        <Route path="/accounting/trial-balance" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><TrialBalance /></ProtectedRoute>} />
        <Route path="/accounting/profit-and-loss" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><ProfitAndLoss /></ProtectedRoute>} />
        <Route path="/accounting/balance-sheet" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><BalanceSheet /></ProtectedRoute>} />

        <Route path="/users" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.staffAdmin}><UsersAndRoles /></ProtectedRoute>} />
        <Route path="/admin/backups" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.staffAdmin}><BackupsPage /></ProtectedRoute>} />
        <Route path="/operations/complaints" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.managerOps}><ComplaintsDesk /></ProtectedRoute>} />
        <Route path="/operations/dividends" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseFinance}><DividendsManagement /></ProtectedRoute>} />
        <Route path="/operations/checkoff" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.accounting}><EmployerCheckoff /></ProtectedRoute>} />
        <Route path="/operations/standing-orders" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.enterpriseFinance}><StandingOrdersPage staffMode /></ProtectedRoute>} />

        <Route path="/reports" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.reports}><ReportsHub /></ProtectedRoute>} />

        <Route path="/notifications" element={<Notifications />} />

        <Route path="/audit" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.audit}><AuditLogs /></ProtectedRoute>} />

        <Route path="/settings" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.settings}><GeneralSettings /></ProtectedRoute>} />
        <Route path="/settings/loans" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.settings}><LoanSettings /></ProtectedRoute>} />
        <Route path="/settings/savings" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.settings}><SavingsSettings /></ProtectedRoute>} />
        <Route path="/settings/interest-rates" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.settings}><InterestRates /></ProtectedRoute>} />
        <Route path="/settings/branches" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.settings}><BranchSettings /></ProtectedRoute>} />
        <Route path="/settings/notifications" element={<ProtectedRoute allowedRoles={ROUTE_ACCESS.settings}><NotificationSettings /></ProtectedRoute>} />

        <Route path="/profile" element={<Profile />} />
        <Route path="/profile/change-password" element={<ChangePassword />} />
      </Route>

      {/* Member portal */}
      <Route
        element={
          <ProtectedRoute allowedRoles={[ROLES.MEMBER]}>
            <MemberLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/portal" element={<MemberOverview />} />
        <Route path="/portal/savings" element={<MemberSavings />} />
        <Route path="/portal/loans" element={<MemberLoans />} />
        <Route path="/portal/products" element={<MemberProducts />} />
        <Route path="/portal/standing-orders" element={<StandingOrdersPage />} />
        <Route path="/portal/transactions" element={<MemberTransactions />} />
        <Route path="/portal/statements" element={<MemberStatements />} />
        <Route path="/portal/support" element={<MemberSupport />} />
        <Route path="/portal/notifications" element={<Notifications />} />
        <Route path="/portal/profile" element={<Profile />} />
        <Route path="/portal/change-password" element={<ChangePassword />} />
        <Route path="/portal/offline" element={<MemberErrorPage forcedStatus="network" />} />
        <Route path="/portal/error/:status" element={<MemberErrorPage />} />
        <Route path="/portal/*" element={<MemberErrorPage forcedStatus="404" />} />
      </Route>

      <Route path="/" element={<LandingPage />} />
      <Route path="/features" element={<LandingSectionPage section="features" />} />
      <Route path="/invest" element={<LandingSectionPage section="invest" />} />
      <Route path="/benefits" element={<LandingSectionPage section="benefits" />} />
      <Route path="/workflow" element={<LandingSectionPage section="workflow" />} />
      <Route path="/requirements" element={<LandingSectionPage section="requirements" />} />
      <Route path="/statistics" element={<LandingSectionPage section="statistics" />} />
      <Route path="/support" element={<LandingSectionPage section="support" />} />
      <Route path="/faqs" element={<LandingSectionPage section="faqs" />} />
      <Route path="/about" element={<LandingSectionPage section="about" />} />
      <Route path="/privacy" element={<LegalPage type="privacy" />} />
      <Route path="/terms" element={<LegalPage type="terms" />} />
      <Route path="/unauthorized" element={<Unauthorized />} />
      <Route path="/offline" element={<StatusErrorPage forcedStatus="network" />} />
      <Route path="/error/:status" element={<StatusErrorPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
    <NetworkStatusBanner />
    <ToastContainer position="top-right" autoClose={3500} theme={theme || 'light'} />
    </MotionConfig>
  )
}

export default App

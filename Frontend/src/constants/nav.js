import {
  LayoutDashboard, Users, Landmark, Banknote, HandCoins, ShieldCheck,
  ArrowLeftRight, Calculator, FileBarChart, Bell, ScrollText, Settings, UserCircle,
  BookOpen, Scale, CalendarClock, Receipt, Database, MessageSquareWarning, Package, HelpCircle,
  Coins, UploadCloud, Repeat,
} from 'lucide-react'
import { ROLES } from './roles'

export const NAV_ITEMS = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, key: 'dashboard' },

  // Manager & Admin Governance
  { label: 'Approvals Desk', path: '/enterprise/approvals', icon: ShieldCheck, key: 'managerOps' },
  { label: 'Complaints', path: '/operations/complaints', icon: MessageSquareWarning, key: 'managerOps' },

  // Members & Loans
  { label: 'Members', path: '/members', icon: Users, key: 'members' },
  { label: 'Loans', path: '/loans', icon: HandCoins, key: 'loans' },
  { label: 'Loan Eligibility', path: '/enterprise/eligibility', icon: Calculator, key: 'enterpriseLoan' },
  { label: 'Guarantors', path: '/loans/guarantors', icon: ShieldCheck, key: 'loanCreate' },
  { label: 'Loan Repayments', path: '/loans/repayment', icon: Banknote, key: 'loanFinancials' },

  // Savings & Cash Operations
  { label: 'Savings Accounts', path: '/savings', icon: Banknote, key: 'savings' },
  { label: 'Share Capital', path: '/savings/share-capital', icon: Coins, key: 'savings' },
  { label: 'Deposits', path: '/savings/deposits', icon: Banknote, key: 'savingsCounter' },
  { label: 'Withdrawals', path: '/savings/withdrawals', icon: Receipt, key: 'savingsCounter' },
  { label: 'Transactions', path: '/transactions', icon: ArrowLeftRight, key: 'transactions' },

  // Accountant Accounting Suite
  { label: 'Chart of Accounts', path: '/accounting', icon: BookOpen, key: 'accounting' },
  { label: 'Journals & Reversals', path: '/accounting/journals', icon: ScrollText, key: 'accounting' },
  { label: 'General Ledger', path: '/accounting/ledgers', icon: BookOpen, key: 'accounting' },
  { label: 'Income & Expenses', path: '/accounting/income-expenses', icon: Calculator, key: 'accounting' },
  { label: 'Reconciliations', path: '/accounting/reconciliations', icon: Scale, key: 'accounting' },
  { label: 'Financial Periods', path: '/accounting/periods', icon: CalendarClock, key: 'accounting' },
  { label: 'Interest Verification', path: '/accounting/interest-verification', icon: Calculator, key: 'accounting' },
  { label: 'Trial Balance', path: '/accounting/trial-balance', icon: Scale, key: 'accounting' },
  { label: 'Profit & Loss', path: '/accounting/profit-and-loss', icon: FileBarChart, key: 'accounting' },
  { label: 'Balance Sheet', path: '/accounting/balance-sheet', icon: FileBarChart, key: 'accounting' },
  { label: 'Dividends', path: '/operations/dividends', icon: Coins, key: 'enterpriseFinance' },
  { label: 'Payroll Check-Off', path: '/operations/checkoff', icon: UploadCloud, key: 'accounting' },
  { label: 'Standing Orders', path: '/operations/standing-orders', icon: Repeat, key: 'enterpriseFinance' },

  // Admin Platform Control
  { label: 'Staff & Roles', path: '/users', icon: Users, key: 'staffAdmin' },
  { label: 'Branches', path: '/branches', icon: Landmark, key: 'branches' },
  { label: 'Backups & Recovery', path: '/admin/backups', icon: Database, key: 'staffAdmin' },
  { label: 'Audit & Security', path: '/audit', icon: ScrollText, key: 'audit' },
  { label: 'Settings & Products', path: '/settings', icon: Settings, key: 'settings' },

  // Reports & Shared
  { label: 'Reports', path: '/reports', icon: FileBarChart, key: 'reports' },
  { label: 'Notifications', path: '/notifications', icon: Bell, key: 'notifications' },
  { label: 'Profile', path: '/profile', icon: UserCircle, key: 'profile' },
]

export const MEMBER_NAV_ITEMS = [
  { label: 'Overview', path: '/portal', icon: LayoutDashboard },
  { label: 'My Savings', path: '/portal/savings', icon: Banknote },
  { label: 'My Loans', path: '/portal/loans', icon: HandCoins },
  { label: 'Products & Dividends', path: '/portal/products', icon: Package },
  { label: 'Transactions', path: '/portal/transactions', icon: ArrowLeftRight },
  { label: 'Statements', path: '/portal/statements', icon: FileBarChart },
  { label: 'Support & Complaints', path: '/portal/support', icon: HelpCircle },
  { label: 'Notifications', path: '/portal/notifications', icon: Bell },
  { label: 'Profile', path: '/portal/profile', icon: UserCircle },
  { label: 'Standing Orders', path: '/portal/standing-orders', icon: Repeat },
]

export { ROLES }

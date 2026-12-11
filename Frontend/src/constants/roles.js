export const ROLES = {
  SACCO_ADMIN: 'sacco_admin',
  MANAGER: 'manager',
  LOAN_OFFICER: 'loan_officer',
  ACCOUNTANT: 'accountant',
  MEMBER: 'member',
}

export const ADMIN_ROLE_VARIANTS = ['sacco_admin', 'admin', 'system_admin', 'super_admin', 'SYSTEM_ADMIN', 'ADMIN']
export const MANAGER_ROLE_VARIANTS = [ROLES.MANAGER, 'branch_manager']
export const ACCOUNTANT_ROLE_VARIANTS = [ROLES.ACCOUNTANT, 'finance_manager']
export const LOAN_OFFICER_ROLE_VARIANTS = [ROLES.LOAN_OFFICER, 'credit_officer']

export const ROLE_LABELS = {
  [ROLES.SACCO_ADMIN]: 'SACCO Administrator',
  [ROLES.MANAGER]: 'Manager',
  branch_manager: 'Manager',
  [ROLES.LOAN_OFFICER]: 'Loan Officer',
  [ROLES.ACCOUNTANT]: 'Accountant',
  finance_manager: 'Accountant',
  [ROLES.MEMBER]: 'Member',
}

// Roles allowed to use the staff dashboard
export const STAFF_ROLES = [
  ...ADMIN_ROLE_VARIANTS,
  ...MANAGER_ROLE_VARIANTS,
  ...LOAN_OFFICER_ROLE_VARIANTS,
  ...ACCOUNTANT_ROLE_VARIANTS,
]

// Per-route role gating enforcing strict separation of duties
export const ROUTE_ACCESS = {
  dashboard: STAFF_ROLES,
  staffAdmin: ADMIN_ROLE_VARIANTS,
  branches: ADMIN_ROLE_VARIANTS,
  audit: ADMIN_ROLE_VARIANTS,
  settings: ADMIN_ROLE_VARIANTS,
  managerOps: [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS],
  members: [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS, ...LOAN_OFFICER_ROLE_VARIANTS],
  loans: [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS, ...LOAN_OFFICER_ROLE_VARIANTS, ...ACCOUNTANT_ROLE_VARIANTS],
  loanCreate: [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS, ...LOAN_OFFICER_ROLE_VARIANTS],
  loanFinancials: ACCOUNTANT_ROLE_VARIANTS,
  loanDisburse: [...ACCOUNTANT_ROLE_VARIANTS, ...ADMIN_ROLE_VARIANTS],
  savings: [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS, ...ACCOUNTANT_ROLE_VARIANTS],
  savingsCounter: ACCOUNTANT_ROLE_VARIANTS,
  transactions: [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS, ...ACCOUNTANT_ROLE_VARIANTS],
  accounting: [...ACCOUNTANT_ROLE_VARIANTS, ...ADMIN_ROLE_VARIANTS],
  reports: STAFF_ROLES,
  notifications: STAFF_ROLES,
  enterpriseAdmin: ADMIN_ROLE_VARIANTS,
  enterpriseApprovals: [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS],
  enterpriseFinance: [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS, ...ACCOUNTANT_ROLE_VARIANTS],
  enterpriseLoan: [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS, ...LOAN_OFFICER_ROLE_VARIANTS],
  enterpriseDocs: STAFF_ROLES,
  enterpriseMessages: STAFF_ROLES,
  profile: STAFF_ROLES,
}

const PREFIX_ROUTE_RULES = [
  { prefix: '/portal', roles: [ROLES.MEMBER] },
  { prefix: '/users', roles: ROUTE_ACCESS.staffAdmin },
  { prefix: '/branches', roles: ROUTE_ACCESS.branches },
  { prefix: '/admin', roles: ROUTE_ACCESS.staffAdmin },
  { prefix: '/audit', roles: ROUTE_ACCESS.audit },
  { prefix: '/settings', roles: ROUTE_ACCESS.settings },
  { prefix: '/operations/complaints', roles: ROUTE_ACCESS.managerOps },
  { prefix: '/operations/checkoff', roles: ROUTE_ACCESS.accounting },
  { prefix: '/operations/dividends', roles: ROUTE_ACCESS.enterpriseFinance },
  { prefix: '/operations/standing-orders', roles: ROUTE_ACCESS.enterpriseFinance },
  { prefix: '/enterprise/eligibility', roles: ROUTE_ACCESS.enterpriseLoan },
  { prefix: '/enterprise/workflows', roles: ROUTE_ACCESS.enterpriseApprovals },
  { prefix: '/enterprise/smart-alerts', roles: ROUTE_ACCESS.enterpriseApprovals },
  { prefix: '/enterprise/fraud-monitoring', roles: ROUTE_ACCESS.enterpriseApprovals },
  { prefix: '/enterprise/approvals', roles: ROUTE_ACCESS.enterpriseApprovals },
  { prefix: '/enterprise/rules', roles: ROUTE_ACCESS.enterpriseAdmin },
  { prefix: '/enterprise/product-builder', roles: ROUTE_ACCESS.enterpriseAdmin },
  { prefix: '/enterprise/automation', roles: ROUTE_ACCESS.enterpriseAdmin },
  { prefix: '/enterprise/financial-health', roles: ROUTE_ACCESS.enterpriseFinance },
  { prefix: '/enterprise/analytics', roles: ROUTE_ACCESS.enterpriseFinance },
  { prefix: '/enterprise/documents', roles: ROUTE_ACCESS.enterpriseDocs },
  { prefix: '/enterprise/messaging', roles: ROUTE_ACCESS.enterpriseMessages },
  { prefix: '/accounting', roles: ROUTE_ACCESS.accounting },
  { prefix: '/members', roles: ROUTE_ACCESS.members },
  { prefix: '/savings/deposit', roles: ROUTE_ACCESS.savingsCounter },
  { prefix: '/savings/withdrawals', roles: ROUTE_ACCESS.savingsCounter },
  { prefix: '/savings/transfer', roles: ROUTE_ACCESS.savingsCounter },
  { prefix: '/savings', roles: ROUTE_ACCESS.savings },
  { prefix: '/loans/repayment', roles: ROUTE_ACCESS.loanFinancials },
  { prefix: '/loans/apply', roles: ROUTE_ACCESS.loanCreate },
  { prefix: '/loans/guarantors', roles: ROUTE_ACCESS.loanCreate },
  { prefix: '/loans', roles: ROUTE_ACCESS.loans },
  { prefix: '/transactions', roles: ROUTE_ACCESS.transactions },
  { prefix: '/reports', roles: ROUTE_ACCESS.reports },
  { prefix: '/notifications', roles: STAFF_ROLES },
  { prefix: '/profile', roles: STAFF_ROLES },
  { prefix: '/dashboard', roles: STAFF_ROLES },
]

export const isAdminRole = (role) =>
  ADMIN_ROLE_VARIANTS.map((r) => r.toLowerCase()).includes(String(role || '').toLowerCase())

export const isMemberRole = (role) =>
  String(role || '').toLowerCase() === ROLES.MEMBER

export const isStaffRole = (role) =>
  STAFF_ROLES.map((r) => r.toLowerCase()).includes(String(role || '').toLowerCase())

export const canApproveLoans = (role) =>
  [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS]
    .map((r) => r.toLowerCase())
    .includes(String(role || '').toLowerCase())

export const canAppraiseLoans = (role) =>
  [...ADMIN_ROLE_VARIANTS, ...MANAGER_ROLE_VARIANTS, ...LOAN_OFFICER_ROLE_VARIANTS]
    .map((r) => r.toLowerCase())
    .includes(String(role || '').toLowerCase())

export const canDisburseLoans = (role) =>
  [...ADMIN_ROLE_VARIANTS, ...ACCOUNTANT_ROLE_VARIANTS]
    .map((r) => r.toLowerCase())
    .includes(String(role || '').toLowerCase())

export const getDefaultHomeRoute = (role) => {
  if (isMemberRole(role)) return '/portal'
  if (isStaffRole(role)) return '/dashboard'
  return '/unauthorized'
}

export const canRoleAccessPath = (role, pathname) => {
  const normRole = String(role || '').toLowerCase()
  if (!normRole || !pathname) return false
  const cleanPath = String(pathname).split('?')[0]
  const match = PREFIX_ROUTE_RULES.find(
    (rule) => cleanPath === rule.prefix || cleanPath.startsWith(`${rule.prefix}/`)
  )
  if (!match) return false
  return match.roles.map((r) => r.toLowerCase()).includes(normRole)
}

export const resolvePostLoginRoute = (role, fromPathname) => {
  if (fromPathname && canRoleAccessPath(role, fromPathname)) {
    return fromPathname
  }
  return getDefaultHomeRoute(role)
}

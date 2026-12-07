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

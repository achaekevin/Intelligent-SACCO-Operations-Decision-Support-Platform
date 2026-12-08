import { Outlet, useLocation, Navigate } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import ImaraLogo from '../components/common/ImaraLogo'
import { getDefaultHomeRoute } from '../constants/roles'

const AuthLayout = () => {
  const { theme } = useSelector((s) => s.ui)
  const { isAuthenticated, user } = useSelector((s) => s.auth)
  const location = useLocation()
  const normalizedPath = location.pathname.replace(/\/+$/, '') || '/'

  if (isAuthenticated && user && ['/login', '/join-member'].includes(normalizedPath)) {
    return <Navigate to={getDefaultHomeRoute(user.role)} replace />
  }
  const isFullScreenPage = [
    '/',
    '/login',
    '/join-member',
    '/verify-email',
  ].includes(normalizedPath)

  // Full-screen layout for login, signup, and verification pages
  if (isFullScreenPage) {
    return (
      <div className={theme === 'dark' ? 'dark' : ''}>
        <div className="min-h-screen flex flex-col">
          <div className="flex-1">
            <Outlet />
          </div>
        </div>
        <ToastContainer position="top-right" autoClose={3500} theme={theme} />
      </div>
    )
  }

  // Traditional split layout for password recovery / reset pages
  return (
    <div className={theme === 'dark' ? 'dark' : ''}>
      <div className="min-h-screen grid lg:grid-cols-2 bg-[#F8F6F2] dark:bg-ink-900">
        <div className="hidden lg:flex flex-col justify-between bg-[#493326] text-[#FAF7F1] p-10">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#FAF7F1] flex items-center justify-center">
              <ImaraLogo size={24} variant="editorial" />
            </div>
            <span className="font-display font-bold text-xl text-white">Imara SACCO</span>
          </div>

          <div className="max-w-md">
            <h2 className="font-display text-3xl font-bold leading-tight text-white">
              Account Access &amp; Recovery
            </h2>
            <p className="text-[#FAF7F1]/90 mt-3 text-sm leading-relaxed">
              Manage member records, savings accounts, loan schedules, and branch ledgers from one unified portal.
            </p>
            <dl className="mt-8 space-y-3 border-t border-[#D7BE9D]/30 pt-5 text-sm">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#D7BE9D] font-medium">Member Registry</dt>
                <dd className="text-[#FAF7F1]">KYC &amp; contribution records</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#D7BE9D] font-medium">Credit Ledger</dt>
                <dd className="text-[#FAF7F1]">Loan applications &amp; repayments</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#D7BE9D] font-medium">Access Control</dt>
                <dd className="text-[#FAF7F1]">Role-scoped permissions &amp; audit trail</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="flex flex-col min-h-screen lg:min-h-0">
          <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
            <div className="w-full max-w-sm">
              <Outlet />
            </div>
          </div>
        </div>
      </div>
      <ToastContainer position="top-right" autoClose={3500} theme={theme} />
    </div>
  )
}

export default AuthLayout

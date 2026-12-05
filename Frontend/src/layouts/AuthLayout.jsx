import { Outlet, useLocation } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import { ShieldCheck, TrendingUp, Users } from 'lucide-react'
import ImaraLogo from '../components/common/ImaraLogo'

const AuthLayout = () => {
  const { theme } = useSelector((s) => s.ui)
  const location = useLocation()
  const normalizedPath = location.pathname.replace(/\/+$/, '') || '/'
  const isFullScreenPage = [
    '/',
    '/login',
    '/register',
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
        <div className="hidden lg:flex flex-col justify-between bg-brand-gradient text-[#FAF7F1] p-10 relative overflow-hidden">
          <div className="absolute inset-0 bg-[#493326]/55" />

          <div className="relative flex items-center gap-2 animate-fade-in-up">
            <div className="w-10 h-10 rounded-lg bg-[#FAF7F1] flex items-center justify-center">
              <ImaraLogo size={24} variant="editorial" />
            </div>
            <span className="font-display font-bold text-xl text-white">Imara SACCO</span>
          </div>

          <div className="relative">
            <h2 className="font-display text-3xl font-bold leading-tight max-w-md text-white animate-fade-in-up delay-100">
              Cooperative banking, run with clarity and trust.
            </h2>
            <p className="text-[#FAF7F1]/90 mt-4 max-w-md text-sm leading-relaxed animate-fade-in-up delay-150">
              Manage members, savings, loans and branches from one secure dashboard built for Kenyan SACCOs.
            </p>
            <div className="grid grid-cols-3 gap-4 mt-8 max-w-md">
              <div className="flex flex-col gap-2 group p-3 rounded-lg bg-[#493326]/65 border border-[#D7BE9D]/30 animate-fade-in-up delay-200">
                <Users size={20} className="text-[#D7BE9D]" />
                <span className="text-xs text-[#FAF7F1]">Member<br />management</span>
              </div>
              <div className="flex flex-col gap-2 group p-3 rounded-lg bg-[#493326]/65 border border-[#D7BE9D]/30 animate-fade-in-up delay-300">
                <TrendingUp size={20} className="text-[#D7BE9D]" />
                <span className="text-xs text-[#FAF7F1]">Savings &amp;<br />loan tracking</span>
              </div>
              <div className="flex flex-col gap-2 group p-3 rounded-lg bg-[#493326]/65 border border-[#D7BE9D]/30 animate-fade-in-up delay-400">
                <ShieldCheck size={20} className="text-[#D7BE9D]" />
                <span className="text-xs text-[#FAF7F1]">Role-based<br />access</span>
              </div>
            </div>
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

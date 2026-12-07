import { Outlet, NavLink } from 'react-router-dom'
import { useSelector, useDispatch } from 'react-redux'
import { ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import { Sun, Moon, LogOut } from 'lucide-react'
import { MEMBER_NAV_ITEMS } from '../constants/nav'
import { toggleTheme } from '../redux/slices/uiSlice'
import { useAuth } from '../hooks/useAuth'
import { useSessionTimeout } from '../hooks/useSessionTimeout'
import { classNames, initials } from '../utils/format'
import { useNavigate } from 'react-router-dom'
import ImaraLogo from '../components/common/ImaraLogo'

const MemberLayout = () => {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const { theme } = useSelector((s) => s.ui)
  const { user, logout } = useAuth()
  useSessionTimeout()

  return (
    <div className={theme === 'dark' ? 'dark' : ''}>
      <div className="min-h-screen bg-[#F8F6F2] dark:bg-ink-900 flex flex-col">
        <header className="sticky top-0 z-20 bg-white dark:bg-ink-800 border-b border-[#E8E1D8] dark:border-ink-700">
          <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8] flex items-center justify-center">
                <ImaraLogo size={20} variant="editorial" />
              </div>
              <span className="font-display font-bold text-[#292521] dark:text-ivory">Imara SACCO</span>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => dispatch(toggleTheme())} className="p-2 rounded-lg text-[#746C64] dark:text-ink-200 hover:bg-[#FAF7F1] dark:hover:bg-ink-700">
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </button>
              <div className="w-8 h-8 rounded-full bg-[#493326] text-[#FAF7F1] flex items-center justify-center text-xs font-semibold">
                {initials(user?.name || 'M')}
              </div>
              <button onClick={() => { logout(); navigate('/login') }} className="p-2 rounded-lg text-danger hover:bg-danger-light dark:hover:bg-ink-700" aria-label="Logout">
                <LogOut size={18} />
              </button>
            </div>
          </div>
          <nav className="max-w-5xl mx-auto px-4 flex gap-1 overflow-x-auto scrollbar-none">
            {MEMBER_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/portal'}
                className={({ isActive }) =>
                  classNames(
                    'flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors',
                    isActive
                      ? 'border-[#493326] text-[#493326] dark:text-[#D7BE9D] dark:border-[#D7BE9D]'
                      : 'border-transparent text-[#746C64] dark:text-ink-300 hover:text-[#292521] dark:hover:text-ink-100'
                  )
                }
              >
                <item.icon size={15} /> {item.label}
              </NavLink>
            ))}
          </nav>
        </header>
        <main className="flex-1 max-w-5xl mx-auto px-4 py-6 w-full">
          <Outlet />
        </main>
      </div>
      <ToastContainer position="top-right" autoClose={3500} theme={theme} />
    </div>
  )
}

export default MemberLayout

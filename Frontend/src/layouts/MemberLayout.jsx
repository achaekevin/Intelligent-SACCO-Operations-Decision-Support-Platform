import { useState, useRef, useEffect, useCallback } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useSelector, useDispatch } from 'react-redux'
import {
  Menu, X, Sun, Moon, Bell, LogOut, User, HelpCircle,
  ChevronsLeft, ChevronsRight,
} from 'lucide-react'
import { MEMBER_NAV_ITEMS } from '../constants/nav'
import { toggleTheme, toggleSidebar, toggleMobileSidebar, closeMobileSidebar } from '../redux/slices/uiSlice'
import { useAuth } from '../hooks/useAuth'
import { useSessionTimeout } from '../hooks/useSessionTimeout'
import { useClickOutside } from '../hooks/useClickOutside'
import { classNames, initials } from '../utils/format'
import ImaraLogo from '../components/common/ImaraLogo'
import ErrorBoundary from '../components/errors/ErrorBoundary'

const MemberLayout = () => {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const location = useLocation()
  const { theme, sidebarCollapsed, mobileSidebarOpen } = useSelector((s) => s.ui)
  const { list: notifications = [] } = useSelector((s) => s.notifications || {})
  const { user, logout } = useAuth()
  const [profileOpen, setProfileOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const profileRef = useRef(null)
  const notifRef = useRef(null)

  const closeProfile = useCallback(() => setProfileOpen(false), [])
  const closeNotif = useCallback(() => setNotifOpen(false), [])

  useClickOutside(profileRef, profileOpen, closeProfile)
  useClickOutside(notifRef, notifOpen, closeNotif)

  useEffect(() => {
    setProfileOpen(false)
    setNotifOpen(false)
  }, [location.pathname])

  useSessionTimeout()

  const unread = notifications.filter((n) => !n.read).length

  const handleLogout = () => {
    setProfileOpen(false)
    dispatch(closeMobileSidebar())
    logout()
    navigate('/login')
  }

  return (
    <div className={theme === 'dark' ? 'dark' : ''}>
      <div className="flex min-h-dvh bg-cream dark:bg-ink-900">
        {mobileSidebarOpen && (
          <div
            className="fixed inset-0 bg-[#292521]/50 z-30 lg:hidden"
            onClick={() => dispatch(closeMobileSidebar())}
            aria-hidden="true"
          />
        )}

        {/* Member Portal Sidebar (matches Staff Sidebar shell) */}
        <aside
          className={classNames(
            'fixed lg:sticky top-0 left-0 h-dvh z-40 flex flex-col shrink-0',
            'bg-[#493326] text-[#FAF7F1] border-r border-[#3A271C] transition-all duration-200 ease-out',
            sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64',
            'w-64',
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          )}
        >
          <div className="flex items-center justify-between px-4 h-16 border-b border-[#614432]/60 shrink-0">
            <div className="flex items-center gap-2 overflow-hidden">
              <div className="w-9 h-9 rounded-lg bg-[#FAF7F1] flex items-center justify-center shrink-0">
                <ImaraLogo size={20} variant="editorial" />
              </div>
              {!sidebarCollapsed && (
                <span className="font-display font-bold text-lg tracking-tight whitespace-nowrap text-[#FAF7F1]">
                  Imara SACCO
                </span>
              )}
            </div>
            <button
              className="lg:hidden text-[#D7BE9D] hover:text-white"
              onClick={() => dispatch(closeMobileSidebar())}
              aria-label="Close sidebar"
            >
              <X size={20} />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto scrollbar-none py-3 px-2" aria-label="Member portal navigation">
            <ul className="space-y-1">
              {MEMBER_NAV_ITEMS.map((item) => (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={item.path === '/portal'}
                    onClick={() => dispatch(closeMobileSidebar())}
                    className={({ isActive }) =>
                      classNames(
                        'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors group relative',
                        isActive
                          ? 'bg-[#D7BE9D] text-[#292521] font-semibold'
                          : 'text-[#FAF7F1] hover:bg-[#79563F]/60 hover:text-white'
                      )
                    }
                    title={sidebarCollapsed ? item.label : undefined}
                  >
                    <item.icon size={19} className="shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          {/* Logout Button */}
          <div className="border-t border-[#614432]/60 p-2">
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-[#F8B4AE] hover:bg-[#B42318]/20 hover:text-white"
              title={sidebarCollapsed ? 'Logout' : undefined}
            >
              <LogOut size={19} className="shrink-0" />
              {!sidebarCollapsed && <span className="truncate">Logout</span>}
            </button>
          </div>

          {/* Collapse Toggle */}
          <div className="hidden lg:flex items-center justify-center border-t border-[#614432]/60 py-3">
            <button
              onClick={() => dispatch(toggleSidebar())}
              className="text-[#D7BE9D] hover:text-white p-2 rounded-lg hover:bg-[#79563F]/60 transition-colors"
              aria-label="Toggle sidebar"
            >
              {sidebarCollapsed ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
            </button>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-20 h-16 bg-white dark:bg-ink-800 border-b border-[#E8E1D8] dark:border-ink-700 flex items-center justify-between px-4 lg:px-6">
            <div className="flex items-center gap-3">
              <button
                className="lg:hidden text-[#292521] dark:text-ink-100"
                onClick={() => dispatch(toggleMobileSidebar())}
                aria-label="Open sidebar"
              >
                <Menu size={22} />
              </button>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[#292521] dark:text-ivory">Member Portal</span>
                <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FAF7F1] border border-[#E8E1D8] text-[#614432] dark:bg-ink-700 dark:border-ink-600 dark:text-[#D7BE9D]">
                  Self-Service
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => dispatch(toggleTheme())}
                className="p-2 rounded-lg text-[#746C64] dark:text-ink-200 hover:bg-[#FAF7F1] dark:hover:bg-ink-700 transition-colors"
                aria-label="Toggle dark mode"
              >
                {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
              </button>

              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => { setNotifOpen((v) => !v); setProfileOpen(false) }}
                  className="relative p-2 rounded-lg text-[#746C64] dark:text-ink-200 hover:bg-[#FAF7F1] dark:hover:bg-ink-700 transition-colors"
                  aria-label="Notifications"
                  aria-expanded={notifOpen}
                >
                  <Bell size={19} />
                  {unread > 0 && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#79563F]" />
                  )}
                </button>
                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 z-50 bg-white dark:bg-ink-800 rounded-xl shadow-card-hover border border-[#E8E1D8] dark:border-ink-700 overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#E8E1D8] dark:border-ink-700 flex items-center justify-between bg-[#FAF7F1] dark:bg-ink-900/40">
                      <span className="font-semibold text-sm text-[#292521] dark:text-ivory">Notifications</span>
                      <span className="text-xs text-[#79563F] dark:text-[#D7BE9D] font-medium">{unread} unread</span>
                    </div>
                    <div className="max-h-72 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-4 text-xs text-[#746C64] dark:text-ink-300 text-center">No notifications</p>
                      ) : (
                        notifications.slice(0, 5).map((n) => (
                          <div key={n.id} className="px-4 py-3 border-b border-[#E8E1D8] dark:border-ink-700/60 hover:bg-[#FAF7F1] dark:hover:bg-ink-700/40">
                            <p className="text-sm font-medium text-[#292521] dark:text-ivory">{n.title}</p>
                            <p className="text-xs text-[#746C64] dark:text-ink-300 mt-0.5">{n.date}</p>
                          </div>
                        ))
                      )}
                    </div>
                    <button
                      onClick={() => { navigate('/portal/notifications'); setNotifOpen(false) }}
                      className="w-full text-center py-2.5 text-sm font-medium text-[#493326] dark:text-[#D7BE9D] hover:bg-[#FAF7F1] dark:hover:bg-ink-700/40"
                    >
                      View all
                    </button>
                  </div>
                )}
              </div>

              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => { setProfileOpen((v) => !v); setNotifOpen(false) }}
                  className="flex items-center gap-2 pl-2 pr-1 py-1 rounded-lg hover:bg-[#FAF7F1] dark:hover:bg-ink-700 transition-colors"
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                >
                  <div className="w-8 h-8 rounded-full bg-[#493326] text-[#FAF7F1] flex items-center justify-center text-xs font-semibold">
                    {initials(user?.name || 'M')}
                  </div>
                  <div className="hidden md:block text-left">
                    <p className="text-sm font-medium text-[#292521] dark:text-ivory leading-tight">{user?.name || 'Member'}</p>
                    <p className="text-xs text-[#746C64] dark:text-ink-300 leading-tight">Member</p>
                  </div>
                </button>
                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-52 z-50 bg-white dark:bg-ink-800 rounded-xl shadow-card-hover border border-[#E8E1D8] dark:border-ink-700 overflow-hidden py-1" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { navigate('/portal/profile'); setProfileOpen(false) }}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-[#292521] dark:text-ink-100 hover:bg-[#FAF7F1] dark:hover:bg-ink-700/50"
                    >
                      <User size={16} /> My Profile &amp; 2FA
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { navigate('/portal/support'); setProfileOpen(false) }}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-[#292521] dark:text-ink-100 hover:bg-[#FAF7F1] dark:hover:bg-ink-700/50"
                    >
                      <HelpCircle size={16} /> Support &amp; Help
                    </button>
                    <hr className="my-1 border-[#E8E1D8] dark:border-ink-700" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { setProfileOpen(false); handleLogout() }}
                      className="w-full flex items-center gap-2 px-4 py-2 text-sm text-danger hover:bg-danger-light dark:hover:bg-ink-700/50"
                    >
                      <LogOut size={16} /> Logout
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          <main className="flex-1 p-4 lg:p-6">
            <ErrorBoundary scope="route" resetKey={location.pathname} homeTo="/portal">
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </div>
  )
}

export default MemberLayout

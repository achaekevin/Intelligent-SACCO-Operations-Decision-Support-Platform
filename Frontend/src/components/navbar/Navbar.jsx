import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useSelector, useDispatch } from 'react-redux'
import { Menu, Sun, Moon, Bell, LogOut, User, Settings, Search, KeyRound } from 'lucide-react'
import { toggleMobileSidebar, toggleTheme } from '../../redux/slices/uiSlice'
import { useAuth } from '../../hooks/useAuth'
import { useClickOutside } from '../../hooks/useClickOutside'
import { ROLE_LABELS } from '../../constants/roles'
import { initials } from '../../utils/format'

const Navbar = () => {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const location = useLocation()
  const { theme } = useSelector((s) => s.ui)
  const { list: notifications } = useSelector((s) => s.notifications)
  const { user, logout } = useAuth()
  const [profileOpen, setProfileOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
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

  const unread = notifications.filter((n) => !n.read).length

  return (
    <header className="sticky top-0 z-20 h-16 bg-white dark:bg-ink-800 border-b border-[#E8E1D8] dark:border-ink-700 flex items-center justify-between px-4 lg:px-6">
      <div className="flex items-center gap-3 flex-1">
        <button
          className="lg:hidden text-[#292521] dark:text-ink-100"
          onClick={() => dispatch(toggleMobileSidebar())}
          aria-label="Open sidebar"
        >
          <Menu size={22} />
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const q = searchQuery.trim()
            navigate(q ? `/members/search?q=${encodeURIComponent(q)}` : '/members/search')
          }}
          className="hidden md:flex items-center gap-2 bg-[#FAF7F1] border border-[#E8E1D8] dark:bg-ink-700/50 dark:border-ink-600 rounded-lg px-3 py-2 w-full max-w-sm focus-within:border-[#79563F] focus-within:ring-2 focus-within:ring-[#D7BE9D]/40 dark:focus-within:ring-bronze-800 transition-colors"
        >
          <Search size={16} className="text-[#5A524B] dark:text-ink-300" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search members, loans, and transactions"
            placeholder="Search members, loans, transactions..."
            className="bg-transparent text-sm outline-none w-full placeholder:text-[#746C64] dark:placeholder:text-ink-300 text-[#292521] dark:text-ink-100"
          />
        </form>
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
                  <p className="px-4 py-4 text-xs text-[#5A524B] dark:text-ink-300 text-center">No notifications</p>
                ) : (
                  notifications.slice(0, 5).map((n) => (
                    <div key={n.id} className="px-4 py-3 border-b border-[#E8E1D8] dark:border-ink-700/60 hover:bg-[#FAF7F1] dark:hover:bg-ink-700/40">
                      <p className="text-sm font-medium text-[#292521] dark:text-ivory">{n.title}</p>
                      <p className="text-xs text-[#5A524B] dark:text-ink-300 mt-0.5">{n.date}</p>
                    </div>
                  ))
                )}
              </div>
              <button
                onClick={() => { navigate('/notifications'); setNotifOpen(false) }}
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
              {initials(user?.name || 'U')}
            </div>
            <div className="hidden md:block text-left">
              <p className="text-sm font-medium text-[#292521] dark:text-ivory leading-tight">{user?.name}</p>
              <p className="text-xs text-[#746C64] dark:text-ink-300 leading-tight">{ROLE_LABELS[user?.role]}</p>
            </div>
          </button>
          {profileOpen && (
            <div className="absolute right-0 mt-2 w-56 z-50 bg-white dark:bg-ink-800 rounded-xl shadow-card-hover border border-[#E8E1D8] dark:border-ink-700 overflow-hidden py-1" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => { navigate('/profile'); setProfileOpen(false) }}
                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-[#292521] dark:text-ink-100 hover:bg-[#FAF7F1] dark:hover:bg-ink-700/50"
              >
                <User size={16} /> My Profile
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => { navigate('/profile/change-password'); setProfileOpen(false) }}
                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-[#292521] dark:text-ink-100 hover:bg-[#FAF7F1] dark:hover:bg-ink-700/50"
              >
                <KeyRound size={16} /> Change Password
              </button>
              {(user?.role || '').toLowerCase() === 'sacco_admin' && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { navigate('/settings'); setProfileOpen(false) }}
                  className="w-full flex items-center gap-2 px-4 py-2 text-sm text-[#292521] dark:text-ink-100 hover:bg-[#FAF7F1] dark:hover:bg-ink-700/50"
                >
                  <Settings size={16} /> Settings
                </button>
              )}
              <hr className="my-1 border-[#E8E1D8] dark:border-ink-700" />
              <button
                type="button"
                role="menuitem"
                onClick={() => { setProfileOpen(false); logout(); navigate('/login') }}
                className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-danger hover:bg-danger-light dark:hover:bg-ink-700/50"
              >
                <LogOut size={16} /> Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

export default Navbar

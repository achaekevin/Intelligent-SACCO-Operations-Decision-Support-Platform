import { Outlet, useLocation } from 'react-router-dom'
import { useSelector } from 'react-redux'
import Sidebar from '../components/sidebar/Sidebar'
import Navbar from '../components/navbar/Navbar'
import ErrorBoundary from '../components/errors/ErrorBoundary'
import { useSessionTimeout } from '../hooks/useSessionTimeout'

const DashboardLayout = () => {
  const { theme } = useSelector((s) => s.ui)
  const location = useLocation()
  useSessionTimeout()

  return (
    <div className={theme === 'dark' ? 'dark' : ''}>
      <div className="flex min-h-screen bg-cream dark:bg-ink-900">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <Navbar />
          <main className="flex-1 p-4 lg:p-6">
            <ErrorBoundary scope="route" resetKey={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </div>
  )
}

export default DashboardLayout

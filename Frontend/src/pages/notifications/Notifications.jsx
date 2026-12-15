import { useState, useEffect, useCallback } from 'react'
import { 
  Bell, Check, CheckCheck, Trash2, Mail, MessageSquare, 
  CreditCard, Users, TrendingUp, AlertCircle, Filter, X, RefreshCw
} from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { toast } from 'react-toastify'
import api from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'
import { formatDateTime } from '../../utils/format'
import { formatDistanceToNow } from 'date-fns'

const Notifications = () => {
  const { user } = useAuth()
  const isAdmin = String(user?.role || '').toLowerCase() === 'sacco_admin'
  const [activeView, setActiveView] = useState('inbox')
  const [deliveryLogs, setDeliveryLogs] = useState([])
  const [retryingLogId, setRetryingLogId] = useState(null)
  const [notifications, setNotifications] = useState([])
  const [stats, setStats] = useState({
    total: 0,
    unread: 0,
    read: 0,
    byType: {},
    byChannel: {}
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [markingAll, setMarkingAll] = useState(false)
  const [filter, setFilter] = useState({
    isRead: 'all',
    type: 'all',
    channel: 'all'
  })
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)

  const fetchNotifications = useCallback(async () => {
    setLoadError(null)
    try {
      setLoading(true)
      const params = new window.URLSearchParams()
      params.append('page', page)
      params.append('limit', 20)
      
      if (filter.isRead !== 'all') {
        params.append('isRead', filter.isRead === 'read')
      }
      if (filter.type !== 'all') {
        params.append('type', filter.type)
      }
      if (filter.channel !== 'all') {
        params.append('channel', filter.channel)
      }

      const response = await api.get(`/api/v1/notifications?${params.toString()}`)
      setNotifications(response.data.data || [])
      setTotalPages(Math.max(1, Math.ceil((response.data.total || 0) / 20)))
    } catch (error) {
      const parsed = parseApiError(error)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to fetch notifications'))
    } finally {
      setLoading(false)
    }
  }, [filter.channel, filter.isRead, filter.type, page])

  const fetchStats = useCallback(async () => {
    try {
      const response = await api.get('/api/v1/notifications/stats')
      if (response.data?.data) setStats(response.data.data)
    } catch {
      // Primary list surface reports connection/API failures via loadError
    }
  }, [])

  const fetchDeliveryLogs = useCallback(async () => {
    if (!isAdmin) return
    try {
      const res = await api.get('/api/v1/notifications/delivery-logs?limit=50')
      setDeliveryLogs(res.data?.data || [])
    } catch {
      setDeliveryLogs([])
    }
  }, [isAdmin])

  const retryDelivery = async (log) => {
    if (retryingLogId) return
    setRetryingLogId(log.id)
    try {
      const res = await api.post(`/api/v1/notifications/delivery-logs/${log.id}/retry`, { channel: log.channel })
      if (res.data?.data?.status === 'SENT') toast.success('Delivery succeeded on retry')
      else toast.warning(res.data?.data?.error || 'Retry attempted — gateway still unconfigured or failed')
      fetchDeliveryLogs()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Retry failed'))
    } finally {
      setRetryingLogId(null)
    }
  }

  useEffect(() => {
    fetchNotifications()
    fetchStats()
    fetchDeliveryLogs()
  }, [fetchNotifications, fetchStats, fetchDeliveryLogs])

  const handleMarkAsRead = async (id) => {
    if (busyId) return
    setBusyId(id)
    try {
      await api.patch(`/api/v1/notifications/${id}/read`)
      toast.success('Marked as read')
      fetchNotifications()
      fetchStats()
    } catch (error) {
      toast.error(formatErrorMessage(error, 'Failed to mark notification as read'))
    } finally {
      setBusyId(null)
    }
  }

  const handleMarkAllRead = async () => {
    if (markingAll) return
    setMarkingAll(true)
    try {
      await api.patch('/api/v1/notifications/read-all')
      toast.success('All notifications marked as read')
      fetchNotifications()
      fetchStats()
    } catch (error) {
      toast.error(formatErrorMessage(error, 'Failed to mark all notifications as read'))
    } finally {
      setMarkingAll(false)
    }
  }

  const handleDelete = async (id) => {
    if (busyId) return
    if (!window.confirm('Delete this notification?')) return
    setBusyId(id)
    try {
      await api.delete(`/api/v1/notifications/${id}`)
      toast.success('Notification deleted')
      fetchNotifications()
      fetchStats()
    } catch (error) {
      toast.error(formatErrorMessage(error, 'Failed to delete notification'))
    } finally {
      setBusyId(null)
    }
  }

  const getTypeIcon = (type) => {
    const icons = {
      transaction: CreditCard,
      loan: TrendingUp,
      member: Users,
      system: AlertCircle,
    }
    return icons[type] || Bell
  }

  const getChannelIcon = (channel) => {
    const icons = {
      in_app: Bell,
      email: Mail,
      sms: MessageSquare,
    }
    return icons[channel] || Bell
  }

  const getTypeStyle = (type) => {
    const styles = {
      transaction: { box: 'bg-[#FAF7F1] border border-[#E8E1D8]', icon: 'text-[#493326]', badge: 'info' },
      loan: { box: 'bg-[#F1ECE4] border border-[#D7BE9D]', icon: 'text-[#79563F]', badge: 'neutral' },
      member: { box: 'bg-success-light', icon: 'text-success', badge: 'success' },
      system: { box: 'bg-warning-light', icon: 'text-warning', badge: 'warning' },
    }
    return styles[type] || { box: 'bg-[#F1ECE4]', icon: 'text-[#746C64]', badge: 'neutral' }
  }

  return (
    <div>
      <PageHeader 
        title="Notifications" 
        subtitle="Stay updated with in-app, email, and SMS notifications"
        actions={
          stats.unread > 0 && (
            <Button onClick={handleMarkAllRead} size="sm">
              <CheckCheck className="w-4 h-4 mr-2" />
              Mark All Read
            </Button>
          )
        }
      />

      {isAdmin && (
        <div className="flex gap-2 mb-6">
          <button
            type="button"
            onClick={() => setActiveView('inbox')}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${activeView === 'inbox' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8]'}`}
          >
            My Inbox ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => { setActiveView('delivery'); fetchDeliveryLogs() }}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${activeView === 'delivery' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8]'}`}
          >
            Email &amp; SMS Delivery Logs ({deliveryLogs.length})
          </button>
        </div>
      )}

      {isAdmin && activeView === 'delivery' && (
        <Card className="mb-6" title="Email & SMS Gateway Delivery Logs">
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b bg-[#FAF7F1] uppercase text-[#746C64]">
                  <th className="p-3">Channel</th>
                  <th className="p-3">Recipient</th>
                  <th className="p-3">Subject / Message</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Gateway Details</th>
                  <th className="p-3">Timestamp</th>
                  <th className="p-3">Retry</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {deliveryLogs.length === 0 ? (
                  <tr><td colSpan="7" className="p-4 text-center text-[#746C64]">No email or SMS dispatch attempts recorded yet.</td></tr>
                ) : deliveryLogs.map((dl) => (
                  <tr key={`${dl.channel}-${dl.id}`}>
                    <td className="p-3 font-bold uppercase">{dl.channel}</td>
                    <td className="p-3 font-mono-id">{dl.recipient}</td>
                    <td className="p-3">{dl.title}</td>
                    <td className="p-3"><Badge>{dl.status}</Badge></td>
                    <td className="p-3 text-[#746C64] max-w-xs truncate">{dl.errorMessage || 'Delivered'}</td>
                    <td className="p-3">{formatDateTime(dl.createdAt)}</td>
                    <td className="p-3">
                      {dl.status === 'FAILED' && (
                        <button
                          type="button"
                          disabled={retryingLogId === dl.id}
                          onClick={() => retryDelivery(dl)}
                          className="text-xs font-bold text-[#493326] hover:underline flex items-center gap-1 disabled:opacity-50"
                        >
                          <RefreshCw size={13} /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Stats Cards */}
      {loadError && <div className="mb-4"><InlineErrorAlert error={loadError} onRetry={fetchNotifications} /></div>}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6">
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[#746C64]">Total</p>
              <p className="text-2xl font-bold text-[#292521] mt-1">{stats.total}</p>
            </div>
            <div className="w-12 h-12 bg-[#FAF7F1] border border-[#E8E1D8] rounded-lg flex items-center justify-center">
              <Bell className="w-6 h-6 text-[#493326]" />
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[#746C64]">Unread</p>
              <p className="text-2xl font-bold text-warning mt-1">{stats.unread}</p>
            </div>
            <div className="w-12 h-12 bg-warning-light rounded-lg flex items-center justify-center">
              <AlertCircle className="w-6 h-6 text-warning" />
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[#746C64]">Read</p>
              <p className="text-2xl font-bold text-success mt-1">{stats.read}</p>
            </div>
            <div className="w-12 h-12 bg-success-light rounded-lg flex items-center justify-center">
              <Check className="w-6 h-6 text-success" />
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[#746C64]">In-App</p>
              <p className="text-2xl font-bold text-[#79563F] mt-1">
                {stats.byChannel.in_app || 0}
              </p>
            </div>
            <div className="w-12 h-12 bg-[#F1ECE4] rounded-lg flex items-center justify-center">
              <Bell className="w-6 h-6 text-[#79563F]" />
            </div>
          </div>
        </Card>
      </div>

      {/* Filters */}
      <Card className="mb-6">
        <div className="flex items-center gap-2 mb-4">
          <Filter className="w-5 h-5 text-[#79563F]" />
          <h3 className="text-lg font-semibold text-[#292521]">Filters</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-[#292521] mb-2">
              Status
            </label>
            <select
              value={filter.isRead}
              onChange={(e) => {
                setFilter({ ...filter, isRead: e.target.value })
                setPage(1)
              }}
              className="w-full px-4 py-2 border border-[#E8E1D8] rounded-lg focus:ring-2 focus:ring-[#79563F] focus:border-transparent"
            >
              <option value="all">All</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-[#292521] mb-2">
              Type
            </label>
            <select
              value={filter.type}
              onChange={(e) => {
                setFilter({ ...filter, type: e.target.value })
                setPage(1)
              }}
              className="w-full px-4 py-2 border border-[#E8E1D8] rounded-lg focus:ring-2 focus:ring-[#79563F] focus:border-transparent"
            >
              <option value="all">All Types</option>
              <option value="transaction">Transaction</option>
              <option value="loan">Loan</option>
              <option value="member">Member</option>
              <option value="system">System</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-[#292521] mb-2">
              Channel
            </label>
            <select
              value={filter.channel}
              onChange={(e) => {
                setFilter({ ...filter, channel: e.target.value })
                setPage(1)
              }}
              className="w-full px-4 py-2 border border-[#E8E1D8] rounded-lg focus:ring-2 focus:ring-[#79563F] focus:border-transparent"
            >
              <option value="all">All Channels</option>
              <option value="in_app">In-App</option>
              <option value="email">Email</option>
              <option value="sms">SMS</option>
            </select>
          </div>
        </div>

        {(filter.isRead !== 'all' || filter.type !== 'all' || filter.channel !== 'all') && (
          <div className="mt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFilter({ isRead: 'all', type: 'all', channel: 'all' })
                setPage(1)
              }}
            >
              <X className="w-4 h-4 mr-2" />
              Clear Filters
            </Button>
          </div>
        )}
      </Card>

      {/* Notifications List */}
      {loading ? (
        <Card>
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#493326] mx-auto"></div>
            <p className="text-[#746C64] mt-4">Loading notifications...</p>
          </div>
        </Card>
      ) : notifications.length === 0 ? (
        <Card>
          <div className="text-center py-12">
            <Bell className="w-16 h-16 text-[#D7BE9D] mx-auto mb-4" />
            <h3 className="text-lg font-medium text-[#292521] mb-2">No notifications</h3>
            <p className="text-[#746C64]">You&apos;re all caught up!</p>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {notifications.map((notification) => {
            const TypeIcon = getTypeIcon(notification.type)
            const ChannelIcon = getChannelIcon(notification.channel)
            const typeStyle = getTypeStyle(notification.type)

            return (
              <Card 
                key={notification.id}
                className={`hover:shadow-md transition-all ${
                  !notification.isRead ? 'bg-[#FAF7F1] dark:bg-ink-900/60 border-l-4 border-l-[#493326] dark:border-l-[#D7BE9D]' : ''
                }`}
              >
                <div className="flex items-start gap-4">
                  {/* Icon */}
                  <div className={`w-12 h-12 ${typeStyle.box} rounded-lg flex items-center justify-center flex-shrink-0`}>
                    <TypeIcon className={`w-6 h-6 ${typeStyle.icon}`} />
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-lg font-semibold text-[#292521] dark:text-ivory">
                          {notification.title}
                        </h3>
                        <Badge variant={typeStyle.badge}>
                          {notification.type}
                        </Badge>
                        <div className="flex items-center gap-1 text-[#746C64]">
                          <ChannelIcon className="w-4 h-4" />
                          <span className="text-xs">{notification.channel}</span>
                        </div>
                      </div>

                      {!notification.isRead && (
                        <div className="w-3 h-3 bg-[#493326] rounded-full flex-shrink-0"></div>
                      )}
                    </div>

                    <p className="text-[#292521]/85 mb-3">
                      {notification.message}
                    </p>

                    <div className="flex items-center justify-between">
                      <span className="text-sm text-[#746C64]">
                        {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true })}
                      </span>

                      <div className="flex gap-2">
                        {!notification.isRead && (
                          <button
                            onClick={() => handleMarkAsRead(notification.id)}
                            className="text-[#493326] hover:text-[#79563F] text-sm font-medium flex items-center gap-1"
                          >
                            <Check className="w-4 h-4" />
                            Mark Read
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(notification.id)}
                          className="text-red-600 hover:text-red-700 text-sm font-medium flex items-center gap-1"
                        >
                          <Trash2 className="w-4 h-4" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <Button
            variant="outline"
            onClick={() => setPage(Math.max(1, page - 1))}
            disabled={page === 1}
          >
            Previous
          </Button>
          
          <span className="text-[#292521]">
            Page {page} of {totalPages}
          </span>
          
          <Button
            variant="outline"
            onClick={() => setPage(Math.min(totalPages, page + 1))}
            disabled={page === totalPages}
          >
            Next
          </Button>
        </div>
      )}

      {/* Notification Channels Info */}
      <Card className="mt-6 bg-[#FAF7F1] border-[#D7BE9D]">
        <h3 className="text-lg font-semibold text-[#292521] mb-4">
          Notification Channels
        </h3>
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 bg-[#493326] rounded-lg flex items-center justify-center flex-shrink-0">
              <Bell className="w-5 h-5 text-white" />
            </div>
            <div>
              <h4 className="font-medium text-[#292521] mb-1">In-App</h4>
              <p className="text-sm text-[#746C64]">
                Real-time notifications within the application
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 bg-[#287A52] rounded-lg flex items-center justify-center flex-shrink-0">
              <Mail className="w-5 h-5 text-white" />
            </div>
            <div>
              <h4 className="font-medium text-[#292521] mb-1">Email</h4>
              <p className="text-sm text-[#746C64]">
                Detailed notifications sent to your email address
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 bg-[#79563F] rounded-lg flex items-center justify-center flex-shrink-0">
              <MessageSquare className="w-5 h-5 text-white" />
            </div>
            <div>
              <h4 className="font-medium text-[#292521] mb-1">SMS</h4>
              <p className="text-sm text-[#746C64]">
                Instant text messages for critical updates
              </p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}

export default Notifications

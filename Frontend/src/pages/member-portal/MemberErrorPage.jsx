import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Compass, CreditCard, HelpCircle, Home, PiggyBank } from 'lucide-react'
import ErrorPage from '../../components/errors/ErrorPage'
import Button from '../../components/common/Button'

const SUPPORTED_STATUSES = new Set([
  '400',
  '401',
  '403',
  '404',
  '408',
  '422',
  '429',
  '500',
  '502',
  '503',
  'network',
])

const MEMBER_QUICK_LINKS = [
  { label: 'Member Overview', to: '/portal', icon: Home },
  { label: 'My Savings', to: '/portal/savings', icon: PiggyBank },
  { label: 'My Loans', to: '/portal/loans', icon: CreditCard },
  { label: 'Support Desk', to: '/portal/support', icon: HelpCircle },
]

const MemberErrorPage = ({ forcedStatus = null }) => {
  const { status: paramStatus } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const routeState = location.state || {}

  const candidate = String(forcedStatus || paramStatus || routeState.status || '404').toLowerCase()
  const resolvedStatus = SUPPORTED_STATUSES.has(candidate) ? candidate : '404'

  const [cooldown, setCooldown] = useState(Number(routeState.retryAfterSeconds) || 0)

  useEffect(() => {
    setCooldown(Number(routeState.retryAfterSeconds) || 0)
  }, [routeState.retryAfterSeconds, resolvedStatus])

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  const isFinancialUnknown = Boolean(routeState.isFinancialUnknown)
  const safeRetryHandler =
    !isFinancialUnknown && ['408', '429', '500', '502', '503', 'network'].includes(resolvedStatus)
      ? () => {
          if (routeState.retryPath && String(routeState.retryPath).startsWith('/portal')) {
            navigate(routeState.retryPath, { replace: true })
          } else {
            navigate('/portal', { replace: true })
          }
        }
      : null

  const defaultMessage =
    resolvedStatus === '404'
      ? `The Member Portal page "${location.pathname}" could not be found or is no longer available.`
      : routeState.message

  return (
    <div className="space-y-6">
      <ErrorPage
        status={resolvedStatus}
        title={routeState.title}
        message={defaultMessage}
        referenceId={routeState.referenceId}
        timestamp={routeState.timestamp}
        validationErrors={routeState.validationErrors || []}
        isFinancialUnknown={isFinancialUnknown}
        cooldownSeconds={cooldown}
        onRetry={safeRetryHandler}
        compact
      />

      <div className="max-w-2xl mx-auto rounded-2xl border border-[#E8E1D8] dark:border-ink-700 bg-white dark:bg-ink-800 p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#79563F] dark:text-[#D7BE9D]">
            <Compass size={15} />
            <span>Safe Member Portal Navigation</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={() => navigate('/portal')}
          >
            Back to Overview
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
          {MEMBER_QUICK_LINKS.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-[#E8E1D8] dark:border-ink-700 bg-[#FAF7F1] dark:bg-ink-900/60 hover:border-[#79563F] text-left text-xs font-semibold text-[#493326] dark:text-sand-200 transition-colors"
              >
                <Icon size={14} className="text-[#79563F] dark:text-[#D7BE9D] shrink-0" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default MemberErrorPage

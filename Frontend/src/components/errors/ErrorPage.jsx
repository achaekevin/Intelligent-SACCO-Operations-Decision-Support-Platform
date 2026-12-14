import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSelector, useDispatch } from 'react-redux'
import {
  AlertTriangle,
  ShieldAlert,
  Lock,
  Compass,
  Clock,
  FileWarning,
  ServerCrash,
  WifiOff,
  ArrowLeft,
  Home,
  RefreshCw,
  LogIn,
  Copy,
  Check,
} from 'lucide-react'
import Button from '../common/Button'
import ImaraLogo from '../common/ImaraLogo'
import { getErrorConfig } from '../../constants/errorCatalog'
import { getDefaultHomeRoute } from '../../constants/roles'
import { logout } from '../../redux/slices/authSlice'

const ICON_BY_STATUS = {
  400: FileWarning,
  401: Lock,
  403: ShieldAlert,
  404: Compass,
  408: Clock,
  422: FileWarning,
  429: Clock,
  500: ServerCrash,
  502: ServerCrash,
  503: AlertTriangle,
  network: WifiOff,
}

const MAX_SAFE_RETRIES = 3

const ErrorPage = ({
  status = '500',
  title = null,
  message = null,
  referenceId = null,
  timestamp = null,
  retryAfterSeconds = null,
  validationErrors = [],
  onRetry = null,
  isFinancialUnknown = false,
  standalone = false,
  compact = false,
}) => {
  const navigate = useNavigate()
  const dispatch = useDispatch()
  const { isAuthenticated, user } = useSelector((s) => s.auth || {})
  const [retryCount, setRetryCount] = useState(0)
  const [copied, setCopied] = useState(false)
  const [cooldown, setCooldown] = useState(Number(retryAfterSeconds) || 0)

  const config = getErrorConfig(status)
  const Icon = ICON_BY_STATUS[config.status] || AlertTriangle

  useEffect(() => {
    setCooldown(Number(retryAfterSeconds) || 0)
  }, [retryAfterSeconds])

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  const homeRoute = isAuthenticated && user?.role
    ? getDefaultHomeRoute(user.role)
    : '/'

  const homeLabel = isAuthenticated && user?.role
    ? 'Return to Dashboard'
    : 'Back to Home'

  const handleGoHome = () => {
    if (standalone) {
      window.location.assign(homeRoute)
      return
    }
    navigate(homeRoute, { replace: true })
  }

  const handleSignInAgain = () => {
    dispatch(logout())
    navigate('/login', { replace: true })
  }

  const handleGoBack = () => {
    if (window.history.length > 2) {
      navigate(-1)
    } else {
      handleGoHome()
    }
  }

  const handleRetry = () => {
    if (retryCount >= MAX_SAFE_RETRIES) return
    setRetryCount((c) => c + 1)
    if (typeof onRetry === 'function') {
      onRetry()
    } else if (config.status === 'network' || config.status === '503' || config.status === '502') {
      window.location.reload()
    }
  }

  const handleCopyRef = async () => {
    if (!referenceId) return
    try {
      await window.navigator.clipboard.writeText(referenceId)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const canShowRetry = Boolean(
    config.allowRetry &&
      !isFinancialUnknown &&
      retryCount < MAX_SAFE_RETRIES &&
      (typeof onRetry === 'function' || ['network', '502', '503', '408'].includes(config.status))
  )

  return (
    <div
      className={`${
        compact ? 'py-10' : 'min-h-dvh'
      } flex flex-col items-center justify-center bg-[#F8F6F2] dark:bg-ink-900 px-4 py-10`}
    >
      <div className="w-full max-w-xl bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 rounded-2xl shadow-card overflow-hidden">
        <div className="bg-[#493326] border-b border-[#614432] px-6 py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#FAF7F1] flex items-center justify-center shrink-0">
              <ImaraLogo size={20} variant="editorial" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider font-semibold text-[#D7BE9D]">
                Imara SACCO System Notice
              </p>
              <p className="text-sm font-semibold text-[#FAF7F1]">{config.code}</p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#FAF7F1]/15 text-[#FAF7F1] border border-[#D7BE9D]/40">
            {config.httpStatusLabel}
          </span>
        </div>

        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 flex items-center justify-center shrink-0">
              <Icon size={24} className={config.tone === 'danger' ? 'text-[#B42318]' : 'text-[#79563F]'} />
            </div>
            <div className="space-y-1.5 min-w-0">
              <h1 className="text-2xl font-display font-bold text-[#292521] dark:text-ivory">
                {title || config.title}
              </h1>
              <p className="text-sm text-[#574E47] dark:text-ink-200 leading-relaxed">
                {message || config.description}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 px-4 py-3 text-xs text-[#574E47] dark:text-ink-200 leading-relaxed">
            <span className="font-semibold text-[#493326] dark:text-[#D7BE9D]">Recommended action: </span>
            {isFinancialUnknown
              ? 'Your transaction may still be processing. Check your transaction history or M-Pesa statement before attempting another submission.'
              : config.guidance}
          </div>

          {Array.isArray(validationErrors) && validationErrors.length > 0 && (
            <div className="rounded-xl border border-[#F04438]/30 bg-[#FEF3F2] p-4 space-y-1.5">
              <p className="text-xs font-semibold text-[#912018]">Fields requiring attention:</p>
              <ul className="list-disc list-inside text-xs text-[#912018] space-y-1">
                {validationErrors.slice(0, 8).map((err, idx) => (
                  <li key={idx}>
                    {err.field ? <span className="font-semibold">{err.field}: </span> : null}
                    {err.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {cooldown > 0 && (
            <div className="rounded-xl border border-[#D7BE9D] bg-[#FAF7F1] px-4 py-3 text-xs text-[#493326] font-medium">
              Please wait <span className="font-bold tabular-nums">{cooldown}s</span> before submitting another request.
            </div>
          )}

          {(referenceId || timestamp) && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#E8E1D8] dark:border-ink-700 text-xs text-[#746C64] dark:text-ink-300">
              {referenceId && (
                <div className="flex items-center gap-2">
                  <span>Reference ID:</span>
                  <code className="px-2 py-0.5 rounded bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 font-mono-id font-semibold text-[#493326] dark:text-[#D7BE9D]">
                    {referenceId}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyRef}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[#614432] dark:text-[#D7BE9D] hover:text-[#493326] dark:hover:text-white font-medium"
                    aria-label="Copy reference ID"
                    title="Copy reference ID"
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              )}
              {timestamp && (
                <span className="tabular-nums">
                  {new Date(timestamp).toLocaleString()}
                </span>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {config.requireAuthReset ? (
              <Button icon={LogIn} onClick={handleSignInAgain}>
                Sign In Again
              </Button>
            ) : (
              <Button icon={Home} onClick={handleGoHome}>
                {homeLabel}
              </Button>
            )}

            {canShowRetry && (
              <Button variant="secondary" icon={RefreshCw} onClick={handleRetry} disabled={cooldown > 0}>
                Try Again
              </Button>
            )}

            {config.status !== '401' && !standalone && (
              <Button variant="outline" icon={ArrowLeft} onClick={handleGoBack}>
                Previous Page
              </Button>
            )}

            {!isAuthenticated && config.status !== '401' && !standalone && (
              <Button variant="ghost" icon={LogIn} onClick={() => navigate('/login')}>
                Sign In
              </Button>
            )}
          </div>

          {retryCount >= MAX_SAFE_RETRIES && (
            <p className="text-xs text-[#B42318]">
              Automatic retries paused after multiple attempts. Return to your dashboard or report the reference ID to support.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

export default ErrorPage

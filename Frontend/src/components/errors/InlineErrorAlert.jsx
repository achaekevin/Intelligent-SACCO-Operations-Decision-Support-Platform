import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react'
import Button from '../common/Button'

const InlineErrorAlert = ({
  error = null,
  message = null,
  referenceId = null,
  isFinancialUnknown = false,
  onRetry = null,
  onVerifyStatus = null,
  verifyLabel = 'Verify Status',
  className = '',
}) => {
  const displayMessage =
    message ||
    error?.message ||
    'Unable to load data right now. Please try again shortly.'
  const refId = referenceId || error?.referenceId || null
  const showUnknownGuidance = Boolean(isFinancialUnknown || error?.isFinancialUnknown)

  return (
    <div
      role="alert"
      className={`rounded-xl border border-[#F04438]/35 bg-[#FEF3F2] px-4 py-3.5 text-sm text-[#912018] flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}
    >
      <div className="flex items-start gap-3">
        {showUnknownGuidance ? (
          <ShieldAlert size={18} className="shrink-0 mt-0.5 text-[#B42318]" />
        ) : (
          <AlertTriangle size={18} className="shrink-0 mt-0.5 text-[#B42318]" />
        )}
        <div className="space-y-1">
          <p className="font-semibold text-[#7A271A]">{displayMessage}</p>
          {showUnknownGuidance && (
            <p className="text-xs text-[#912018]">
              Do not resubmit this financial transaction automatically. Check transaction history first to confirm whether it succeeded.
            </p>
          )}
          {refId && (
            <p className="text-xs text-[#7A271A]">
              Reference ID: <code className="font-mono font-semibold">{refId}</code>
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {typeof onVerifyStatus === 'function' && (
          <Button type="button" variant="outline" onClick={onVerifyStatus} className="text-xs py-1.5 px-3">
            {verifyLabel}
          </Button>
        )}
        {typeof onRetry === 'function' && !showUnknownGuidance && (
          <Button type="button" variant="secondary" icon={RefreshCw} onClick={onRetry} className="text-xs py-1.5 px-3">
            Retry
          </Button>
        )}
      </div>
    </div>
  )
}

export default InlineErrorAlert

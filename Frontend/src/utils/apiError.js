import { toast } from 'react-toastify'

const SENSITIVE_NOISE_RE = /(ECONN|SQL|SELECT\s|INSERT\s|UPDATE\s|DELETE\s|<html|<!DOCTYPE|Cannot read properties|stacktrace|node_modules)/i

export function createClientRequestId() {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return `REQ-${window.crypto.randomUUID()}`
  }
  return `REQ-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`
}

export function createIdempotencyKey(prefix = 'TXN') {
  const cleanPrefix = String(prefix || 'TXN').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'TXN'
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return `${cleanPrefix}-${window.crypto.randomUUID()}`
  }
  return `${cleanPrefix}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`
}

export function isFinancialRequest(url = '', method = '') {
  const m = String(method || '').toLowerCase()
  if (!['post', 'put', 'patch', 'delete'].includes(m)) return false
  const u = String(url || '').toLowerCase()
  return (
    u.includes('/savings/deposit') ||
    u.includes('/savings/withdraw') ||
    u.includes('/savings/transfer') ||
    u.includes('/reverse') ||
    u.includes('/disburse') ||
    u.includes('/repay') ||
    u.includes('/mpesa/') ||
    u.includes('/accounting/journal') ||
    u.includes('/dividends/') ||
    u.includes('/checkoff/') ||
    u.includes('/standing-orders')
  )
}

function sanitizeUserMessage(rawMessage, statusKey) {
  const fallbackByStatus = {
    400: 'The request could not be completed. Check your entered details.',
    401: 'Your session has expired. Please sign in again.',
    403: 'You do not have permission to perform this action.',
    404: 'The requested record or resource was not found.',
    408: 'The request timed out before completion.',
    422: 'Submitted information failed validation checks.',
    429: 'Too many requests. Please wait briefly before retrying.',
    500: 'An unexpected system error occurred. Please quote your reference ID.',
    502: 'An upstream service is temporarily unavailable.',
    503: 'Service is temporarily unavailable. Please try again shortly.',
    network: 'Unable to reach the server. Check your internet connection.',
  }
  const msg = typeof rawMessage === 'string' ? rawMessage.trim() : ''
  if (!msg || SENSITIVE_NOISE_RE.test(msg)) {
    return fallbackByStatus[statusKey] || fallbackByStatus[500]
  }
  return msg
}

export function parseApiError(error) {
  if (error?._isParsed) return error
  if (error?.parsedError) return error.parsedError

  const response = error?.response
  const data = response?.data
  const headers = response?.headers || {}
  const requestUrl = error?.config?.url || ''
  const requestMethod = error?.config?.method || 'get'
  const financialOp = isFinancialRequest(requestUrl, requestMethod)

  const isTimeout = error?.code === 'ECONNABORTED' || String(error?.message || '').toLowerCase().includes('timeout')
  const isNetworkError = !response && !error?.isMalformedResponse

  let statusKey = '500'
  if (error?.isMalformedResponse) {
    statusKey = '502'
  } else if (isTimeout) {
    statusKey = '408'
  } else if (isNetworkError) {
    statusKey = typeof window !== 'undefined' && window.navigator && !window.navigator.onLine ? 'network' : 'network'
  } else if (response?.status) {
    statusKey = String(response.status)
  }

  const normalizedData = data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  const referenceId =
    normalizedData.referenceId ||
    headers['x-error-reference-id'] ||
    null

  const requestId =
    error?.config?.headers?.['X-Request-Id'] ||
    headers['x-request-id'] ||
    null

  const retryAfterRaw = normalizedData.retryAfterSeconds ?? headers['retry-after']
  const retryAfterSeconds = retryAfterRaw ? Number(retryAfterRaw) || null : null
  const fieldErrors = Array.isArray(normalizedData.errors) ? normalizedData.errors : []

  let message = sanitizeUserMessage(normalizedData.message || error?.message, statusKey)
  if (financialOp && (isTimeout || isNetworkError || statusKey === '502' || statusKey === '503')) {
    message = 'Connection was interrupted while confirming this financial operation. Verify recent transactions or M-Pesa status before retrying.'
  }

  return {
    _isParsed: true,
    status: statusKey,
    numericStatus: response?.status || null,
    code: normalizedData.code || (isTimeout ? 'REQUEST_TIMEOUT' : isNetworkError ? 'NETWORK_ERROR' : 'API_ERROR'),
    message,
    referenceId,
    requestId,
    timestamp: normalizedData.timestamp || new Date().toISOString(),
    fieldErrors,
    retryAfterSeconds,
    isNetworkError,
    isTimeout,
    isMalformedResponse: Boolean(error?.isMalformedResponse),
    isAuthError: statusKey === '401',
    isForbidden: statusKey === '403',
    isRateLimit: statusKey === '429',
    isFinancialOperation: financialOp,
    isFinancialUnknown: Boolean(financialOp && (isTimeout || isNetworkError || statusKey === '502' || statusKey === '503')),
    isRetrySafe: !financialOp && ['408', '500', '502', '503', 'network'].includes(statusKey),
  }
}

export function formatErrorMessage(error, fallback = 'Operation failed') {
  const parsed = parseApiError(error)
  const base = parsed.message || fallback
  if (parsed.referenceId && ['403', '408', '500', '502', '503'].includes(parsed.status)) {
    return `${base} (Ref: ${parsed.referenceId})`
  }
  return base
}

export function applyServerValidationErrors(error, setError) {
  const parsed = parseApiError(error)
  if (typeof setError !== 'function' || parsed.fieldErrors.length === 0) return parsed

  parsed.fieldErrors.forEach((item) => {
    if (item?.field) {
      setError(item.field, {
        type: 'server',
        message: item.message || parsed.message,
      })
    }
  })
  return parsed
}

export function notifyApiError(error, fallback = 'Unable to complete request', toastId = null) {
  const parsed = parseApiError(error)
  const text = formatErrorMessage(parsed, fallback)
  const id = toastId || `err-${parsed.status}-${parsed.code}`
  toast.error(text, { toastId: id })
  return parsed
}

export async function decodeBlobApiError(error) {
  const blob = error?.response?.data
  if (blob && typeof blob.text === 'function') {
    try {
      const rawText = await blob.text()
      if (rawText && rawText.trim().startsWith('{')) {
        const parsedJson = JSON.parse(rawText)
        return parseApiError({
          ...error,
          response: {
            ...error.response,
            data: parsedJson,
          },
        })
      }
    } catch {
      // Fallback to standard parse when blob payload is non-JSON
    }
  }
  return parseApiError(error)
}

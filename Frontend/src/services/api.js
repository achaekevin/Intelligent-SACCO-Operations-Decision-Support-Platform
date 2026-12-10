import axios from 'axios'
import { toast } from 'react-toastify'
import { store } from '../redux/store'
import { logout } from '../redux/slices/authSlice'
import { createClientRequestId, parseApiError } from '../utils/apiError'

const RAW_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const API_ROOT = RAW_API_URL.replace(/\/api\/v1\/?$/, '')

const PUBLIC_AUTH_PATHS = ['/login', '/join-member', '/forgot-password', '/reset-password', '/verify-email', '/']

let appNavigator = null
let globalInterceptorsInstalled = false
let authRedirectInFlight = false

export function setAppNavigator(navigateFn) {
  appNavigator = navigateFn
}

function attachRequestMetadata(config, normalizeApiPrefix = false) {
  const nextConfig = config
  const headers = nextConfig.headers || {}
  if (!headers['X-Request-Id']) {
    headers['X-Request-Id'] = createClientRequestId()
  }

  if (normalizeApiPrefix) {
    const token = localStorage.getItem('accessToken')
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`
    }
    if (nextConfig.url && !nextConfig.url.startsWith('http') && !nextConfig.url.startsWith('/api/v1')) {
      const cleanPath = nextConfig.url.startsWith('/') ? nextConfig.url : `/${nextConfig.url}`
      nextConfig.url = `/api/v1${cleanPath}`
    }
  }

  nextConfig.headers = headers
  if (!nextConfig.timeout) {
    nextConfig.timeout = 20000
  }
  return nextConfig
}

function handleNormalizedResponse(response) {
  const responseType = response?.config?.responseType
  const contentType = String(response?.headers?.['content-type'] || '')
  if (
    responseType !== 'blob' &&
    responseType !== 'arraybuffer' &&
    responseType !== 'text' &&
    typeof response.data === 'string' &&
    (contentType.includes('text/html') || response.data.trim().startsWith('<!'))
  ) {
    const malformedError = new Error('Received an unexpected non-JSON server response.')
    malformedError.isMalformedResponse = true
    malformedError.config = response.config
    malformedError.response = { status: 502, headers: response.headers, data: null }
    malformedError.parsedError = parseApiError(malformedError)
    return Promise.reject(malformedError)
  }
  return response
}

function isLoginOrRegistrationRequest(url = '') {
  const lower = String(url).toLowerCase()
  return (
    lower.includes('/auth/login') ||
    lower.includes('/auth/register') ||
    lower.includes('/auth/forgot-password') ||
    lower.includes('/auth/reset-password') ||
    lower.includes('/members/self-register')
  )
}

export function handleNormalizedResponseError(error) {
  const parsed = parseApiError(error)
  error.parsedError = parsed

  const status = parsed.numericStatus
  const reqUrl = error?.config?.url || ''

  if (status === 401 && !isLoginOrRegistrationRequest(reqUrl)) {
    store.dispatch(logout())
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/'
    const onAuthRoute = PUBLIC_AUTH_PATHS.includes(currentPath)

    if (!authRedirectInFlight) {
      authRedirectInFlight = true
      toast.info(parsed.message || 'Your session has expired. Please sign in again.', {
        toastId: 'session-expired',
      })

      if (!onAuthRoute) {
        if (typeof appNavigator === 'function') {
          appNavigator('/login', { replace: true, state: { sessionExpired: true, from: { pathname: currentPath } } })
        } else {
          window.location.replace('/login')
        }
      }

      window.setTimeout(() => {
        authRedirectInFlight = false
      }, 1500)
    }
  } else if (status === 429) {
    const cooldownNote = parsed.retryAfterSeconds ? ` Wait about ${parsed.retryAfterSeconds}s before retrying.` : ''
    toast.warning(`${parsed.message}${cooldownNote}`, { toastId: 'rate-limit-warning' })
  }

  return Promise.reject(error)
}

const api = axios.create({
  baseURL: API_ROOT,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => attachRequestMetadata(config, true))
api.interceptors.response.use(handleNormalizedResponse, handleNormalizedResponseError)

export function installGlobalAxiosInterceptors() {
  if (globalInterceptorsInstalled) return
  globalInterceptorsInstalled = true

  axios.defaults.timeout = 20000
  axios.interceptors.request.use((config) => attachRequestMetadata(config, false))
  axios.interceptors.response.use(handleNormalizedResponse, handleNormalizedResponseError)
}

export default api

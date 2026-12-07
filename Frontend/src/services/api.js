import axios from 'axios'

const RAW_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const API_ROOT = RAW_API_URL.replace(/\/api\/v1\/?$/, '')

const api = axios.create({
  baseURL: API_ROOT,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  // Ensure paths without /api/v1 prefix still resolve against /api/v1
  if (config.url && !config.url.startsWith('http') && !config.url.startsWith('/api/v1')) {
    const cleanPath = config.url.startsWith('/') ? config.url : `/${config.url}`
    config.url = `/api/v1${cleanPath}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status
    if (status === 401 && window.location.pathname !== '/login') {
      localStorage.removeItem('sacco_user')
      localStorage.removeItem('accessToken')
      sessionStorage.removeItem('sacco_user')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export default api

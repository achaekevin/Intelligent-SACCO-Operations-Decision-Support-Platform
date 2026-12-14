import { createSlice } from '@reduxjs/toolkit'
import axios from 'axios'
import { parseApiError } from '../../utils/apiError'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const storedUser = (() => {
  try {
    const raw = localStorage.getItem('sacco_user') || sessionStorage.getItem('sacco_user')
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
})()

const initialState = {
  user: storedUser,
  token: localStorage.getItem('accessToken') || null,
  isAuthenticated: !!storedUser && !!localStorage.getItem('accessToken'),
  loading: false,
  error: null,
  rememberMe: !!storedUser,
}

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    loginStart(state) {
      state.loading = true
      state.error = null
    },
    loginSuccess(state, action) {
      state.loading = false
      state.isAuthenticated = true
      state.user = action.payload.user
      state.token = action.payload.token
      state.rememberMe = action.payload.rememberMe
      const storage = action.payload.rememberMe ? localStorage : sessionStorage
      storage.setItem('sacco_user', JSON.stringify(action.payload.user))
      localStorage.setItem('accessToken', action.payload.token)
    },
    loginFailure(state, action) {
      state.loading = false
      state.error = action.payload
    },
    clearError(state) {
      state.error = null
    },
    logout(state) {
      state.user = null
      state.token = null
      state.error = null
      state.isAuthenticated = false
      localStorage.removeItem('sacco_user')
      localStorage.removeItem('accessToken')
      sessionStorage.removeItem('sacco_user')
    },
    updateProfileState(state, action) {
      state.user = { ...state.user, ...action.payload }
      if (localStorage.getItem('sacco_user')) {
        localStorage.setItem('sacco_user', JSON.stringify(state.user))
      }
    },
  },
})

export const { loginStart, loginSuccess, loginFailure, clearError, logout, updateProfileState } = authSlice.actions

// Real API login
export const loginUser = ({ email, password, otpCode, companyWebsite, rememberMe }) => async (dispatch) => {
  dispatch(loginStart())
  
  try {
    const payload = {
      email,
      password,
      ...(otpCode ? { otpCode } : {}),
      ...(companyWebsite ? { companyWebsite } : {}),
    }
    const response = await axios.post(`${API_URL}/auth/login`, payload, { withCredentials: true })
    const data = response.data?.data || {}

    if (data.mfaRequired) {
      dispatch(loginFailure(null))
      return { mfaRequired: true, user: data.user }
    }

    const { user, accessToken } = data
    
    dispatch(loginSuccess({ 
      user, 
      token: accessToken, 
      rememberMe 
    }))
    return user
  } catch (error) {
    const parsed = parseApiError(error)
    const data = error.response?.data
    const fieldErrors = Array.isArray(data?.errors) ? data.errors : []
    let message = data?.message || parsed.message

    if (parsed.isNetworkError || parsed.isTimeout) {
      message = parsed.isTimeout
        ? 'Sign-in request timed out. Please verify server connectivity and try again.'
        : 'Unable to connect to the authentication server. Please verify your connection and try again.'
    } else if (!message) {
      message = error.response?.status >= 500
        ? 'Authentication server encountered an error. Please try again shortly.'
        : 'Invalid login credentials. Please check your email address and password.'
    }

    dispatch(loginFailure(message))
    const authError = new Error(message)
    authError.fieldErrors = fieldErrors
    authError.statusCode = error.response?.status
    authError.referenceId = parsed.referenceId
    authError.isNetworkError = parsed.isNetworkError
    throw authError
  }
}

export const logoutUser = () => (dispatch, getState) => {
  const accessToken = getState()?.auth?.token || localStorage.getItem('accessToken')
  dispatch(logout())

  if (accessToken && typeof window !== 'undefined' && typeof window.fetch === 'function') {
    window.fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
      credentials: 'include',
      keepalive: true,
    }).catch(() => {})
  }
}

// Real API profile update
export const updateProfile = (profileData) => async (dispatch, getState) => {
  const token = getState().auth.token || localStorage.getItem('accessToken')
  const userId = getState().auth.user?.id
  
  try {
    const response = await axios.put(
      `${API_URL}/users/${userId}`,
      profileData,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    
    dispatch(updateProfileState(response.data.data))
    return response.data.data
  } catch (error) {
    throw new Error(error.response?.data?.message || 'Failed to update profile')
  }
}

export default authSlice.reducer

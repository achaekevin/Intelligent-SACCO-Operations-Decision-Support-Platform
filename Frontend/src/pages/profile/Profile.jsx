import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { useDispatch } from 'react-redux'
import { toast } from 'react-toastify'
import { UserCheck, Mail, Phone, KeyRound, ShieldCheck, ShieldOff, Copy, Monitor, LogOut } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import PageHeader from '../../components/common/PageHeader'
import { FormField, TextInput } from '../../components/forms/FormField'
import Button from '../../components/common/Button'
import { useAuth } from '../../hooks/useAuth'
import { updateProfile, updateProfileState } from '../../redux/slices/authSlice'
import { ROLE_LABELS } from '../../constants/roles'
import { initials, formatDateTime } from '../../utils/format'
import api from '../../services/api'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const schema = yup.object({
  name: yup.string().required('Name is required'),
  email: yup.string().email('Enter a valid email').required('Email is required'),
  phone: yup.string().nullable(),
})

const Profile = () => {
  const { user } = useAuth()
  const dispatch = useDispatch()
  const navigate = useNavigate()

  const displayName = user?.name || `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.username || 'User'
  const userRoleLabel = ROLE_LABELS[user?.role] || user?.role || 'SACCO System User'

  const [mfaEnabled, setMfaEnabled] = useState(Boolean(user?.mfaEnabled))
  const [mfaSetupData, setMfaSetupData] = useState(null)
  const [mfaCode, setMfaCode] = useState('')
  const [disablePwd, setDisablePwd] = useState('')
  const [mfaBusy, setMfaBusy] = useState(false)
  const [sessions, setSessions] = useState([])
  const [sessionsLoading, setSessionsLoading] = useState(false)

  const loadSessions = async () => {
    setSessionsLoading(true)
    try {
      const res = await api.get('/api/v1/auth/sessions')
      setSessions(res.data?.data || [])
    } catch {
      setSessions([])
    } finally {
      setSessionsLoading(false)
    }
  }

  useEffect(() => {
    api.get('/api/v1/auth/me').then((res) => {
      if (typeof res.data?.data?.mfaEnabled === 'boolean') {
        setMfaEnabled(res.data.data.mfaEnabled)
      }
    }).catch(() => {})
    loadSessions()
  }, [])

  const revokeMySession = async (sessionId) => {
    try {
      await api.delete(`/api/v1/auth/sessions/${sessionId}`)
      toast.success('Session signed out')
      loadSessions()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to terminate session'))
    }
  }

  const revokeAllOtherSessions = async () => {
    try {
      const res = await api.post('/api/v1/auth/sessions/revoke-others')
      toast.success(res.data?.message || 'Signed out other sessions')
      loadSessions()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to revoke other sessions'))
    }
  }

  const startMfaSetup = async () => {
    setMfaBusy(true)
    try {
      const res = await api.post('/api/v1/auth/mfa/setup')
      setMfaSetupData(res.data?.data || null)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to start 2FA setup')
    } finally {
      setMfaBusy(false)
    }
  }

  const confirmMfaEnable = async (e) => {
    e.preventDefault()
    setMfaBusy(true)
    try {
      await api.post('/api/v1/auth/mfa/enable', { code: mfaCode })
      setMfaEnabled(true)
      setMfaSetupData(null)
      setMfaCode('')
      dispatch(updateProfileState({ mfaEnabled: true }))
      toast.success('Two-factor authentication enabled!')
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid verification code')
    } finally {
      setMfaBusy(false)
    }
  }

  const handleDisableMfa = async (e) => {
    e.preventDefault()
    setMfaBusy(true)
    try {
      await api.post('/api/v1/auth/mfa/disable', { currentPassword: disablePwd, code: mfaCode || undefined })
      setMfaEnabled(false)
      setDisablePwd('')
      setMfaCode('')
      dispatch(updateProfileState({ mfaEnabled: false }))
      toast.success('Two-factor authentication disabled')
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to disable 2FA')
    } finally {
      setMfaBusy(false)
    }
  }

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { 
      name: displayName, 
      email: user?.email || '', 
      phone: user?.phone || '' 
    },
  })

  const onSubmit = async (data) => {
    try {
      const nameParts = data.name.trim().split(' ')
      const firstName = nameParts[0] || ''
      const lastName = nameParts.slice(1).join(' ') || ''
      
      const updatePayload = {
        firstName,
        lastName,
        name: data.name.trim(),
        email: data.email,
        phone: data.phone,
      }

      if ((user?.role || '').toLowerCase() === 'member') {
        try {
          await api.put('/api/v1/members/me/profile', { phone: data.phone })
          dispatch(updateProfileState({ phone: data.phone }))
          toast.success('Contact phone number updated successfully.')
        } catch (memberErr) {
          const parsed = parseApiError(memberErr)
          toast.error(formatErrorMessage(parsed, 'Failed to update contact details'))
        }
        return
      }

      const result = await dispatch(updateProfile(updatePayload))
      if (updateProfile.rejected.match(result)) {
        toast.error(result.payload || 'Failed to update profile details')
        return
      }

      toast.success('Profile updated successfully!')
    } catch (error) {
      window.console.error('Profile update failed:', error)
      toast.error('Failed to update profile details')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My User Account Profile"
        subtitle="Manage your personal information, role details, and security credentials."
        actions={
          <Button
            variant="outline"
            icon={KeyRound}
            onClick={() => navigate((user?.role || '').toLowerCase() === 'member' ? '/portal/change-password' : '/profile/change-password')}
          >
            Change Login Password
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* User Card Profile Summary */}
        <div className="bg-white dark:bg-ink-800 rounded-2xl p-6 shadow-card border border-ink-50 dark:border-ink-700 text-center space-y-4">
          <div className="relative w-24 h-24 rounded-full bg-[#493326] text-white flex items-center justify-center text-3xl font-bold mx-auto shadow-md">
            {initials(displayName)}
          </div>

          <div>
            <h3 className="font-bold text-lg text-ink-800 dark:text-ink-50">{displayName}</h3>
            <span className="inline-block px-3 py-1 mt-1 text-xs font-semibold rounded-full bg-[#FAF7F1] border border-[#D7BE9D] dark:bg-[#493326]/40 text-[#493326] dark:text-[#D7BE9D]">
              {userRoleLabel}
            </span>
          </div>

          <div className="text-left text-xs text-ink-400 dark:text-ink-300 space-y-2 pt-4 border-t border-ink-100 dark:border-ink-700">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#79563F]" />
              <span className="truncate">{user?.email || 'N/A'}</span>
            </div>
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#79563F]" />
              <span>{user?.phone || 'No phone set'}</span>
            </div>
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#79563F]" />
              <span>Status: Active Account</span>
            </div>
          </div>
        </div>

        {/* Profile Update Form */}
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="lg:col-span-2 bg-white dark:bg-ink-800 rounded-2xl p-6 shadow-card border border-ink-50 dark:border-ink-700 space-y-6"
        >
          <div>
            <h3 className="text-base font-bold text-ink-800 dark:text-ink-50">Personal Information</h3>
            <p className="text-xs text-ink-400">Update your account display name, email, and phone contact details.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Full Name" error={errors.name} required>
              <TextInput
                register={register}
                name="name"
                error={errors.name}
                disabled={(user?.role || '').toLowerCase() === 'member'}
                className={(user?.role || '').toLowerCase() === 'member' ? 'bg-ink-50 dark:bg-ink-900 cursor-not-allowed opacity-75' : ''}
              />
            </FormField>

            <FormField label="Email Address" error={errors.email} required>
              <TextInput
                register={register}
                name="email"
                type="email"
                error={errors.email}
                disabled={(user?.role || '').toLowerCase() === 'member'}
                className={(user?.role || '').toLowerCase() === 'member' ? 'bg-ink-50 dark:bg-ink-900 cursor-not-allowed opacity-75' : ''}
              />
            </FormField>

            <FormField label="Phone Number" error={errors.phone}>
              <TextInput register={register} name="phone" error={errors.phone} placeholder="+254 7XX XXX XXX" />
            </FormField>

            <FormField label="System Role">
              <TextInput value={userRoleLabel} disabled className="bg-ink-50 dark:bg-ink-900 cursor-not-allowed opacity-75" />
            </FormField>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-ink-100 dark:border-ink-700">
            <Button type="submit" loading={isSubmitting}>
              Save Profile Changes
            </Button>
          </div>
        </form>
      </div>

      {/* Two-Factor Authentication (TOTP) */}
      <div className="bg-white dark:bg-ink-800 rounded-2xl p-6 shadow-card border border-ink-50 dark:border-ink-700 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink-800 dark:text-ink-50 flex items-center gap-2">
              <ShieldCheck size={18} className="text-[#493326] dark:text-[#D7BE9D]" />
              Two-Factor Authentication (Authenticator App)
            </h3>
            <p className="text-xs text-ink-400">Add a 6-digit time-based one-time password (TOTP) when signing in.</p>
          </div>
          <span className={`px-3 py-1 rounded-full text-xs font-semibold ${mfaEnabled ? 'bg-[#EAF5EF] text-[#1D6B44]' : 'bg-[#FAF7F1] border border-[#E8E1D8] text-[#746C64]'}`}>
            {mfaEnabled ? 'Enabled' : 'Not Enabled'}
          </span>
        </div>

        {!mfaEnabled && !mfaSetupData && (
          <Button variant="outline" icon={ShieldCheck} loading={mfaBusy} onClick={startMfaSetup}>
            Set Up Two-Factor Authentication
          </Button>
        )}

        {!mfaEnabled && mfaSetupData && (
          <form onSubmit={confirmMfaEnable} className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900 border border-[#D7BE9D] space-y-3">
            <p className="text-xs text-[#292521] dark:text-ink-200">
              1. Add this key in Google Authenticator, Microsoft Authenticator, or Authy:
            </p>
            <div className="flex items-center gap-2 bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 px-3 py-2 rounded-lg font-mono text-xs break-all">
              <span className="flex-1 select-all">{mfaSetupData.secret}</span>
              <button
                type="button"
                onClick={() => {
                  window.navigator.clipboard?.writeText(mfaSetupData.secret)
                  toast.success('Setup key copied')
                }}
                className="text-[#493326] hover:underline flex items-center gap-1 shrink-0"
              >
                <Copy size={13} /> Copy
              </button>
            </div>
            <p className="text-xs text-[#5A524B] dark:text-ink-300 break-all">URI: {mfaSetupData.otpauthUrl}</p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="Enter 6-digit code"
                className="px-3 py-2 border rounded-lg text-sm font-mono tracking-widest bg-white dark:bg-ink-800"
              />
              <Button type="submit" loading={mfaBusy}>Verify &amp; Enable 2FA</Button>
              <Button type="button" variant="outline" onClick={() => setMfaSetupData(null)}>Cancel</Button>
            </div>
          </form>
        )}

        {mfaEnabled && (
          <form onSubmit={handleDisableMfa} className="p-4 rounded-xl bg-[#FEF3F2] dark:bg-[#B42318]/10 border border-[#F04438]/30 space-y-3">
            <p className="text-xs font-medium text-[#912018] dark:text-[#FCA5A5]">
              Enter your current password (and optional current 6-digit code) to turn off two-factor authentication.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="password"
                required
                value={disablePwd}
                onChange={(e) => setDisablePwd(e.target.value)}
                placeholder="Current password"
                className="px-3 py-2 border rounded-lg text-sm bg-white dark:bg-ink-800"
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="OTP code (optional)"
                className="px-3 py-2 border rounded-lg text-sm font-mono bg-white dark:bg-ink-800"
              />
              <Button type="submit" variant="outline" icon={ShieldOff} loading={mfaBusy}>
                Disable 2FA
              </Button>
            </div>
          </form>
        )}
      </div>

      <div className="bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 rounded-2xl p-6 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-[#292521] dark:text-ivory flex items-center gap-2">
              <Monitor size={18} className="text-[#493326]" />
              Active Sessions &amp; Devices
            </h3>
            <p className="text-xs text-[#5A524B] dark:text-ink-300 mt-0.5">
              Review active login sessions on your account and revoke unfamiliar devices.
            </p>
          </div>
          {sessions.length > 1 && (
            <Button size="sm" variant="outline" icon={LogOut} onClick={revokeAllOtherSessions}>
              Sign Out Other Sessions
            </Button>
          )}
        </div>
        {sessionsLoading ? (
          <p className="text-xs text-[#746C64]">Loading active sessions...</p>
        ) : sessions.length === 0 ? (
          <p className="text-xs text-[#746C64]">No active tracked sessions found.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {sessions.map((s) => (
              <div key={s.id} className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 flex flex-wrap justify-between items-center gap-2">
                <div>
                  <p className="font-bold text-[#292521] dark:text-ivory">
                    IP: {s.ipAddress || 'Unknown'} {s.isCurrent ? '(Current Session)' : ''}
                  </p>
                  <p className="text-[#5A524B] dark:text-ink-300 truncate max-w-md">{s.userAgent || 'Browser / API client'}</p>
                  <p className="text-[#746C64]">Signed in {formatDateTime(s.createdAt)}</p>
                </div>
                {!s.isCurrent && (
                  <Button size="sm" variant="outline" onClick={() => revokeMySession(s.id)}>
                    Revoke
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default Profile

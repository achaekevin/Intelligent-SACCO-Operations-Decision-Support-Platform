import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { useState } from 'react'
import { useSelector } from 'react-redux'
import { toast } from 'react-toastify'
import { Lock, KeyRound, ArrowLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import { FormField, TextInput } from '../../components/forms/FormField'
import Button from '../../components/common/Button'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { applyServerValidationErrors, formatErrorMessage, parseApiError } from '../../utils/apiError'

const schema = yup.object({
  currentPassword: yup.string().required('Current password is required'),
  newPassword: yup.string().min(8, 'New password must be at least 8 characters').required('New password is required'),
  confirmPassword: yup
    .string()
    .oneOf([yup.ref('newPassword')], 'Passwords must match')
    .required('Password confirmation is required'),
})

const ChangePassword = () => {
  const navigate = useNavigate()
  const { user } = useSelector((state) => state.auth)
  const isMember = (user?.role || '').toLowerCase() === 'member'
  const [submitError, setSubmitError] = useState(null)
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: yupResolver(schema) })

  const onSubmit = async (data) => {
    setSubmitError(null)
    try {
      const token = localStorage.getItem('accessToken')
      if (!token) {
        toast.error('Your session has expired. Please sign in again.')
        navigate('/login')
        return
      }

      await api.post('/api/v1/auth/change-password', {
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
      })

      toast.success('Your password has been changed successfully!')
      reset()
    } catch (error) {
      const parsed = parseApiError(error)
      applyServerValidationErrors(parsed, setError)
      setSubmitError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to update password. Please check your current password.'))
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Change Security Password"
        subtitle="Update your account password regularly to keep your SACCO account safe and secure."
        actions={
          <Button
            variant="ghost"
            icon={ArrowLeft}
            onClick={() => navigate(isMember ? '/portal/profile' : '/profile')}
          >
            Back to Profile
          </Button>
        }
      />

      {submitError && <InlineErrorAlert error={submitError} />}

      <div className="bg-white dark:bg-ink-800 rounded-2xl p-6 shadow-card border border-[#E8E1D8] dark:border-ink-700 max-w-md mx-auto sm:mx-0">
        <div className="flex items-center gap-3 mb-6 p-3 bg-[#FAF7F1] dark:bg-bronze-950/40 rounded-xl border border-[#D7BE9D] dark:border-bronze-900/50">
          <KeyRound className="w-6 h-6 text-[#79563F] dark:text-[#D7BE9D] shrink-0" />
          <p className="text-xs text-[#493326] dark:text-sand-200">
            Make sure your new password is at least 8 characters long and contains a mix of letters and numbers.
          </p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <FormField label="Current Password" error={errors.currentPassword} required>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <TextInput
                register={register}
                name="currentPassword"
                type="password"
                error={errors.currentPassword}
                placeholder="Enter current password"
                style={{ paddingLeft: '2.5rem' }}
              />
            </div>
          </FormField>

          <FormField label="New Password" error={errors.newPassword} required>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <TextInput
                register={register}
                name="newPassword"
                type="password"
                error={errors.newPassword}
                placeholder="Enter new password (min 8 chars)"
                style={{ paddingLeft: '2.5rem' }}
              />
            </div>
          </FormField>

          <FormField label="Confirm New Password" error={errors.confirmPassword} required>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <TextInput
                register={register}
                name="confirmPassword"
                type="password"
                error={errors.confirmPassword}
                placeholder="Re-enter new password"
                style={{ paddingLeft: '2.5rem' }}
              />
            </div>
          </FormField>

          <div className="pt-2">
            <Button type="submit" loading={isSubmitting} className="w-full">
              Update Security Password
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ChangePassword

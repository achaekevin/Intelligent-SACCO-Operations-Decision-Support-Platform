import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Lock, AlertCircle, ArrowLeft } from 'lucide-react'
import { FormField, TextInput } from '../../components/forms/FormField'
import Button from '../../components/common/Button'
import api from '../../services/api'

const schema = yup.object({
  password: yup
    .string()
    .min(8, 'At least 8 characters')
    .max(72, 'Maximum 72 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/, 'Include uppercase, lowercase, number, and symbol (@$!%*?&)')
    .required('Required'),
  confirmPassword: yup.string().oneOf([yup.ref('password')], 'Passwords must match').required('Required'),
})

const ResetPassword = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: yupResolver(schema) })

  const onSubmit = async (data) => {
    try {
      await api.post('/api/v1/auth/reset-password', {
        token,
        newPassword: data.password,
      })
      toast.success('Password reset successfully. Please log in.')
      navigate('/login')
    } catch (err) {
      toast.error(err.response?.data?.message || 'Reset link is invalid or has expired.')
    }
  }

  if (!token) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-[#F04438]/40 bg-[#FEF3F2] p-4 flex items-start gap-3 text-sm text-[#912018]">
          <AlertCircle size={18} className="shrink-0 mt-0.5 text-[#B42318]" />
          <div>
            <p className="font-semibold">Missing password reset token</p>
            <p className="mt-1 text-xs">Please open the reset link sent to your email or request a new one.</p>
          </div>
        </div>
        <Link to="/forgot-password">
          <Button variant="outline" className="w-full" icon={ArrowLeft}>Request New Reset Link</Button>
        </Link>
      </div>
    )
  }

  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-[#292521] dark:text-ivory">Set a new password</h1>
      <p className="text-sm text-[#746C64] mt-1.5 mb-6">Choose a strong password you haven&apos;t used before.</p>
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <FormField label="New password" error={errors.password} required>
          <div className="relative">
            <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#746C64]" />
            <TextInput register={register} name="password" type="password" placeholder="••••••••" error={errors.password} style={{ paddingLeft: '2.5rem' }} />
          </div>
        </FormField>
        <FormField label="Confirm new password" error={errors.confirmPassword} required>
          <div className="relative">
            <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#746C64]" />
            <TextInput register={register} name="confirmPassword" type="password" placeholder="••••••••" error={errors.confirmPassword} style={{ paddingLeft: '2.5rem' }} />
          </div>
        </FormField>
        <Button type="submit" loading={isSubmitting} className="w-full">Reset password</Button>
      </form>
    </div>
  )
}

export default ResetPassword

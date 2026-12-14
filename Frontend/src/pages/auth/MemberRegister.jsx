import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { Link, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { toast } from 'react-toastify'
import {
  Eye,
  EyeOff,
  Mail,
  Phone,
  User,
  MapPin,
  CreditCard,
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Users,
  AlertCircle,
} from 'lucide-react'
import Button from '../../components/common/Button'
import axios from 'axios'
import { logout } from '../../redux/slices/authSlice'
import { formatErrorMessage } from '../../utils/apiError'
import { validateKenyanNationalId, normalizeKenyanNationalId } from '../../utils/kenyanIdentity'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const normalizePhone = (value) => (typeof value === 'string' ? value.replace(/[\s()-]/g, '') : value)

const schema = yup.object({
  firstName: yup.string().trim().min(2, 'First name must be at least 2 characters').max(100).required('First name is required'),
  lastName: yup.string().trim().min(2, 'Last name must be at least 2 characters').max(100).required('Last name is required'),
  email: yup.string().trim().email('Enter a valid email address').required('Email is required'),
  phone: yup
    .string()
    .transform(normalizePhone)
    .required('Phone number is required')
    .matches(/^(\+254|254|0)[17][0-9]{8}$/, 'Enter a valid Kenyan phone number e.g. 0712345678'),
  nationalId: yup
    .string()
    .trim()
    .required('National ID is required')
    .test('kenyan-national-id', 'Enter a valid Kenyan National ID (7-9 digits)', function (val) {
      const check = validateKenyanNationalId(val)
      return check.valid ? true : this.createError({ message: check.message })
    }),
  dateOfBirth: yup
    .string()
    .required('Date of birth is required')
    .test('valid-past-date', 'Enter a valid date of birth in the past', (val) => {
      if (!val) return false
      const parsed = new Date(val)
      return !Number.isNaN(parsed.getTime()) && parsed <= new Date()
    }),
  address: yup.string().trim().min(2, 'Physical address must be at least 2 characters').max(500).required('Physical address is required'),
  password: yup.string().min(8, 'Password must be at least 8 characters').max(128).required('Password is required'),
  confirmPassword: yup
    .string()
    .oneOf([yup.ref('password')], 'Passwords must match')
    .required('Confirm password is required'),
})

const MemberRegister = () => {
  const navigate = useNavigate()
  const dispatch = useDispatch()
  const { isAuthenticated, user } = useSelector((s) => s.auth)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [registeredInfo, setRegisteredInfo] = useState(null)

  const todayMaxDate = new Date().toISOString().split('T')[0]

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(schema),
    mode: 'onBlur',
  })

  useEffect(() => {
    if (!registeredInfo) return undefined
    const timerId = window.setTimeout(() => {
      navigate('/login', {
        replace: true,
        state: {
          prefillEmail: registeredInfo.email,
          justRegistered: true,
          memberNumber: registeredInfo.memberNumber,
        },
      })
    }, 1800)
    return () => window.clearTimeout(timerId)
  }, [registeredInfo, navigate])

  const onSubmit = async (data) => {
    setSubmitError('')
    clearErrors()

    try {
      const normalizedEmail = data.email.trim().toLowerCase()
      const payload = {
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        email: normalizedEmail,
        phone: normalizePhone(data.phone),
        nationalId: normalizeKenyanNationalId(data.nationalId),
        dateOfBirth: data.dateOfBirth,
        address: data.address.trim(),
        password: data.password,
      }
      if (data._gotcha) {
        payload._gotcha = data._gotcha
      }

      const response = await axios.post(`${API_URL}/members/self-register`, payload, {
        timeout: 15000,
      })

      const createdMember = response.data?.data || {}
      if (isAuthenticated) {
        dispatch(logout())
      }

      toast.success('Membership registered! Sign in with your credentials to access your dashboard.')
      setRegisteredInfo({
        email: normalizedEmail,
        memberNumber: createdMember.memberNumber || '',
      })
    } catch (err) {
      const respData = err.response?.data
      const fieldErrors = Array.isArray(respData?.errors) ? respData.errors : []
      fieldErrors.forEach((item) => {
        if (item?.field && item.field in schema.fields) {
          setError(item.field, { type: 'server', message: item.message || respData?.message })
        }
      })

      const firstDetail = fieldErrors[0]?.message
      const message = !err.response
        ? 'Unable to connect to the server. Please verify the service is running and try again.'
        : firstDetail && respData?.message === 'Validation failed'
          ? firstDetail
          : formatErrorMessage(err, 'Registration failed. Please check your details and try again.')

      setSubmitError(message)
      toast.error(message)
    }
  }

  return (
    <div className="relative min-h-dvh w-full overflow-hidden bg-[#F8F6F2] flex items-center justify-center px-4 py-8 sm:py-12">
      <div className="pointer-events-none absolute top-0 left-0 right-0 h-2 bg-brand-gradient" />

      <div className="relative z-10 w-full max-w-2xl">
        {/* Back to Login Link */}
        <Link to="/login" className="inline-flex items-center gap-2 text-[#746C64] hover:text-[#493326] mb-4 md:mb-6 transition text-sm md:text-base font-medium">
          <ArrowLeft className="w-4 h-4" />
          Back to login
        </Link>

        {/* Registration Card */}
        <div className="bg-white rounded-3xl p-6 md:p-10 border border-[#E8E1D8] shadow-card">
          {/* Header */}
          <div className="text-center mb-6 md:mb-8">
            <div className="flex items-center justify-center mb-4">
              <div className="w-12 h-12 md:w-16 md:h-16 bg-[#493326] rounded-2xl flex items-center justify-center">
                <Users className="w-6 h-6 md:w-8 md:h-8 text-[#FAF7F1]" />
              </div>
            </div>
            <h1 className="text-2xl md:text-3xl lg:text-4xl font-bold text-[#292521] mb-2">Join Imara SACCO</h1>
            <p className="text-[#746C64] text-sm md:text-base">Apply for membership and access your member portal right away</p>
          </div>

          {isAuthenticated && user && !registeredInfo && (
            <div className="mb-5 rounded-xl border border-[#D7BE9D] bg-[#FAF7F1] px-4 py-3 text-xs text-[#493326]">
              Currently signed in as <strong>{user.email}</strong>. Submitting this form will register a new member account for sign-in.
            </div>
          )}

          {registeredInfo ? (
            <div className="rounded-2xl border border-[#287A52]/30 bg-[#ECFDF3] p-6 text-center space-y-4">
              <div className="mx-auto w-12 h-12 rounded-full bg-[#287A52] text-white flex items-center justify-center">
                <CheckCircle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-[#292521]">Membership Account Ready</h2>
                <p className="text-sm text-[#287A52] font-medium">
                  Welcome to Imara SACCO! Your member account is active.
                </p>
                {registeredInfo.memberNumber && (
                  <p className="text-xs font-mono-id text-[#493326] pt-1">
                    Member Number: {registeredInfo.memberNumber} · Email: {registeredInfo.email}
                  </p>
                )}
              </div>
              <p className="text-xs text-[#746C64]">
                Redirecting you to sign in so you can access your Member Dashboard...
              </p>
              <button
                type="button"
                onClick={() =>
                  navigate('/login', {
                    replace: true,
                    state: {
                      prefillEmail: registeredInfo.email,
                      justRegistered: true,
                      memberNumber: registeredInfo.memberNumber,
                    },
                  })
                }
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#493326] hover:bg-[#33231A] text-white text-sm font-semibold transition-colors"
              >
                Sign In to Member Dashboard
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
            {submitError && (
              <div
                role="alert"
                aria-live="assertive"
                className="flex items-start gap-2.5 rounded-xl border border-[#F04438]/40 bg-[#FEF3F2] px-4 py-3 text-sm text-[#912018]"
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#B42318]" />
                <div>
                  <p className="font-semibold">Unable to complete application</p>
                  <p className="text-xs mt-0.5">{submitError}</p>
                </div>
              </div>
            )}

            {/* Personal Information */}
            <div>
              <h3 className="text-base md:text-lg font-semibold text-[#292521] mb-4 flex items-center gap-2 pb-2 border-b border-[#E8E1D8]">
                <User className="w-5 h-5 text-[#79563F]" />
                Personal Information
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                {/* First Name */}
                <div className="min-w-0">
                  <label htmlFor="reg-firstName" className="block text-sm font-medium text-[#292521] mb-2">First Name</label>
                  <input
                    id="reg-firstName"
                    {...register('firstName')}
                    type="text"
                    placeholder="e.g. Wanjiku"
                    className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl px-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                  />
                  {errors.firstName && <p className="mt-1 text-sm text-[#B42318]">{errors.firstName.message}</p>}
                </div>

                {/* Last Name */}
                <div className="min-w-0">
                  <label htmlFor="reg-lastName" className="block text-sm font-medium text-[#292521] mb-2">Last Name</label>
                  <input
                    id="reg-lastName"
                    {...register('lastName')}
                    type="text"
                    placeholder="e.g. Kamau"
                    className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl px-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                  />
                  {errors.lastName && <p className="mt-1 text-sm text-[#B42318]">{errors.lastName.message}</p>}
                </div>

                {/* Email */}
                <div className="min-w-0">
                  <label htmlFor="reg-email" className="block text-sm font-medium text-[#292521] mb-2">Email Address</label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#746C64]" />
                    <input
                      id="reg-email"
                      {...register('email')}
                      type="email"
                      placeholder="name@example.com"
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                    />
                  </div>
                  {errors.email && <p className="mt-1 text-sm text-[#B42318]">{errors.email.message}</p>}
                </div>

                {/* Phone */}
                <div className="min-w-0">
                  <label htmlFor="reg-phone" className="block text-sm font-medium text-[#292521] mb-2">Phone Number</label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#746C64]" />
                    <input
                      id="reg-phone"
                      {...register('phone')}
                      type="tel"
                      placeholder="0712345678"
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-4 py-3 text-[#292521] font-mono-id focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                    />
                  </div>
                  {errors.phone && <p className="mt-1 text-sm text-[#B42318]">{errors.phone.message}</p>}
                </div>

                {/* National ID */}
                <div className="min-w-0">
                  <label htmlFor="reg-nationalId" className="block text-sm font-medium text-[#292521] mb-2">National ID</label>
                  <div className="relative">
                    <CreditCard className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#746C64]" />
                    <input
                      id="reg-nationalId"
                      {...register('nationalId')}
                      type="text"
                      inputMode="numeric"
                      maxLength={9}
                      placeholder="e.g. 31849205 (7-9 digits)"
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-4 py-3 text-[#292521] font-mono-id focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                    />
                  </div>
                  {errors.nationalId && <p className="mt-1 text-sm text-[#B42318]">{errors.nationalId.message}</p>}
                </div>

                {/* Date of Birth */}
                <div className="min-w-0">
                  <label htmlFor="reg-dob" className="block text-sm font-medium text-[#292521] mb-2">Date of Birth</label>
                  <input
                    id="reg-dob"
                    {...register('dateOfBirth')}
                    type="date"
                    max={todayMaxDate}
                    className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl px-4 py-3 text-[#292521] [color-scheme:light] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                  />
                  {errors.dateOfBirth && <p className="mt-1 text-sm text-[#B42318]">{errors.dateOfBirth.message}</p>}
                </div>

                {/* Address */}
                <div className="md:col-span-2 min-w-0">
                  <label htmlFor="reg-address" className="block text-sm font-medium text-[#292521] mb-2">Physical Address</label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3 top-3.5 w-5 h-5 text-[#746C64]" />
                    <textarea
                      id="reg-address"
                      {...register('address')}
                      rows="2"
                      placeholder="e.g. Kisii Town, Kisii County"
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition resize-none"
                    />
                  </div>
                  {errors.address && <p className="mt-1 text-sm text-[#B42318]">{errors.address.message}</p>}
                </div>

                {/* Password */}
                <div className="min-w-0">
                  <label htmlFor="reg-password" className="block text-sm font-medium text-[#292521] mb-2">Password</label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      {...register('password')}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder=""
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-4 pr-11 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#746C64] hover:text-[#292521] transition"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {errors.password && <p className="mt-1 text-sm text-[#B42318]">{errors.password.message}</p>}
                </div>

                {/* Confirm Password */}
                <div className="min-w-0">
                  <label htmlFor="reg-confirmPassword" className="block text-sm font-medium text-[#292521] mb-2">Confirm Password</label>
                  <div className="relative">
                    <input
                      id="reg-confirmPassword"
                      {...register('confirmPassword')}
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder=""
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-4 pr-11 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#746C64] hover:text-[#292521] transition"
                    >
                      {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {errors.confirmPassword && <p className="mt-1 text-sm text-[#B42318]">{errors.confirmPassword.message}</p>}
                </div>
              </div>
            </div>

            {/* Honeypot anti-bot field (hidden from real users) */}
            <input
              {...register('_gotcha')}
              type="text"
              tabIndex={-1}
              autoComplete="new-password"
              aria-hidden="true"
              style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', opacity: 0 }}
            />

            {/* Submit Button */}
            <Button
              type="submit"
              loading={isSubmitting}
              className="w-full bg-[#493326] hover:bg-[#5E4232] text-white font-semibold py-3 rounded-xl transition-all"
            >
              <CheckCircle className="w-5 h-5 inline mr-2" />
              {isSubmitting ? 'Submitting Application...' : 'Submit Application'}
            </Button>

            {/* Info Note */}
            <div className="bg-[#FAF7F1] border border-[#D7BE9D] rounded-xl p-4">
              <p className="text-[#493326] text-sm">
                <strong>Note:</strong> Once submitted, your membership account is created and ready—sign in on the next step to access your Member Portal.
              </p>
            </div>
          </form>
          )}

          {/* Login Link */}
          <p className="text-center text-[#746C64] text-sm mt-6">
            Already have an account?{' '}
            <Link to="/login" className="text-[#493326] hover:text-[#79563F] font-semibold transition">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

export default MemberRegister

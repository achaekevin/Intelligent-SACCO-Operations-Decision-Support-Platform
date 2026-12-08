import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useDispatch } from 'react-redux'
import { toast } from 'react-toastify'
import { Eye, EyeOff, Mail, Lock, Users, Handshake, TrendingUp, Shield, BarChart3, Building2, AlertCircle } from 'lucide-react'
import { loginUser, clearError } from '../../redux/slices/authSlice'
import Button from '../../components/common/Button'
import { ROLES } from '../../constants/roles'
import ImaraLogo from '../../components/common/ImaraLogo'
import { loginSchema, applyServerLoginError } from '../../utils/loginError'

// All 47 counties in Kenya
const kenyanCounties = [
  'Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret', 'Thika', 'Malindi', 'Kitale',
  'Garissa', 'Kakamega', 'Machakos', 'Meru', 'Nyeri', 'Kisii', 'Kericho', 'Embu',
  'Migori', 'Homa Bay', 'Narok', 'Kiambu', 'Kajiado', 'Murang\'a', 'Nyandarua', 'Nyamira',
  'Kirinyaga', 'Laikipia', 'Nandi', 'Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet',
  'Isiolo', 'Kajiado', 'Kericho', 'Kilifi', 'Kirinyaga', 'Kwale', 'Lamu', 'Mandera',
  'Marsabit', 'Samburu', 'Siaya', 'Taita-Taveta', 'Tana River', 'Trans-Nzoia', 'Turkana',
  'Uasin Gishu', 'Vihiga', 'Wajir', 'West Pokot'
]

const partners = [
  { 
    name: 'Unity Credit Partners',
    subtitle: 'Trusted by 1000+ SACCOs Across Kenya',
    icon: Building2,
    baseMembers: 8500
  },
  { 
    name: 'Community Growth Fund',
    subtitle: 'Trusted by 1000+ SACCOs Across Kenya',
    icon: Users,
    baseMembers: 6500
  },
  { 
    name: 'SME Business Co-op',
    subtitle: 'Trusted by 1000+ SACCOs Across Kenya',
    icon: TrendingUp,
    baseMembers: 2300
  },
  { 
    name: 'Heritage Credit Union',
    subtitle: 'Trusted by 1000+ SACCOs Across Kenya',
    icon: Shield,
    baseMembers: 8600
  },
]

const features = [
  { 
    icon: Users, 
    title: 'Member Management', 
    description: 'Secure member data, savings records, and dividend history',
    color: 'from-[#493326] to-[#79563F]',
    bgColor: 'bg-[#493326]'
  },
  { 
    icon: Handshake, 
    title: 'Loan & Credit Services', 
    description: 'Streamline applications, approvals, and repayment tracking',
    color: 'from-[#79563F] to-[#D7BE9D]',
    bgColor: 'bg-[#79563F]'
  },
  { 
    icon: BarChart3, 
    title: 'Financial Reporting', 
    description: 'Analyze performance, manage risks, and ensure compliance',
    color: 'from-[#287A52] to-[#287A52]',
    bgColor: 'bg-[#287A52]'
  },
]

const Login = () => {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const location = useLocation()
  const [showPassword, setShowPassword] = useState(false)
  const [countyIndices, setCountyIndices] = useState([0, 12, 24, 36])
  const [loginError, setLoginError] = useState(null)
  const [mfaRequired, setMfaRequired] = useState(false)
  const [otpCode, setOtpCode] = useState('')

  const { register, handleSubmit, setError, clearErrors, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(loginSchema),
  })

  useEffect(() => {
    dispatch(clearError())
    return () => {
      dispatch(clearError())
    }
  }, [dispatch])

  // Auto-rotate counties every 3 seconds
  useEffect(() => {
    const interval = window.setInterval(() => {
      setCountyIndices(prev => prev.map(index => (index + 1) % kenyanCounties.length))
    }, 3000)

    return () => window.clearInterval(interval)
  }, [])

  const clearFeedbackForField = (field) => {
    if (loginError) setLoginError(null)
    dispatch(clearError())
    clearErrors(field)
  }

  const emailRegister = register('email', {
    onChange: () => clearFeedbackForField('email'),
  })

  const passwordRegister = register('password', {
    onChange: () => clearFeedbackForField('password'),
  })

  const onSubmit = async (data) => {
    setLoginError(null)
    dispatch(clearError())
    clearErrors()
    try {
      const payload = {
        ...data,
        ...(mfaRequired && otpCode.trim() ? { otpCode: otpCode.trim() } : {}),
      }
      const result = await dispatch(loginUser(payload))
      if (result?.mfaRequired) {
        setMfaRequired(true)
        toast.info(result.message || 'Enter the 6-digit authenticator code to continue.')
        return
      }
      const user = result
      const firstName = user.firstName || user.name?.split(' ')[0] || 'User'
      toast.success(`Welcome back, ${firstName}!`)
      const dest = user.role === ROLES.MEMBER ? '/portal' : (location.state?.from?.pathname || '/dashboard')
      navigate(dest, { replace: true })
    } catch (err) {
      const message = applyServerLoginError(err, setError)
      if (/authenticator|otp|2fa|totp/i.test(message)) {
        setMfaRequired(true)
      }
      setLoginError(message)
      toast.error(message, { toastId: 'login-error' })
    }
  }

  return (
    <div className="h-screen w-full relative overflow-hidden">
      {/* Background Image - Kenyan Shillings Savings */}
      <div 
        className="absolute inset-0 bg-cover bg-center contrast-125 brightness-95 saturate-110"
        style={{
          backgroundImage: `url('/assets/feature-savings-kes.webp')`,
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-br from-[#292521]/55 via-[#493326]/35 to-[#292521]/65"></div>
      </div>

      <div className="relative z-10 h-full flex flex-col lg:flex-row">
        {/* Left Side - Hero Content */}
        <div className="flex-1 flex flex-col justify-between p-4 md:p-6 lg:p-8 overflow-y-auto">
          {/* Top Section - Logo & Title */}
          <div className="space-y-3">
            {/* Logo */}
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 md:w-10 md:h-10 bg-[#FAF7F1] border border-[#D7BE9D] rounded-lg flex items-center justify-center">
                <ImaraLogo size={20} variant="editorial" />
              </div>
              <div>
                <h2 className="text-white font-bold text-sm md:text-base">Imara SACCO</h2>
                <p className="text-[#FAF7F1]/80 text-[10px]">Empowering Community Finance</p>
              </div>
            </div>

            {/* Main Headline */}
            <div>
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-white leading-tight">
                Elevate Your<br />SACCO Operations
              </h1>
              <p className="text-sm text-[#FAF7F1]/90 mt-2 max-w-lg">
                Join Kenya&apos;s leading co-operatives in streamlining membership, managing loans, and accelerating economic growth.
              </p>
            </div>
          </div>

          {/* Middle Section - Features (Compact) */}
          <div className="space-y-2 my-4">
            {features.map((feature, idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 bg-[#493326]/75 border border-[#D7BE9D]/30 rounded-lg p-3 hover:bg-[#493326]/90 transition-all group"
              >
                <div className="w-10 h-10 bg-[#79563F] rounded-lg flex items-center justify-center flex-shrink-0">
                  <feature.icon className="w-5 h-5 text-[#FAF7F1]" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-white font-semibold text-xs md:text-sm">{feature.title}</h3>
                  <p className="text-[#FAF7F1]/80 text-[10px] md:text-xs truncate">{feature.description}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Bottom - Partners (Compact) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {partners.map((partner, idx) => (
              <div
                key={idx}
                className="bg-[#493326]/75 rounded-lg p-2 border border-[#D7BE9D]/30 hover:bg-[#493326]/90 transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-7 h-7 rounded-lg bg-[#79563F] flex items-center justify-center">
                    <partner.icon className="w-4 h-4 text-[#FAF7F1]" />
                  </div>
                  <h3 className="text-white font-semibold text-[10px] flex-1 truncate">{partner.name}</h3>
                </div>
                <p className="text-[#D7BE9D] text-[9px] truncate">
                  {kenyanCounties[countyIndices[idx]]}, {(partner.baseMembers + Math.floor(Math.random() * 1000)).toLocaleString()}+
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Right Side - Login Panel */}
        <div className="w-full lg:w-[420px] flex items-center justify-center p-4 md:p-6">
          <div className="w-full max-w-md bg-white border border-[#E8E1D8] rounded-2xl p-5 md:p-6 shadow-card">
            {/* Logo */}
            <div className="flex items-center justify-center mb-4">
              <div className="w-14 h-14 bg-[#493326] rounded-2xl flex items-center justify-center">
                <ImaraLogo size={32} variant="editorial" />
              </div>
            </div>

            {/* Header */}
            <div className="text-center mb-5">
              <h2 className="text-xl md:text-2xl font-bold text-[#292521] mb-1">Welcome back to Imara</h2>
              <p className="text-[#746C64] text-xs">Sign in to access your SACCO dashboard</p>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
              {loginError && (
                <div
                  role="alert"
                  aria-live="assertive"
                  data-testid="login-error-alert"
                  className="flex items-start gap-2.5 rounded-lg border border-[#F04438]/40 bg-[#FEF3F2] px-3.5 py-2.5 text-xs text-[#912018]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#B42318]" />
                  <div className="leading-relaxed">
                    <p className="font-semibold">Sign-in failed</p>
                    <p>{loginError}</p>
                  </div>
                </div>
              )}

              {/* Email Field */}
              <div>
                <label className="block text-xs font-medium text-[#292521] mb-1">Email address</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#746C64]" />
                  <input
                    {...emailRegister}
                    type="email"
                    placeholder=""
                    aria-invalid={Boolean(errors.email)}
                    className={`w-full bg-[#FAF7F1] border rounded-lg pl-10 pr-3 py-2.5 text-sm text-[#292521] focus:outline-none focus:ring-2 focus:bg-white transition ${
                      errors.email
                        ? 'border-[#B42318] focus:ring-[#B42318] focus:border-[#B42318]'
                        : 'border-[#E8E1D8] focus:ring-[#79563F] focus:border-[#79563F]'
                    }`}
                  />
                </div>
                {errors.email && <p role="alert" className="mt-1 text-xs font-medium text-[#B42318]">{errors.email.message}</p>}
              </div>

              {/* Password Field */}
              <div>
                <label className="block text-xs font-medium text-[#292521] mb-1">Password <span className="text-[#B42318]">*</span></label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#746C64]" />
                  <input
                    {...passwordRegister}
                    type={showPassword ? 'text' : 'password'}
                    placeholder=""
                    aria-invalid={Boolean(errors.password)}
                    className={`w-full bg-[#FAF7F1] border rounded-lg pl-10 pr-10 py-2.5 text-sm text-[#292521] focus:outline-none focus:ring-2 focus:bg-white transition ${
                      errors.password
                        ? 'border-[#B42318] focus:ring-[#B42318] focus:border-[#B42318]'
                        : 'border-[#E8E1D8] focus:ring-[#79563F] focus:border-[#79563F]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#746C64] hover:text-[#292521] transition"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {errors.password && <p role="alert" className="mt-1 text-xs font-medium text-[#B42318]">{errors.password.message}</p>}
              </div>

              {/* Show Password Checkbox */}
              <div className="flex items-center justify-end">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-[#746C64]">
                  <input
                    type="checkbox"
                    checked={showPassword}
                    onChange={(e) => setShowPassword(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-[#E8E1D8] text-[#493326] focus:ring-[#79563F]"
                  />
                  Show password
                </label>
              </div>

              {/* Optional 6-digit Authenticator OTP when account requires 2FA */}
              {mfaRequired && (
                <div>
                  <label className="block text-xs font-semibold text-[#292521] mb-1.5">
                    Two-Factor Authenticator Code (6 digits)
                  </label>
                  <div className="relative">
                    <Shield size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#746C64]" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      autoFocus
                      className="w-full pl-9 pr-3 py-2 text-sm border border-[#E8E1D8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#79563F]/20 focus:border-[#79563F] bg-[#FAF7F1] text-[#292521] tracking-widest font-mono"
                    />
                  </div>
                </div>
              )}

              {/* Honeypot anti-bot field (hidden from real users) */}
              <input
                {...register('companyWebsite')}
                type="text"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="sr-only"
              />

              {/* Submit Button */}
              <Button
                type="submit"
                loading={isSubmitting}
                className="w-full bg-[#493326] hover:bg-[#5E4232] text-white font-semibold py-2.5 text-sm rounded-lg transition-all"
              >
                Sign in
              </Button>
            </form>

            {/* Forgot Password */}
            <div className="text-center mt-3">
              <Link to="/forgot-password" className="text-xs text-[#79563F] hover:text-[#493326] font-medium transition">
                Forgot your password?
              </Link>
            </div>

            {/* Divider */}
            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#E8E1D8]"></div>
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="px-3 bg-white text-[#746C64]">New to Imara?</span>
              </div>
            </div>

            {/* Membership Link */}
            <div>
              <Link 
                to="/join-member" 
                className="block w-full text-center bg-[#F1ECE4] hover:bg-[#E8E1D8] text-[#292521] font-medium py-2 text-xs rounded-lg transition"
              >
                Apply for Membership
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Login

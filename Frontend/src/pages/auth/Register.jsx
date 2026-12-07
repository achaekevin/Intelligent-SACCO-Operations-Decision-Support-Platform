import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Eye, EyeOff, Mail, Lock, Building2, Phone, MapPin, User, ArrowLeft, CheckCircle } from 'lucide-react'
import Button from '../../components/common/Button'
import axios from 'axios'

const schema = yup.object({
  // Organization Details
  organizationName: yup.string().required('SACCO name is required').min(3, 'Name must be at least 3 characters'),
  organizationEmail: yup.string().email('Enter a valid email').required('Organization email is required'),
  organizationPhone: yup.string().required('Phone number is required'),
  address: yup.string().required('Address is required'),
  
  // Admin User Details
  firstName: yup.string().required('First name is required'),
  lastName: yup.string().required('Last name is required'),
  email: yup.string().email('Enter a valid email').required('Admin email is required'),
  phone: yup.string().required('Admin phone is required'),
  password: yup.string().min(8, 'Password must be at least 8 characters').required('Password is required'),
  confirmPassword: yup.string()
    .oneOf([yup.ref('password')], 'Passwords must match')
    .required('Confirm password is required'),
})

const Register = () => {
  const navigate = useNavigate()
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
  })

  const onSubmit = async (data) => {
    try {
      const payload = {
        // Organization data
        name: data.organizationName,
        email: data.organizationEmail,
        phone: data.organizationPhone,
        address: data.address,
        
        // Admin user data
        adminFirstName: data.firstName,
        adminLastName: data.lastName,
        adminEmail: data.email,
        adminPhone: data.phone,
        adminPassword: data.password,
        companyWebsite: data.companyWebsite || '',
      }

      const response = await axios.post(`${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/v1/organizations/register`, payload)
      
      toast.success('SACCO registered successfully! Please check your email to verify your account.')
      
      // Redirect to login after 2 seconds
      setTimeout(() => {
        navigate('/login')
      }, 2000)
    } catch (err) {
      const message = err.response?.data?.message || 'Registration failed. Please try again.'
      toast.error(message)
    }
  }

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#F8F6F2] flex items-center justify-center px-4 py-8 sm:py-12">
      <div className="pointer-events-none absolute top-0 left-0 right-0 h-2 bg-brand-gradient" />

      <div className="relative z-10 w-full max-w-4xl">
        {/* Back to Login Link */}
        <Link to="/login" className="inline-flex items-center gap-2 text-[#746C64] hover:text-[#493326] mb-4 md:mb-6 transition text-sm md:text-base font-medium">
          <ArrowLeft className="w-4 h-4" />
          Back to login
        </Link>

        {/* Registration Card */}
        <div className="bg-white rounded-3xl p-6 md:p-12 border border-[#E8E1D8] shadow-card">
          {/* Header */}
          <div className="text-center mb-6 md:mb-8">
            <div className="flex items-center justify-center mb-4">
              <div className="w-12 h-12 md:w-16 md:h-16 bg-[#493326] rounded-2xl flex items-center justify-center">
                <Building2 className="w-6 h-6 md:w-8 md:h-8 text-[#FAF7F1]" />
              </div>
            </div>
            <h1 className="text-2xl md:text-3xl lg:text-4xl font-bold text-[#292521] mb-2">Register Your SACCO</h1>
            <p className="text-[#746C64] text-sm md:text-base">Create your SACCO organization workspace and administrator account</p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
            {/* Organization Details Section */}
            <div>
              <h3 className="text-lg font-semibold text-[#292521] mb-4 flex items-center gap-2 pb-2 border-b border-[#E8E1D8]">
                <Building2 className="w-5 h-5 text-[#79563F]" />
                Organization Details
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                {/* Organization Name */}
                <div className="md:col-span-2 min-w-0">
                  <label className="block text-sm font-medium text-[#292521] mb-2">SACCO Name</label>
                  <input
                    {...register('organizationName')}
                    type="text"
                    placeholder=""
                    className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl px-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                  />
                  {errors.organizationName && <p className="mt-1 text-sm text-[#B42318]">{errors.organizationName.message}</p>}
                </div>

                {/* Organization Email */}
                <div className="min-w-0">
                  <label className="block text-sm font-medium text-[#292521] mb-2">Organization Email</label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#746C64]" />
                    <input
                      {...register('organizationEmail')}
                      type="email"
                      placeholder=""
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                    />
                  </div>
                  {errors.organizationEmail && <p className="mt-1 text-sm text-[#B42318]">{errors.organizationEmail.message}</p>}
                </div>

                {/* Organization Phone */}
                <div className="min-w-0">
                  <label className="block text-sm font-medium text-[#292521] mb-2">Phone Number</label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#746C64]" />
                    <input
                      {...register('organizationPhone')}
                      type="tel"
                      placeholder=""
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                    />
                  </div>
                  {errors.organizationPhone && <p className="mt-1 text-sm text-[#B42318]">{errors.organizationPhone.message}</p>}
                </div>

                {/* Address */}
                <div className="md:col-span-2 min-w-0">
                  <label className="block text-sm font-medium text-[#292521] mb-2">Physical Address</label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3 top-3.5 w-5 h-5 text-[#746C64]" />
                    <textarea
                      {...register('address')}
                      rows="2"
                      placeholder=""
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition resize-none"
                    />
                  </div>
                  {errors.address && <p className="mt-1 text-sm text-[#B42318]">{errors.address.message}</p>}
                </div>
              </div>
            </div>

            {/* Admin User Details Section */}
            <div>
              <h3 className="text-lg font-semibold text-[#292521] mb-4 flex items-center gap-2 pb-2 border-b border-[#E8E1D8]">
                <User className="w-5 h-5 text-[#79563F]" />
                Administrator Details
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                {/* First Name */}
                <div className="min-w-0">
                  <label className="block text-sm font-medium text-[#292521] mb-2">First Name</label>
                  <input
                    {...register('firstName')}
                    type="text"
                    placeholder=""
                    className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl px-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                  />
                  {errors.firstName && <p className="mt-1 text-sm text-[#B42318]">{errors.firstName.message}</p>}
                </div>

                {/* Last Name */}
                <div className="min-w-0">
                  <label className="block text-sm font-medium text-[#292521] mb-2">Last Name</label>
                  <input
                    {...register('lastName')}
                    type="text"
                    placeholder=""
                    className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl px-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                  />
                  {errors.lastName && <p className="mt-1 text-sm text-[#B42318]">{errors.lastName.message}</p>}
                </div>

                {/* Admin Email */}
                <div className="min-w-0">
                  <label className="block text-sm font-medium text-[#292521] mb-2">Email Address</label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#746C64]" />
                    <input
                      {...register('email')}
                      type="email"
                      placeholder=""
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                    />
                  </div>
                  {errors.email && <p className="mt-1 text-sm text-[#B42318]">{errors.email.message}</p>}
                </div>

                {/* Admin Phone */}
                <div className="min-w-0">
                  <label className="block text-sm font-medium text-[#292521] mb-2">Phone Number</label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#746C64]" />
                    <input
                      {...register('phone')}
                      type="tel"
                      placeholder=""
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-4 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
                    />
                  </div>
                  {errors.phone && <p className="mt-1 text-sm text-[#B42318]">{errors.phone.message}</p>}
                </div>

                {/* Password */}
                <div className="min-w-0">
                  <label className="block text-sm font-medium text-[#292521] mb-2">Password</label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#746C64]" />
                    <input
                      {...register('password')}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder=""
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-11 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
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
                  <label className="block text-sm font-medium text-[#292521] mb-2">Confirm Password</label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#746C64]" />
                    <input
                      {...register('confirmPassword')}
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder=""
                      className="w-full bg-[#FAF7F1] border border-[#E8E1D8] rounded-xl pl-11 pr-11 py-3 text-[#292521] focus:outline-none focus:ring-2 focus:ring-[#79563F] focus:border-[#79563F] focus:bg-white transition"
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
              className="w-full bg-[#493326] hover:bg-[#5E4232] text-white font-semibold py-3 rounded-xl transition-all"
            >
              <CheckCircle className="w-5 h-5 inline mr-2" />
              Register SACCO
            </Button>

            {/* Terms */}
            <p className="text-center text-[#746C64] text-sm">
              By registering, you agree to our{' '}
              <Link to="/terms" className="text-[#79563F] hover:text-[#493326] underline underline-offset-4">Terms of Service</Link>
              {' '}and{' '}
              <Link to="/privacy" className="text-[#79563F] hover:text-[#493326] underline underline-offset-4">Privacy Policy</Link>
            </p>
          </form>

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

export default Register

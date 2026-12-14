import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { toast } from 'react-toastify';
import { motion, AnimatePresence } from 'framer-motion';
import { Eye, EyeOff, Mail, Lock, Shield, CheckCircle, TrendingUp, Users, Building2, AlertCircle } from 'lucide-react';
import { loginUser, clearError } from '../../redux/slices/authSlice';
import { resolvePostLoginRoute } from '../../constants/roles';
import ImaraLogo from '../../components/common/ImaraLogo';
import { loginSchema, applyServerLoginError } from '../../utils/loginError';

const AnimatedLogin = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [currentSection, setCurrentSection] = useState(0);
  const [loginError, setLoginError] = useState(null);

  const prefillEmail = location.state?.prefillEmail || '';
  const justRegistered = Boolean(location.state?.justRegistered);
  const memberNumber = location.state?.memberNumber || '';

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(loginSchema),
    defaultValues: { email: prefillEmail, password: '' },
  });

  useEffect(() => {
    if (prefillEmail) {
      setValue('email', prefillEmail);
    }
  }, [prefillEmail, setValue]);

  useEffect(() => {
    dispatch(clearError());
    return () => {
      dispatch(clearError());
    };
  }, [dispatch]);

  // Cycle through sections - removed stats section
  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentSection((prev) => (prev + 1) % 3); // 3 sections: hero, features, trust
    }, 5000); // Change every 5 seconds

    return () => window.clearInterval(interval);
  }, []);

  const clearFeedbackForField = (field) => {
    if (loginError) setLoginError(null);
    dispatch(clearError());
    clearErrors(field);
  };

  const emailRegister = register('email', {
    onChange: () => clearFeedbackForField('email'),
  });

  const passwordRegister = register('password', {
    onChange: () => clearFeedbackForField('password'),
  });

  const onSubmit = async (data) => {
    setLoginError(null);
    dispatch(clearError());
    clearErrors();
    try {
      const result = await dispatch(loginUser(data));
      if (result?.mfaRequired) {
        setMfaRequired(true);
        toast.info('Enter the 6-digit code from your authenticator app.');
        return;
      }
      const firstName = result.firstName || result.name?.split(' ')[0] || 'User';
      toast.success(`Welcome back, ${firstName}!`);
      const dest = resolvePostLoginRoute(result.role, location.state?.from?.pathname);
      navigate(dest, { replace: true });
    } catch (err) {
      const message = applyServerLoginError(err, setError);
      setLoginError(message);
      toast.error(message, { toastId: 'login-error' });
    }
  };

  const features = [
    { title: 'Member Management', desc: 'Digital member records and profiles', icon: Users },
    { title: 'Savings & Loans', desc: 'Track contributions and credit services', icon: TrendingUp },
    { title: 'Real-time Reports', desc: 'Financial statements and analytics', icon: Building2 },
    { title: 'Secure Access', desc: 'Role-based permissions and audit logs', icon: Shield },
  ];

  const trustBadges = [
    { label: 'Encrypted Data', icon: Shield },
    { label: 'Audit Trail', icon: CheckCircle },
    { label: 'Secure Login', icon: Lock },
  ];

  // Animation variants
  const fadeIn = {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { duration: 0.8 } }
  };

  const slideUp = {
    hidden: { opacity: 0, y: 50 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.8, ease: 'easeOut' } }
  };

  const slideLeft = {
    hidden: { opacity: 0, x: -50 },
    visible: { opacity: 1, x: 0, transition: { duration: 0.8, ease: 'easeOut' } }
  };

  const staggerContainer = {
    visible: {
      transition: {
        staggerChildren: 0.1
      }
    }
  };

  return (
    <div className="min-h-dvh w-full grid grid-cols-1 lg:grid-cols-2 bg-[#F8F6F2] dark:bg-ink-900">
      {/* Left Section - Image & Brand Showcase */}
      <div className="relative overflow-hidden flex flex-col justify-between p-6 sm:p-8 lg:p-12 min-h-[200px] sm:min-h-[240px] lg:min-h-dvh bg-[#493326]">
        {/* Background Image Scoped Exclusively to Left Section */}
        <div className="absolute inset-0">
          <img
            src="/assets/feature-savings-kes.webp"
            alt="Counting Kenyan Shillings 1000 banknotes"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = '/assets/hero-african-finance-team.webp';
            }}
            className="w-full h-full object-cover object-center opacity-100 contrast-125 brightness-95 saturate-110"
          />
          {/* Subtle contrast scrim preserving clear banknote detail and text legibility */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#292521]/55 via-[#493326]/35 to-[#292521]/65" />
        </div>

        {/* Brand */}
        <motion.div
          className="relative z-10 flex items-center gap-2.5"
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <Link to="/" className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7BE9D]">
            <div className="w-10 h-10 bg-[#FAF7F1] border border-[#D7BE9D] rounded-lg flex items-center justify-center">
              <ImaraLogo size={24} variant="editorial" />
            </div>
            <div>
              <h2 className="text-white font-bold text-base">Imara SACCO</h2>
              <p className="text-[#FAF7F1] text-xs">Member Savings &amp; Credit Portal</p>
            </div>
          </Link>
        </motion.div>

        {/* Animated Sections */}
        <div className="relative z-10 flex-1 hidden lg:flex items-center justify-center py-8">
          <AnimatePresence mode="wait">
            {/* Section 1: Hero Text */}
            {currentSection === 0 && (
              <motion.div
                key="hero"
                initial="hidden"
                animate="visible"
                exit={{ opacity: 0, y: -50 }}
                variants={fadeIn}
                className="text-center max-w-xl"
              >
                <motion.h1
                  className="text-4xl font-bold text-white mb-4 drop-shadow-md"
                  variants={slideUp}
                >
                  Cooperative Financial Management
                </motion.h1>
                <motion.p
                  className="text-lg text-[#FAF7F1] drop-shadow-sm"
                  variants={slideUp}
                >
                  Streamline member savings, loan applications, and financial ledgers across every branch
                </motion.p>
              </motion.div>
            )}

            {/* Section 2: Features */}
            {currentSection === 1 && (
              <motion.div
                key="features"
                variants={staggerContainer}
                initial="hidden"
                animate="visible"
                exit={{ opacity: 0, x: -50 }}
                className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-xl w-full"
              >
                {features.map((feature, idx) => (
                  <motion.div
                    key={idx}
                    variants={slideLeft}
                    className="landing-glass-champagne rounded-xl p-5"
                  >
                    <feature.icon size={28} className="text-[#D7BE9D] mb-3" />
                    <h3 className="text-white font-semibold mb-1 text-sm">{feature.title}</h3>
                    <p className="text-[#FAF7F1]/85 text-xs">{feature.desc}</p>
                  </motion.div>
                ))}
              </motion.div>
            )}

            {/* Section 3: Trust Badges */}
            {currentSection === 2 && (
              <motion.div
                key="trust"
                variants={staggerContainer}
                initial="hidden"
                animate="visible"
                exit={{ opacity: 0, y: 50 }}
                className="flex flex-wrap justify-center gap-4 max-w-xl"
              >
                {trustBadges.map((badge, idx) => (
                  <motion.div
                    key={idx}
                    variants={fadeIn}
                    className="landing-glass-champagne rounded-xl px-6 py-4 flex items-center gap-3"
                  >
                    <badge.icon size={24} className="text-[#D7BE9D]" />
                    <div className="text-white font-medium text-sm">{badge.label}</div>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Mobile Tagline */}
        <div className="relative z-10 lg:hidden pt-4">
          <h1 className="text-xl sm:text-2xl font-bold text-white">
            Cooperative Financial Management
          </h1>
          <p className="text-xs sm:text-sm text-[#FAF7F1]/85 mt-1">
            Streamline your SACCO operations with our comprehensive management system
          </p>
        </div>
      </div>

      {/* Right Section - Login Form */}
      <div className="flex items-center justify-center p-6 sm:p-10 lg:p-12 bg-[#F8F6F2] dark:bg-ink-900">
        <motion.div
          className="w-full max-w-md bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 rounded-2xl p-6 sm:p-8 shadow-card"
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6 }}
        >
          {/* Logo */}
          <motion.div
            className="flex items-center justify-center mb-5"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5 }}
          >
            <div className="w-14 h-14 bg-[#493326] rounded-2xl flex items-center justify-center">
              <ImaraLogo size={32} variant="editorial" />
            </div>
          </motion.div>

          {/* Header */}
          <motion.div
            className="text-center mb-5"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <h2 className="text-2xl font-bold text-[#292521] dark:text-white mb-1">Welcome Back</h2>
            <p className="text-[#746C64] dark:text-ink-300 text-xs">Sign in to access your dashboard</p>
          </motion.div>

          {/* Form */}
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            {justRegistered && !loginError && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-lg border border-[#287A52]/35 bg-[#ECFDF3] px-3.5 py-2.5 text-xs text-[#195438]"
              >
                <CheckCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#287A52]" />
                <div className="leading-relaxed">
                  <p className="font-semibold">Membership account ready</p>
                  <p>
                    {memberNumber ? `Member ${memberNumber} is active. ` : 'Your member account is active. '}
                    Enter your password below to sign in to your Member Dashboard.
                  </p>
                </div>
              </div>
            )}

            {loginError && (
              <div
                role="alert"
                aria-live="assertive"
                data-testid="login-error-alert"
                className="flex items-start gap-2.5 rounded-lg border border-[#F04438]/40 bg-[#FEF3F2] dark:bg-[#B42318]/20 px-3.5 py-2.5 text-xs text-[#912018] dark:text-[#FCA5A5]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#B42318] dark:text-[#F87171]" />
                <div className="leading-relaxed">
                  <p className="font-semibold">Sign-in failed</p>
                  <p>{loginError}</p>
                </div>
              </div>
            )}

            {/* Email Field */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 }}
            >
              <label htmlFor="login-email" className="block text-xs font-medium text-[#292521] dark:text-ink-200 mb-1">Email address</label>
              <div className="relative group">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#746C64] group-focus-within:text-[#79563F] transition-colors" />
                <input
                  id="login-email"
                  {...emailRegister}
                  type="email"
                  placeholder=""
                  aria-invalid={Boolean(errors.email)}
                  className={`w-full bg-[#FAF7F1] dark:bg-ink-900 border rounded-lg pl-10 pr-3 py-2.5 text-sm text-[#292521] dark:text-white placeholder:text-[#746C64] dark:placeholder:text-ink-300 focus:outline-none focus:ring-2 focus:bg-white dark:focus:bg-ink-800 transition-colors ${
                    errors.email
                      ? 'border-[#B42318] dark:border-[#F04438] focus:ring-[#B42318] focus:border-[#B42318]'
                      : 'border-[#E8E1D8] dark:border-ink-600 focus:ring-[#79563F] focus:border-[#79563F]'
                  }`}
                />
              </div>
              {errors.email && (
                <p role="alert" className="mt-1 text-xs font-medium text-[#B42318] dark:text-[#FCA5A5]">
                  {errors.email.message}
                </p>
              )}
            </motion.div>

            {/* Password Field */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.4 }}
            >
              <label htmlFor="login-password" className="block text-xs font-medium text-[#292521] dark:text-ink-200 mb-1">Password</label>
              <div className="relative group">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#746C64] group-focus-within:text-[#79563F] transition-colors" />
                <input
                  id="login-password"
                  {...passwordRegister}
                  type={showPassword ? 'text' : 'password'}
                  placeholder=""
                  aria-invalid={Boolean(errors.password)}
                  className={`w-full bg-[#FAF7F1] dark:bg-ink-900 border rounded-lg pl-10 pr-10 py-2.5 text-sm text-[#292521] dark:text-white placeholder:text-[#746C64] dark:placeholder:text-ink-300 focus:outline-none focus:ring-2 focus:bg-white dark:focus:bg-ink-800 transition-colors ${
                    errors.password
                      ? 'border-[#B42318] dark:border-[#F04438] focus:ring-[#B42318] focus:border-[#B42318]'
                      : 'border-[#E8E1D8] dark:border-ink-600 focus:ring-[#79563F] focus:border-[#79563F]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#746C64] hover:text-[#292521] dark:hover:text-ink-200 transition"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.password && (
                <p role="alert" className="mt-1 text-xs font-medium text-[#B42318] dark:text-[#FCA5A5]">
                  {errors.password.message}
                </p>
              )}
            </motion.div>

            {/* Show Password Checkbox */}
            <div className="flex items-center justify-end">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-[#746C64] dark:text-ink-300">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-[#E8E1D8] text-[#493326] focus:ring-[#79563F]"
                />
                Show password
              </label>
            </div>

            {/* Optional Two-Factor Authenticator Code */}
            {mfaRequired && (
              <div>
                <label htmlFor="login-otp" className="block text-xs font-medium text-[#292521] dark:text-ink-200 mb-1">
                  Authenticator 6-digit Code
                </label>
                <div className="relative">
                  <Shield className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#746C64]" />
                  <input
                    id="login-otp"
                    {...register('otpCode')}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="000000"
                    className="w-full bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-600 rounded-lg pl-10 pr-3 py-2.5 text-sm font-mono tracking-widest text-[#292521] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#79563F]"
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
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
            >
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-[#493326] hover:bg-[#5E4232] text-white font-semibold py-2.5 text-sm rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Signing in...' : mfaRequired ? 'Verify & Sign in' : 'Sign in'}
              </button>
            </motion.div>
          </form>

          {/* Forgot Password */}
          <div className="text-center mt-4">
            <Link to="/forgot-password" className="text-xs text-[#79563F] hover:text-[#493326] dark:text-[#D7BE9D] font-medium transition">
              Forgot your password?
            </Link>
          </div>

          {/* Divider */}
          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#E8E1D8] dark:border-ink-600"></div>
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-3 bg-white dark:bg-ink-800 text-[#746C64] dark:text-ink-300">New to Imara?</span>
            </div>
          </div>

          {/* Membership Link */}
          <div>
            <Link
              to="/join-member"
              className="block w-full text-center bg-[#F1ECE4] hover:bg-[#E8E1D8] dark:bg-ink-700 dark:hover:bg-ink-600 text-[#292521] dark:text-ink-100 font-medium py-2 text-xs rounded-lg transition"
            >
              Apply for Membership
            </Link>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default AnimatedLogin;

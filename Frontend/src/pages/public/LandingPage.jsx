import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MotionConfig, motion } from 'framer-motion';
import {
  ArrowRight,
  Users,
  Wallet,
  FileCheck2,
  BarChart3,
  Check,
  Mail,
  Phone,
  MapPin,
  Clock,
} from 'lucide-react';
import LandingNavbar from '../../components/landing/LandingNavbar';
import HeroDashboardPreview from '../../components/landing/HeroDashboardPreview';
import LandingFooter from '../../components/landing/LandingFooter';

const FEATURES = [
  {
    index: '01',
    title: 'Member Management',
    icon: Users,
    image: '/assets/feature-member-management.webp',
    imageAlt: 'East African SACCO staff assisting a member with account onboarding at the service desk',
    imagePosition: 'object-center',
    description:
      'Maintain verified member directories, KYC documentation, next-of-kin records, and full account lifecycles from onboarding to dividends.',
    meta: 'Digital KYC · Share Capital · Lifecycle Timeline',
  },
  {
    index: '02',
    title: 'Savings Management',
    icon: Wallet,
    image: '/assets/feature-savings-kes.webp',
    imageAlt: 'Counting Kenyan Shillings 1000 banknotes for cooperative member savings deposits',
    imagePosition: 'object-center',
    description:
      'Administer member deposits, withdrawals, fixed-term savings, internal transfers, and scheduled interest postings with balanced ledger precision.',
    meta: 'Deposits · Fixed Terms · Automated Accruals',
  },
  {
    index: '03',
    title: 'Intelligent Loan Management',
    icon: FileCheck2,
    image: '/assets/feature-loan-management.webp',
    imageAlt: 'African business owner and credit officers reviewing loan application documentation',
    imagePosition: 'object-top',
    description:
      'Automate 9-factor credit eligibility checks, guarantor coverage validation, multi-level approval chains, and structured repayment schedules.',
    meta: 'Eligibility Engine · Guarantors · Workflow Routing',
  },
  {
    index: '04',
    title: 'Financial Analytics',
    icon: BarChart3,
    image: '/assets/feature-financial-analytics.webp',
    imageAlt: 'African finance team reviewing portfolio charts and financial metrics on a laptop',
    imagePosition: 'object-top',
    description:
      'Monitor portfolio-at-risk ratios, branch liquidity, recovery performance, and double-entry financial statements in real time.',
    meta: 'PAR 30/60/90 · Liquidity · Trial Balance',
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Manage Members',
    description:
      'Register cooperative branches and onboard members with verified national IDs, share capital allocations, and role-governed access.',
  },
  {
    step: '02',
    title: 'Process Financial Transactions',
    description:
      'Record daily teller deposits, approve withdrawals, evaluate loan eligibility, and route disbursements through structured policy rules.',
  },
  {
    step: '03',
    title: 'Monitor Performance',
    description:
      'Track portfolio health, early risk alerts, branch recovery rates, and statutory ledger balances from one executive view.',
  },
];

const PLATFORM_BENEFITS = [
  {
    title: 'Centralized operations',
    description:
      'Unify multi-branch teller desks, credit committees, accounting ledgers, and member self-service portals under one consistent system.',
  },
  {
    title: 'Automated workflows',
    description:
      'Replace manual spreadsheet handoffs with rule-driven loan eligibility checks, multi-tier sign-offs, and scheduled interest runs.',
  },
  {
    title: 'Secure transactions',
    description:
      'Protect institutional funds with role-based permissions, fraud anomaly alerts, cryptographic document seals, and immutable audit trails.',
  },
  {
    title: 'Operational insights',
    description:
      'Surface portfolio-at-risk trends, liquidity positions, and branch performance comparisons before delinquency impacts capital.',
  },
];

const REVEAL_PROPS = {
  initial: { opacity: 0, y: 14 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.2 },
  transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] },
};

const LandingPage = () => {
  const location = useLocation();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    organization: '',
    message: '',
  });
  const [formErrors, setFormErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);

  // Scroll smoothly when arriving with a hash (e.g., from /privacy or /terms)
  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.replace('#', '');
    if (id === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const target = document.getElementById(id);
    if (target) {
      const timerId = window.setTimeout(() => {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return () => window.clearTimeout(timerId);
    }
  }, [location.hash]);

  const handleExploreFeatures = () => {
    const target = document.getElementById('features');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState(null, '', '/#features');
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (formErrors[name]) {
      setFormErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const handleContactSubmit = (e) => {
    e.preventDefault();
    const errors = {};
    if (!formData.name.trim()) errors.name = 'Full name is required.';
    if (!formData.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = 'Enter a valid email address.';
    }
    if (!formData.message.trim() || formData.message.trim().length < 10) {
      errors.message = 'Please enter a brief message (at least 10 characters).';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setFormErrors({});
    setSubmitted(true);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#F7F5F0] text-[#1A1E1D]">
        <LandingNavbar />

        <main className="flex-1">
          {/* 1. HERO SECTION */}
          <section
            id="home"
            className="scroll-mt-20 border-b border-[#E4DFD4] bg-[#F7F5F0] py-12 sm:py-16 lg:py-20"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
                {/* Left Copy */}
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  className="lg:col-span-6 space-y-6"
                >
                  <div className="inline-flex items-center gap-2.5">
                    <span className="w-6 h-[1.5px] bg-[#B5975B] shrink-0" aria-hidden="true" />
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#7A653A] font-medium">
                      Intelligent SACCO Operations &amp; Decision Support
                    </span>
                  </div>

                  <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.85rem] font-semibold tracking-tight text-[#1A1E1D] leading-[1.13]">
                    Cooperative banking clarity, engineered for modern SACCOs.
                  </h1>

                  <p className="text-base sm:text-lg text-[#434B48] leading-relaxed max-w-xl">
                    Unify member records, savings ledgers, automated loan eligibility, and
                    executive portfolio analytics in one disciplined financial operating system.
                  </p>

                  {/* Primary & Secondary Actions */}
                  <div className="flex flex-wrap items-center gap-3.5 pt-1">
                    <Link
                      to="/register"
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#1A1E1D] hover:bg-[#2C3331] rounded-md transition-colors"
                    >
                      Get Started
                      <ArrowRight size={16} />
                    </Link>
                    <button
                      type="button"
                      onClick={handleExploreFeatures}
                      className="inline-flex items-center justify-center px-5 py-3 text-sm font-medium text-[#1A1E1D] bg-white border border-[#D8D2C5] hover:border-[#B5975B] hover:bg-[#FAF8F4] rounded-md transition-colors"
                    >
                      Explore Features
                    </button>
                  </div>

                  {/* Secondary Member & Trust Line */}
                  <div className="pt-4 border-t border-[#E4DFD4] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#5F6663]">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]">
                      <span>9-Factor Credit Scoring</span>
                      <span className="text-[#C4AA74]">•</span>
                      <span>Double-Entry Ledgers</span>
                      <span className="text-[#C4AA74]">•</span>
                      <span>Full Audit Trail</span>
                    </div>
                    <Link
                      to="/join-member"
                      className="font-medium text-[#1A1E1D] hover:text-[#8F7442] underline underline-offset-4 decoration-[#C4AA74] transition-colors shrink-0"
                    >
                      Member application →
                    </Link>
                  </div>
                </motion.div>

                {/* Right Photography & Compact Console */}
                <motion.div
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
                  className="lg:col-span-6 space-y-3.5"
                >
                  <figure className="bg-white border border-[#E2DDD2] rounded-lg overflow-hidden shadow-[0_14px_40px_-20px_rgba(26,30,29,0.16)]">
                    <img
                      src="/assets/hero-african-finance-team.webp"
                      alt="African business professionals reviewing financial reports and portfolio analytics on a laptop"
                      className="w-full aspect-[16/10] object-cover object-top"
                      decoding="async"
                    />
                    <figcaption className="px-4 py-2.5 border-t border-[#EAE6DC] bg-[#FCFBF8] flex items-center justify-between gap-2 text-xs text-[#5F6663]">
                      <span>Cooperative financial operations · East Africa</span>
                      <span className="font-mono text-[11px] text-[#8F7442] font-medium">
                        Real-time KES Ledgers
                      </span>
                    </figcaption>
                  </figure>
                  <HeroDashboardPreview compact />
                </motion.div>
              </div>
            </div>
          </section>

          {/* 2. FEATURES SECTION */}
          <section
            id="features"
            className="scroll-mt-20 py-20 sm:py-24 bg-[#FAF8F4] border-b border-[#E4DFD4]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div {...REVEAL_PROPS} className="max-w-2xl mb-12">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8F7442] font-medium">
                  Core Capabilities
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1A1E1D] mt-2">
                  Four pillars of disciplined cooperative finance
                </h2>
                <p className="text-sm sm:text-base text-[#4B5350] mt-3 leading-relaxed">
                  Purpose-built modules that connect daily counter operations directly to credit
                  governance and board-level reporting.
                </p>
              </motion.div>

              {/* Hairline-divided 2x2 Architectural Grid */}
              <motion.div
                {...REVEAL_PROPS}
                className="grid grid-cols-1 md:grid-cols-2 gap-px bg-[#E4DFD4] border border-[#E4DFD4] rounded-lg overflow-hidden"
              >
                {FEATURES.map((feature) => {
                  const Icon = feature.icon;
                  return (
                    <div
                      key={feature.title}
                      className="bg-white p-7 sm:p-9 flex flex-col justify-between gap-6 hover:bg-[#FCFBF8] transition-colors"
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs text-[#8F7442] font-medium">
                            {feature.index}
                          </span>
                          <Icon size={19} strokeWidth={1.75} className="text-[#1A1E1D]" />
                        </div>
                        <div className="rounded-md overflow-hidden border border-[#E8E3D9] bg-[#F7F5F0]">
                          <img
                            src={feature.image}
                            alt={feature.imageAlt}
                            className={`w-full aspect-[16/9] object-cover ${feature.imagePosition}`}
                            loading="lazy"
                            decoding="async"
                          />
                        </div>
                        <div>
                          <h3 className="font-display text-lg font-semibold text-[#1A1E1D]">
                            {feature.title}
                          </h3>
                          <p className="text-sm text-[#4B5350] leading-relaxed mt-2">
                            {feature.description}
                          </p>
                        </div>
                      </div>

                      <div className="pt-4 border-t border-[#F0ECE3] font-mono text-[11px] text-[#6C7470]">
                        {feature.meta}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            </div>
          </section>

          {/* 3. HOW IT WORKS */}
          <section
            id="how-it-works"
            className="scroll-mt-20 py-20 sm:py-24 bg-[#F7F5F0] border-b border-[#E4DFD4]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div {...REVEAL_PROPS} className="max-w-2xl mb-14">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8F7442] font-medium">
                  Operational Flow
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1A1E1D] mt-2">
                  How the platform works across your SACCO
                </h2>
              </motion.div>

              <motion.div
                {...REVEAL_PROPS}
                className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-0 relative"
              >
                {HOW_IT_WORKS_STEPS.map((item, idx) => (
                  <div
                    key={item.step}
                    className={`relative flex flex-col ${
                      idx > 0 ? 'md:border-l md:border-[#DFD9CC] md:pl-8' : ''
                    } ${idx < HOW_IT_WORKS_STEPS.length - 1 ? 'md:pr-8' : ''}`}
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-white border border-[#DED8CA] font-mono text-xs font-semibold text-[#1A1E1D]">
                        {item.step}
                      </span>
                      <span className="h-px flex-1 bg-[#E4DFD4] md:hidden" aria-hidden="true" />
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#1A1E1D]">
                      {item.title}
                    </h3>
                    <p className="text-sm text-[#4B5350] leading-relaxed mt-2.5">
                      {item.description}
                    </p>
                  </div>
                ))}
              </motion.div>
            </div>
          </section>

          {/* 4. ABOUT & PLATFORM BENEFITS */}
          <section
            id="about"
            className="scroll-mt-20 py-20 sm:py-24 bg-white border-b border-[#E4DFD4]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
                {/* Left Editorial Narrative & Architectural Image */}
                <motion.div {...REVEAL_PROPS} className="lg:col-span-5 space-y-6">
                  <div>
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8F7442] font-medium">
                      About &amp; Platform Benefits
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1A1E1D] mt-2">
                      Built for institutional accountability and steady member growth.
                    </h2>
                    <p className="text-sm sm:text-base text-[#4B5350] leading-relaxed mt-3">
                      Imara SACCO combines core cooperative banking ledgers with proactive risk
                      intelligence, giving administrators, tellers, loan officers, and auditors one
                      verifiable operational record.
                    </p>
                  </div>

                  <figure className="border border-[#E4DFD4] rounded-lg overflow-hidden bg-[#FAF8F4]">
                    <img
                      src="/assets/about-cooperative-meeting.webp"
                      alt="East African cooperative members reviewing financial ledger books during a SACCO group meeting"
                      className="w-full aspect-[4/3] object-cover object-center"
                      loading="lazy"
                      decoding="async"
                    />
                    <figcaption className="px-4 py-3 border-t border-[#E4DFD4] flex items-center justify-between text-xs text-[#5F6663]">
                      <span>Cooperative member assembly</span>
                      <span className="font-mono text-[#8F7442]">SASRA-aligned governance</span>
                    </figcaption>
                  </figure>
                </motion.div>

                {/* Right Benefits List */}
                <motion.div
                  {...REVEAL_PROPS}
                  className="lg:col-span-7 border-t border-[#E4DFD4] divide-y divide-[#E4DFD4]"
                >
                  {PLATFORM_BENEFITS.map((benefit) => (
                    <div
                      key={benefit.title}
                      className="py-6 sm:py-7 flex items-start gap-4 first:pt-6"
                    >
                      <span
                        className="mt-1 w-5 h-5 rounded-full bg-[#F4EFE3] border border-[#DECFA9] flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <Check size={12} className="text-[#7A653A]" />
                      </span>
                      <div>
                        <h3 className="font-display text-base sm:text-lg font-semibold text-[#1A1E1D]">
                          {benefit.title}
                        </h3>
                        <p className="text-sm text-[#4B5350] leading-relaxed mt-1.5">
                          {benefit.description}
                        </p>
                      </div>
                    </div>
                  ))}

                  <div className="pt-7 flex flex-wrap items-center gap-4">
                    <Link
                      to="/register"
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1A1E1D] hover:bg-[#2C3331] rounded-md transition-colors"
                    >
                      Register Your SACCO
                      <ArrowRight size={15} />
                    </Link>
                    <Link
                      to="/login"
                      className="inline-flex items-center px-5 py-2.5 text-sm font-medium text-[#1A1E1D] bg-[#FAF8F4] border border-[#DCD6C8] hover:border-[#B5975B] rounded-md transition-colors"
                    >
                      Sign In to Existing Account
                    </Link>
                  </div>
                </motion.div>
              </div>
            </div>
          </section>

          {/* 5. CONTACT SECTION */}
          <section id="contact" className="scroll-mt-20 py-20 sm:py-24 bg-[#F7F5F0]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div
                {...REVEAL_PROPS}
                className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start"
              >
                {/* Left Contact Info */}
                <div className="lg:col-span-5 space-y-6">
                  <div>
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8F7442] font-medium">
                      Contact &amp; Onboarding
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1A1E1D] mt-2">
                      Speak with our implementation team
                    </h2>
                    <p className="text-sm sm:text-base text-[#4B5350] leading-relaxed mt-3">
                      Ready to migrate member ledgers, configure automated credit scoring, or
                      schedule an institutional walkthrough? Reach out directly.
                    </p>
                  </div>

                  <div className="border-t border-[#E4DFD4] pt-6 space-y-4 text-sm text-[#353D3B]">
                    <div className="flex items-start gap-3">
                      <Mail size={17} className="text-[#8F7442] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#727975]">Email</p>
                        <a
                          href="mailto:hello@imarasacco.co.ke"
                          className="font-medium text-[#1A1E1D] hover:text-[#8F7442] transition-colors"
                        >
                          hello@imarasacco.co.ke
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Phone size={17} className="text-[#8F7442] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#727975]">Phone</p>
                        <a
                          href="tel:+254700412890"
                          className="font-medium text-[#1A1E1D] hover:text-[#8F7442] transition-colors"
                        >
                          +254 700 412 890
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <MapPin size={17} className="text-[#8F7442] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#727975]">Office</p>
                        <p className="font-medium text-[#1A1E1D]">
                          Upper Hill Financial District, Nairobi, Kenya
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Clock size={17} className="text-[#8F7442] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#727975]">Hours</p>
                        <p className="font-medium text-[#1A1E1D]">Mon – Fri, 8:00 AM – 5:30 PM EAT</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Inquiry Form */}
                <div className="lg:col-span-7 bg-white border border-[#E4DFD4] rounded-lg p-6 sm:p-9">
                  {submitted ? (
                    <div className="py-8 text-center space-y-4">
                      <div className="w-11 h-11 rounded-full bg-[#F4EFE3] border border-[#DECFA9] flex items-center justify-center mx-auto">
                        <Check size={20} className="text-[#7A653A]" />
                      </div>
                      <h3 className="font-display text-xl font-semibold text-[#1A1E1D]">
                        Inquiry received
                      </h3>
                      <p className="text-sm text-[#4B5350] max-w-md mx-auto leading-relaxed">
                        Thank you, <span className="font-medium text-[#1A1E1D]">{formData.name}</span>.
                        Our SACCO onboarding team will respond to{' '}
                        <span className="font-medium text-[#1A1E1D]">{formData.email}</span> within one
                        business day.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSubmitted(false);
                          setFormData({ name: '', email: '', organization: '', message: '' });
                        }}
                        className="inline-flex items-center px-4 py-2 text-xs font-medium text-[#1A1E1D] bg-[#FAF8F4] border border-[#DCD6C8] hover:border-[#B5975B] rounded-md transition-colors"
                      >
                        Send another inquiry
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleContactSubmit} noValidate className="space-y-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="contact-name"
                            className="block text-xs font-medium text-[#2A3130] mb-1.5"
                          >
                            Full Name
                          </label>
                          <input
                            id="contact-name"
                            name="name"
                            type="text"
                            value={formData.name}
                            onChange={handleInputChange}
                            placeholder="Grace Wambui"
                            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#DCD6C8] rounded-md text-[#1A1E1D] placeholder:text-[#8E9491] focus:outline-none focus:border-[#B5975B] focus:bg-white transition-colors"
                          />
                          {formErrors.name && (
                            <p className="mt-1 text-xs text-danger">{formErrors.name}</p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="contact-email"
                            className="block text-xs font-medium text-[#2A3130] mb-1.5"
                          >
                            Work Email
                          </label>
                          <input
                            id="contact-email"
                            name="email"
                            type="email"
                            value={formData.email}
                            onChange={handleInputChange}
                            placeholder="grace@sacco.co.ke"
                            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#DCD6C8] rounded-md text-[#1A1E1D] placeholder:text-[#8E9491] focus:outline-none focus:border-[#B5975B] focus:bg-white transition-colors"
                          />
                          {formErrors.email && (
                            <p className="mt-1 text-xs text-danger">{formErrors.email}</p>
                          )}
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="contact-org"
                          className="block text-xs font-medium text-[#2A3130] mb-1.5"
                        >
                          SACCO / Institution Name (Optional)
                        </label>
                        <input
                          id="contact-org"
                          name="organization"
                          type="text"
                          value={formData.organization}
                          onChange={handleInputChange}
                          placeholder="e.g. Umoja Savings & Credit Cooperative"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#DCD6C8] rounded-md text-[#1A1E1D] placeholder:text-[#8E9491] focus:outline-none focus:border-[#B5975B] focus:bg-white transition-colors"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="contact-message"
                          className="block text-xs font-medium text-[#2A3130] mb-1.5"
                        >
                          How can we help?
                        </label>
                        <textarea
                          id="contact-message"
                          name="message"
                          rows={4}
                          value={formData.message}
                          onChange={handleInputChange}
                          placeholder="Tell us about your member size, branch structure, or operational goals..."
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#DCD6C8] rounded-md text-[#1A1E1D] placeholder:text-[#8E9491] focus:outline-none focus:border-[#B5975B] focus:bg-white transition-colors resize-none"
                        />
                        {formErrors.message && (
                          <p className="mt-1 text-xs text-danger">{formErrors.message}</p>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                        <p className="text-xs text-[#6C7470]">
                          Or{' '}
                          <Link
                            to="/register"
                            className="text-[#1A1E1D] underline underline-offset-4 decoration-[#C4AA74]"
                          >
                            create your SACCO workspace directly
                          </Link>
                          .
                        </p>
                        <button
                          type="submit"
                          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1A1E1D] hover:bg-[#2C3331] rounded-md transition-colors shrink-0"
                        >
                          Send Message
                          <ArrowRight size={15} />
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </motion.div>
            </div>
          </section>
        </main>

        <LandingFooter />
      </div>
    </MotionConfig>
  );
};

export default LandingPage;

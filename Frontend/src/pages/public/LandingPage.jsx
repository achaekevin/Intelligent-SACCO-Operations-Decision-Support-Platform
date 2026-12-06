import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MotionConfig, AnimatePresence, motion } from 'framer-motion';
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
import {
  EMPTY_PUBLIC_DATA,
  formatCompactKES,
  fetchPublicLandingStats,
} from '../../components/landing/publicStats';

const FEATURES = [
  {
    index: '01',
    highlight: 'Digital Onboarding',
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
    highlight: 'Ledger Precision',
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
    highlight: '9-Factor Eligibility',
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
    highlight: 'Real-Time Oversight',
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

const HERO_SLIDES = [
  {
    src: '/assets/hero-african-finance-team.webp',
    alt: 'African business professionals reviewing financial reports and portfolio analytics on a laptop',
    position: 'object-top',
    label: 'Cooperative financial operations · East Africa',
  },
  {
    src: '/assets/feature-member-management.webp',
    alt: 'East African SACCO staff assisting a member with account onboarding at the service desk',
    position: 'object-center',
    label: 'Member onboarding & digital KYC',
  },
  {
    src: '/assets/feature-savings-kes.webp',
    alt: 'Counting Kenyan Shillings 1000 banknotes for cooperative member savings deposits',
    position: 'object-center',
    label: 'Savings ledgers & real-time KES deposits',
  },
  {
    src: '/assets/feature-loan-management.webp',
    alt: 'African business owner and credit officers reviewing loan application documentation',
    position: 'object-top',
    label: 'Automated credit scoring & loan approvals',
  },
  {
    src: '/assets/feature-financial-analytics.webp',
    alt: 'African finance team reviewing portfolio charts and financial metrics on a laptop',
    position: 'object-top',
    label: 'Executive portfolio & branch analytics',
  },
  {
    src: '/assets/about-cooperative-meeting.webp',
    alt: 'East African cooperative members reviewing financial ledger books during a SACCO group meeting',
    position: 'object-center',
    label: 'Cooperative governance & assembly records',
  },
];

// Alternating directional Ken Burns transitions (scale >= 1.05 guarantees edge bleed during panning)
const ALTERNATING_HERO_MOTIONS = [
  {
    initial: { opacity: 0, scale: 1.05, x: '1.8%', y: '0%' },
    animate: { opacity: 1, scale: 1.15, x: '-1.8%', y: '0%' },
  },
  {
    initial: { opacity: 0, scale: 1.15, x: '-1.8%', y: '0%' },
    animate: { opacity: 1, scale: 1.05, x: '1.8%', y: '0%' },
  },
  {
    initial: { opacity: 0, scale: 1.05, x: '0%', y: '1.8%' },
    animate: { opacity: 1, scale: 1.15, x: '0%', y: '-1.8%' },
  },
  {
    initial: { opacity: 0, scale: 1.15, x: '0%', y: '-1.8%' },
    animate: { opacity: 1, scale: 1.05, x: '0%', y: '1.8%' },
  },
];

const LandingPage = () => {
  const location = useLocation();
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);
  const [isHeroPaused, setIsHeroPaused] = useState(false);
  const [publicStats, setPublicStats] = useState(EMPTY_PUBLIC_DATA);
  const [statsLoading, setStatsLoading] = useState(true);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    organization: '',
    message: '',
  });
  const [formErrors, setFormErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);

  // Fetch real platform statistics once for Hero Preview and Statistics Section
  useEffect(() => {
    let mounted = true;
    const loadStats = async () => {
      try {
        const data = await fetchPublicLandingStats();
        if (mounted && data) setPublicStats(data);
      } catch {
        // Retain safe zero defaults when backend telemetry is unavailable
      } finally {
        if (mounted) setStatsLoading(false);
      }
    };
    loadStats();
    return () => {
      mounted = false;
    };
  }, []);

  const liveStats = publicStats.stats || EMPTY_PUBLIC_DATA.stats;

  // Alternate through the provided landing photographs cleanly unless paused by hover
  useEffect(() => {
    if (isHeroPaused) return undefined;
    const timerId = window.setTimeout(() => {
      setHeroSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => window.clearTimeout(timerId);
  }, [isHeroPaused, heroSlideIdx]);

  const activeHeroSlide = HERO_SLIDES[heroSlideIdx];
  const activeHeroMotion = ALTERNATING_HERO_MOTIONS[heroSlideIdx % ALTERNATING_HERO_MOTIONS.length];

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
      <div className="min-h-screen flex flex-col bg-[#F8F6F2] text-[#292521]">
        <LandingNavbar />

        <main className="flex-1">
          {/* 1. HERO SECTION */}
          <section
            id="home"
            onMouseEnter={() => setIsHeroPaused(true)}
            onMouseLeave={() => setIsHeroPaused(false)}
            className="relative overflow-hidden scroll-mt-20 border-b border-[#E8E1D8] bg-[#493326] min-h-[560px] lg:min-h-[630px] flex items-center py-14 sm:py-20 lg:py-24"
          >
            {/* Alternating Animated Hero Photography Layer */}
            <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none" aria-hidden="true">
              <AnimatePresence mode="sync" initial={false}>
                <motion.img
                  key={activeHeroSlide.src}
                  src={activeHeroSlide.src}
                  alt={activeHeroSlide.alt}
                  initial={activeHeroMotion.initial}
                  animate={activeHeroMotion.animate}
                  exit={{ opacity: 0, transition: { duration: 1.0, ease: 'easeInOut' } }}
                  transition={{
                    opacity: { duration: 1.05, ease: 'easeInOut' },
                    scale: { duration: 5.5, ease: 'linear' },
                    x: { duration: 5.5, ease: 'linear' },
                    y: { duration: 5.5, ease: 'linear' },
                  }}
                  className={`absolute inset-0 w-full h-full object-cover contrast-[1.16] brightness-[1.06] saturate-[1.12] ${activeHeroSlide.position}`}
                  decoding="async"
                />
              </AnimatePresence>
            </div>

            {/* Selective Directional Deep Bronze Readability Scrim (keeps animated photos crisp and vivid) */}
            <div
              className="absolute inset-0 z-10 pointer-events-none"
              style={{
                background:
                  'linear-gradient(100deg, rgba(41, 37, 33, 0.78) 0%, rgba(73, 51, 38, 0.56) 44%, rgba(73, 51, 38, 0.22) 72%, rgba(121, 86, 63, 0.10) 100%)',
              }}
              aria-hidden="true"
            />

            {/* Foreground Text & Live Metrics Overlaid Above Animations */}
            <div className="relative z-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-10 items-center">
                {/* Left Copy */}
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  className="lg:col-span-6 space-y-6"
                >
                  <div className="inline-flex items-center gap-2.5">
                    <span className="w-6 h-[1.5px] bg-[#D7BE9D] shrink-0" aria-hidden="true" />
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#FAF7F1] font-medium">
                      Intelligent SACCO Operations &amp; Decision Support
                    </span>
                  </div>

                  <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.85rem] font-semibold tracking-tight text-white leading-[1.13] [text-shadow:0_2px_12px_rgba(25,18,14,0.65)]">
                    Cooperative banking clarity, engineered for modern SACCOs.
                  </h1>

                  <p className="text-base sm:text-lg text-[#FAF7F1] leading-relaxed max-w-xl [text-shadow:0_1px_8px_rgba(25,18,14,0.6)]">
                    Unify member records, savings ledgers, automated loan eligibility, and
                    executive portfolio analytics in one disciplined financial operating system.
                  </p>

                  {/* Primary & Secondary Actions */}
                  <div className="flex flex-wrap items-center gap-3.5 pt-1">
                    <Link
                      to="/register"
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#493326] hover:bg-[#33231A] border border-[#D7BE9D]/40 rounded-md transition-colors"
                    >
                      Get Started
                      <ArrowRight size={16} />
                    </Link>
                    <button
                      type="button"
                      onClick={handleExploreFeatures}
                      className="inline-flex items-center justify-center px-5 py-3 text-sm font-medium text-[#292521] bg-[#FAF7F1] border border-[#E8E1D8] hover:bg-white rounded-md transition-colors"
                    >
                      Explore Features
                    </button>
                  </div>

                  {/* Secondary Member & Trust Line */}
                  <div className="pt-4 border-t border-[#FAF7F1]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#FAF7F1]/90">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]">
                      <span>9-Factor Credit Scoring</span>
                      <span className="text-[#D7BE9D]">•</span>
                      <span>Double-Entry Ledgers</span>
                      <span className="text-[#D7BE9D]">•</span>
                      <span>Full Audit Trail</span>
                    </div>
                    <Link
                      to="/join-member"
                      className="font-medium text-white hover:text-[#FAF7F1] underline underline-offset-4 decoration-[#D7BE9D] transition-colors shrink-0"
                    >
                      Member application →
                    </Link>
                  </div>

                  {/* Subtle Slide Caption & Manual Indicator */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="font-mono text-[11px] text-[#D7BE9D]">
                      0{heroSlideIdx + 1} / 0{HERO_SLIDES.length} · {activeHeroSlide.label}
                    </span>
                    <div className="flex items-center gap-1.5" role="group" aria-label="Hero showcase slides">
                      {HERO_SLIDES.map((slide, idx) => (
                        <button
                          key={slide.src}
                          type="button"
                          onClick={() => setHeroSlideIdx(idx)}
                          aria-label={`Show slide ${idx + 1}: ${slide.label}`}
                          aria-pressed={idx === heroSlideIdx}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === heroSlideIdx
                              ? 'w-6 bg-[#D7BE9D]'
                              : 'w-2 bg-[#FAF7F1]/40 hover:bg-[#FAF7F1]/75'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </motion.div>

                {/* Right Compact Console Above Animated Backdrop */}
                <motion.div
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
                  className="lg:col-span-6"
                >
                  <HeroDashboardPreview
                    compact
                    externalData={{ data: publicStats, loading: statsLoading }}
                  />
                </motion.div>
              </div>
            </div>
          </section>

          {/* 2. FEATURES SECTION */}
          <section
            id="features"
            className="scroll-mt-20 py-20 sm:py-24 bg-[#FAF7F1] border-b border-[#E8E1D8]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div {...REVEAL_PROPS} className="max-w-2xl mb-12">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#79563F] font-medium">
                  Core Capabilities
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521] mt-2">
                  Four pillars of disciplined cooperative finance
                </h2>
                <p className="text-sm sm:text-base text-[#746C64] mt-3 leading-relaxed">
                  Purpose-built modules that connect daily counter operations directly to credit
                  governance and board-level reporting.
                </p>
              </motion.div>

              {/* Hairline-divided 2x2 Architectural Grid with Selective Glass Surfaces */}
              <motion.div
                {...REVEAL_PROPS}
                className="grid grid-cols-1 md:grid-cols-2 gap-px bg-[#E8E1D8] border border-[#E8E1D8] rounded-lg overflow-hidden"
              >
                {FEATURES.map((feature, idx) => {
                  const Icon = feature.icon;
                  const usePhotoGlassPill = idx % 2 === 0;
                  return (
                    <div
                      key={feature.title}
                      className={`p-7 sm:p-9 flex flex-col justify-between gap-6 transition-colors ${
                        usePhotoGlassPill
                          ? 'bg-white hover:bg-[#FAF7F1]'
                          : 'bg-[#FAF7F1]/75 hover:bg-white'
                      }`}
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs text-[#79563F] font-medium">
                            {feature.index}
                          </span>
                          <Icon size={19} strokeWidth={1.75} className="text-[#493326]" />
                        </div>
                        <div className="relative rounded-md overflow-hidden border border-[#E8E1D8] bg-[#F8F6F2]">
                          <img
                            src={feature.image}
                            alt={feature.imageAlt}
                            className={`w-full aspect-[16/9] object-cover ${feature.imagePosition}`}
                            loading="lazy"
                            decoding="async"
                          />
                          {usePhotoGlassPill && (
                            <span className="landing-glass-pill absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded text-[11px] font-mono font-medium text-[#292521]">
                              {feature.highlight}
                            </span>
                          )}
                        </div>
                        <div>
                          <h3 className="font-display text-lg font-semibold text-[#292521]">
                            {feature.title}
                          </h3>
                          <p className="text-sm text-[#746C64] leading-relaxed mt-2">
                            {feature.description}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`pt-4 border-t font-mono text-[11px] text-[#746C64] ${
                          usePhotoGlassPill
                            ? 'border-[#E8E1D8]'
                            : 'border-[#D7BE9D]/60 px-3 py-2 -mx-3 -mb-2 rounded bg-[#FAF7F1]/80'
                        }`}
                      >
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
            className="scroll-mt-20 py-20 sm:py-24 bg-[#F8F6F2] border-b border-[#E8E1D8]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div {...REVEAL_PROPS} className="max-w-2xl mb-14">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#79563F] font-medium">
                  Operational Flow
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521] mt-2">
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
                      idx > 0 ? 'md:border-l md:border-[#E8E1D8] md:pl-8' : ''
                    } ${idx < HOW_IT_WORKS_STEPS.length - 1 ? 'md:pr-8' : ''}`}
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-white border border-[#E8E1D8] font-mono text-xs font-semibold text-[#493326]">
                        {item.step}
                      </span>
                      <span className="h-px flex-1 bg-[#E8E1D8] md:hidden" aria-hidden="true" />
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#292521]">
                      {item.title}
                    </h3>
                    <p className="text-sm text-[#746C64] leading-relaxed mt-2.5">
                      {item.description}
                    </p>
                  </div>
                ))}
              </motion.div>
            </div>
          </section>

          {/* 3B. LIVE PLATFORM STATISTICS */}
          <section
            id="statistics"
            className="scroll-mt-20 py-16 sm:py-20 bg-[#F1ECE4] border-b border-[#E8E1D8]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div
                {...REVEAL_PROPS}
                className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10"
              >
                <div>
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#79563F] font-medium">
                    Platform Telemetry
                  </span>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521] mt-2">
                    Live institutional figures, updated from core ledgers
                  </h2>
                </div>
                <p className="font-mono text-xs text-[#746C64]">
                  {publicStats.organizationName || 'Imara SACCO'} · Real-time ledger feed
                </p>
              </motion.div>

              <motion.div
                {...REVEAL_PROPS}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5"
              >
                {[
                  {
                    label: 'Member Savings Base',
                    value: statsLoading ? '—' : formatCompactKES(liveStats.totalSavings),
                    detail: statsLoading
                      ? 'Syncing ledgers...'
                      : `${liveStats.totalMembers} registered member${liveStats.totalMembers === 1 ? '' : 's'}`,
                  },
                  {
                    label: 'Active Loan Portfolio',
                    value: statsLoading ? '—' : formatCompactKES(liveStats.outstandingLoans),
                    detail: statsLoading
                      ? 'Syncing credit book...'
                      : `${liveStats.activeLoans} active · ${liveStats.loanRecoveryRate}% recovery`,
                  },
                  {
                    label: 'Portfolio At Risk (PAR > 30)',
                    value: statsLoading ? '—' : `${Number(liveStats.par30Ratio || 0).toFixed(2)}%`,
                    detail: statsLoading
                      ? 'Evaluating risk...'
                      : `${liveStats.activeLoanProducts} configured product${liveStats.activeLoanProducts === 1 ? '' : 's'}`,
                  },
                  {
                    label: 'Consolidated Liquidity',
                    value: statsLoading ? '—' : `${Number(liveStats.liquidityRatio || 0).toFixed(1)}%`,
                    detail: statsLoading
                      ? 'Checking reserve ratios...'
                      : `${liveStats.totalBranches} active branch${liveStats.totalBranches === 1 ? '' : 'es'}`,
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="landing-glass-stat rounded-lg p-5 sm:p-6 shadow-[0_6px_18px_rgba(73,51,38,0.05)]"
                  >
                    <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#746C64]">
                      {stat.label}
                    </p>
                    <p className="mt-2 font-display text-2xl sm:text-[1.75rem] font-semibold text-[#292521] tabular-nums">
                      {stat.value}
                    </p>
                    <p className="mt-2 text-xs text-[#79563F] font-medium">{stat.detail}</p>
                  </div>
                ))}
              </motion.div>
            </div>
          </section>

          {/* 4. ABOUT & PLATFORM BENEFITS */}
          <section
            id="about"
            className="scroll-mt-20 py-20 sm:py-24 bg-white border-b border-[#E8E1D8]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
                {/* Left Editorial Narrative & Architectural Image */}
                <motion.div {...REVEAL_PROPS} className="lg:col-span-5 space-y-6">
                  <div>
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#79563F] font-medium">
                      About &amp; Platform Benefits
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521] mt-2">
                      Built for institutional accountability and steady member growth.
                    </h2>
                    <p className="text-sm sm:text-base text-[#746C64] leading-relaxed mt-3">
                      Imara SACCO combines core cooperative banking ledgers with proactive risk
                      intelligence, giving administrators, tellers, loan officers, and auditors one
                      verifiable operational record.
                    </p>
                  </div>

                  <figure className="border border-[#E8E1D8] rounded-lg overflow-hidden bg-[#FAF7F1]">
                    <img
                      src="/assets/about-cooperative-meeting.webp"
                      alt="East African cooperative members reviewing financial ledger books during a SACCO group meeting"
                      className="w-full aspect-[4/3] object-cover object-center"
                      loading="lazy"
                      decoding="async"
                    />
                    <figcaption className="landing-glass-pill px-4 py-3 border-t border-[#E8E1D8] flex items-center justify-between text-xs text-[#746C64]">
                      <span>Cooperative member assembly</span>
                      <span className="font-mono text-[#79563F]">SASRA-aligned governance</span>
                    </figcaption>
                  </figure>
                </motion.div>

                {/* Right Benefits List */}
                <motion.div
                  {...REVEAL_PROPS}
                  className="lg:col-span-7 border-t border-[#E8E1D8] divide-y divide-[#E8E1D8]"
                >
                  {PLATFORM_BENEFITS.map((benefit) => (
                    <div
                      key={benefit.title}
                      className="py-6 sm:py-7 flex items-start gap-4 first:pt-6"
                    >
                      <span
                        className="mt-1 w-5 h-5 rounded-full bg-[#FAF7F1] border border-[#D7BE9D] flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <Check size={12} className="text-[#493326]" />
                      </span>
                      <div>
                        <h3 className="font-display text-base sm:text-lg font-semibold text-[#292521]">
                          {benefit.title}
                        </h3>
                        <p className="text-sm text-[#746C64] leading-relaxed mt-1.5">
                          {benefit.description}
                        </p>
                      </div>
                    </div>
                  ))}

                  <div className="pt-7 flex flex-wrap items-center gap-4">
                    <Link
                      to="/register"
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#493326] hover:bg-[#5E4232] rounded-md transition-colors"
                    >
                      Register Your SACCO
                      <ArrowRight size={15} />
                    </Link>
                    <Link
                      to="/login"
                      className="inline-flex items-center px-5 py-2.5 text-sm font-medium text-[#292521] bg-[#FAF7F1] border border-[#E8E1D8] hover:border-[#79563F] rounded-md transition-colors"
                    >
                      Sign In to Existing Account
                    </Link>
                  </div>
                </motion.div>
              </div>
            </div>
          </section>

          {/* 4B. INSTITUTIONAL CALL-TO-ACTION */}
          <section
            id="cta"
            className="py-16 sm:py-20 bg-[#493326] border-b border-[#3A271C]"
            style={{
              backgroundImage: 'linear-gradient(135deg, #493326 0%, #79563F 58%, #493326 100%)',
            }}
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div
                {...REVEAL_PROPS}
                className="landing-glass-champagne rounded-xl p-7 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8"
              >
                <div className="max-w-2xl space-y-3">
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#D7BE9D] font-medium block">
                    Ready for Cooperative Deployment
                  </span>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                    Bring institutional precision to your SACCO ledger and credit operations.
                  </h2>
                  <p className="text-sm sm:text-base text-[#FAF7F1]/85 leading-relaxed">
                    Onboard branches, digitize member savings, and enforce consistent credit rules
                    in one unified cooperative workspace.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3.5 shrink-0">
                  <Link
                    to="/register"
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-[#292521] bg-[#FAF7F1] hover:bg-white rounded-md transition-colors"
                  >
                    Register Your SACCO
                    <ArrowRight size={16} />
                  </Link>
                  <Link
                    to="/join-member"
                    className="inline-flex items-center justify-center px-5 py-3 text-sm font-medium text-[#FAF7F1] border border-[#D7BE9D]/55 hover:bg-[#493326]/50 rounded-md transition-colors"
                  >
                    Apply for Membership
                  </Link>
                </div>
              </motion.div>
            </div>
          </section>

          {/* 5. CONTACT SECTION */}
          <section id="contact" className="scroll-mt-20 py-20 sm:py-24 bg-[#F8F6F2]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div
                {...REVEAL_PROPS}
                className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start"
              >
                {/* Left Contact Info */}
                <div className="lg:col-span-5 space-y-6">
                  <div>
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#79563F] font-medium">
                      Contact &amp; Onboarding
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521] mt-2">
                      Speak with our implementation team
                    </h2>
                    <p className="text-sm sm:text-base text-[#746C64] leading-relaxed mt-3">
                      Ready to migrate member ledgers, configure automated credit scoring, or
                      schedule an institutional walkthrough? Reach out directly.
                    </p>
                  </div>

                  <div className="border-t border-[#E8E1D8] pt-6 space-y-4 text-sm text-[#292521]">
                    <div className="flex items-start gap-3">
                      <Mail size={17} className="text-[#79563F] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#746C64]">Email</p>
                        <a
                          href="mailto:hello@imarasacco.co.ke"
                          className="font-medium text-[#292521] hover:text-[#79563F] transition-colors"
                        >
                          hello@imarasacco.co.ke
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Phone size={17} className="text-[#79563F] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#746C64]">Phone</p>
                        <a
                          href="tel:+254700412890"
                          className="font-medium text-[#292521] hover:text-[#79563F] transition-colors"
                        >
                          +254 700 412 890
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <MapPin size={17} className="text-[#79563F] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#746C64]">Office</p>
                        <p className="font-medium text-[#292521]">
                          Upper Hill Financial District, Nairobi, Kenya
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Clock size={17} className="text-[#79563F] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#746C64]">Hours</p>
                        <p className="font-medium text-[#292521]">Mon – Fri, 8:00 AM – 5:30 PM EAT</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Inquiry Form */}
                <div className="lg:col-span-7 bg-white border border-[#E8E1D8] rounded-lg p-6 sm:p-9">
                  {submitted ? (
                    <div className="py-8 text-center space-y-4">
                      <div className="w-11 h-11 rounded-full bg-[#FAF7F1] border border-[#D7BE9D] flex items-center justify-center mx-auto">
                        <Check size={20} className="text-[#493326]" />
                      </div>
                      <h3 className="font-display text-xl font-semibold text-[#292521]">
                        Inquiry received
                      </h3>
                      <p className="text-sm text-[#746C64] max-w-md mx-auto leading-relaxed">
                        Thank you, <span className="font-medium text-[#292521]">{formData.name}</span>.
                        Our SACCO onboarding team will respond to{' '}
                        <span className="font-medium text-[#292521]">{formData.email}</span> within one
                        business day.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSubmitted(false);
                          setFormData({ name: '', email: '', organization: '', message: '' });
                        }}
                        className="inline-flex items-center px-4 py-2 text-xs font-medium text-[#292521] bg-[#FAF7F1] border border-[#E8E1D8] hover:border-[#79563F] rounded-md transition-colors"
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
                            className="block text-xs font-medium text-[#292521] mb-1.5"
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
                            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F1] border border-[#E8E1D8] rounded-md text-[#292521] placeholder:text-[#746C64] focus:outline-none focus:border-[#79563F] focus:bg-white transition-colors"
                          />
                          {formErrors.name && (
                            <p className="mt-1 text-xs text-danger">{formErrors.name}</p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="contact-email"
                            className="block text-xs font-medium text-[#292521] mb-1.5"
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
                            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F1] border border-[#E8E1D8] rounded-md text-[#292521] placeholder:text-[#746C64] focus:outline-none focus:border-[#79563F] focus:bg-white transition-colors"
                          />
                          {formErrors.email && (
                            <p className="mt-1 text-xs text-danger">{formErrors.email}</p>
                          )}
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="contact-org"
                          className="block text-xs font-medium text-[#292521] mb-1.5"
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
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F1] border border-[#E8E1D8] rounded-md text-[#292521] placeholder:text-[#746C64] focus:outline-none focus:border-[#79563F] focus:bg-white transition-colors"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="contact-message"
                          className="block text-xs font-medium text-[#292521] mb-1.5"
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
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F1] border border-[#E8E1D8] rounded-md text-[#292521] placeholder:text-[#746C64] focus:outline-none focus:border-[#79563F] focus:bg-white transition-colors resize-none"
                        />
                        {formErrors.message && (
                          <p className="mt-1 text-xs text-danger">{formErrors.message}</p>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                        <p className="text-xs text-[#746C64]">
                          Or{' '}
                          <Link
                            to="/register"
                            className="text-[#493326] underline underline-offset-4 decoration-[#D7BE9D]"
                          >
                            create your SACCO workspace directly
                          </Link>
                          .
                        </p>
                        <button
                          type="submit"
                          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#493326] hover:bg-[#5E4232] rounded-md transition-colors shrink-0"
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

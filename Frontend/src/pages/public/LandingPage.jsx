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
} from 'lucide-react';
import LandingNavbar from '../../components/landing/LandingNavbar';
import LandingFooter from '../../components/landing/LandingFooter';
import {
  EMPTY_PUBLIC_DATA,
  formatCompactKES,
  fetchPublicLandingStats,
} from '../../components/landing/publicStats';
import LoanWorkflowSection from '../../components/landing/LoanWorkflowSection';
import LoanRequirementsSection from '../../components/landing/LoanRequirementsSection';
import InclusionBranchesSection from '../../components/landing/InclusionBranchesSection';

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
    highlight: 'Policy & Approvals',
    title: 'Loan & Credit Management',
    icon: FileCheck2,
    image: '/assets/feature-loan-management.webp',
    imageAlt: 'African business owner and credit officers reviewing loan application documentation',
    imagePosition: 'object-top',
    description:
      'Coordinate application capture, document checklists, rule-based eligibility checks, multi-level committee routing, and repayment schedules.',
    meta: 'Document Checklist · Policy Rules · Audit Routing',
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

const GOVERNANCE_ROLES = [
  {
    role: 'Loan Officers',
    duty: 'Intake, checklist screening, eligibility rule verification, and member follow-up.',
  },
  {
    role: 'Credit Manager & Committee',
    duty: 'Human-led appraisal review and delegated approval with mandatory reason codes.',
  },
  {
    role: 'Finance / Accounts',
    duty: 'Independent disbursement confirmation and double-entry ledger reconciliation.',
  },
  {
    role: 'Internal Audit & ICT',
    duty: 'Least-privilege access control, 100% action audit trails, and verified backups.',
  },
];

const PLATFORM_BENEFITS = [
  {
    title: 'Centralized operations',
    description:
      'Unify multi-branch management desks, credit committees, accounting ledgers, and member self-service portals under one consistent system.',
  },
  {
    title: 'Structured loan workflows',
    description:
      'Replace manual spreadsheet and paper handoffs with document checklists, rule-driven eligibility checks, delegation sign-offs, and reason-coded decisions.',
  },
  {
    title: 'Secure transactions',
    description:
      'Protect institutional funds with role-based permissions, exception alerts, cryptographic document seals, and immutable audit trails.',
  },
  {
    title: 'Operational insights',
    description:
      'Surface portfolio-at-risk trends, liquidity positions, and branch performance comparisons before delinquency impacts capital.',
  },
];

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
    label: 'Human-led appraisal & committee approvals',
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

  const handleExploreWorkflow = () => {
    const target = document.getElementById('workflow');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState(null, '', '/#workflow');
    }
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

            {/* Selective Directional Deep Bronze Readability Scrim (keeps animated photos crisp and unblurred) */}
            <div
              className="absolute inset-0 z-10 pointer-events-none"
              style={{
                background:
                  'linear-gradient(98deg, rgba(25, 18, 14, 0.72) 0%, rgba(41, 37, 33, 0.48) 42%, rgba(73, 51, 38, 0.14) 70%, rgba(121, 86, 63, 0.0) 100%)',
              }}
              aria-hidden="true"
            />

            {/* Foreground Hero Copy Overlaid Directly Above Unblurred Animations */}
            <div className="relative z-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
              <div className="max-w-2xl space-y-6">
                <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.85rem] font-semibold tracking-tight text-white leading-[1.13] [text-shadow:0_2px_16px_rgba(18,12,8,0.85)]">
                  Member savings, loan workflows, and ledgers in one cooperative system.
                </h1>

                <p className="text-base sm:text-lg text-[#FAF7F1] leading-relaxed max-w-xl [text-shadow:0_1px_12px_rgba(18,12,8,0.8)]">
                  Manage member registration, share capital, loan document checklists, rule-based
                  eligibility checks, and multi-branch accounting from one shared record.
                </p>

                {/* Primary & Secondary Actions */}
                <div className="flex flex-wrap items-center gap-3.5 pt-1">
                  <Link
                    to="/join-member"
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#493326] hover:bg-[#33231A] border border-[#D7BE9D]/55 rounded-md shadow-sm transition-colors"
                  >
                    Apply for Membership
                    <ArrowRight size={16} />
                  </Link>
                  <button
                    type="button"
                    onClick={handleExploreWorkflow}
                    className="inline-flex items-center justify-center px-5 py-3 text-sm font-medium text-[#292521] bg-[#FAF7F1] border border-[#E8E1D8] hover:bg-white rounded-md shadow-sm transition-colors"
                  >
                    View Loan Workflow
                  </button>
                </div>

                {/* Secondary Member & Trust Line */}
                <div className="pt-4 border-t border-[#FAF7F1]/25 flex flex-col gap-2.5 text-xs text-[#FAF7F1] [text-shadow:0_1px_8px_rgba(18,12,8,0.8)]">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
                    <span className="whitespace-nowrap">Rule-Based Eligibility</span>
                    <span className="text-[#D7BE9D]" aria-hidden="true">•</span>
                    <span className="whitespace-nowrap">Document Checklists</span>
                    <span className="text-[#D7BE9D]" aria-hidden="true">•</span>
                    <span className="whitespace-nowrap">Full Audit Trail</span>
                  </div>
                  <div>
                    <Link
                      to="/login"
                      className="font-medium text-white hover:text-[#FAF7F1] underline underline-offset-4 decoration-[#D7BE9D] transition-colors"
                    >
                      Existing member or staff? Track loan or sign in →
                    </Link>
                  </div>
                </div>

                {/* Minimal Slide Caption & Indicator (does not obstruct background animations) */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 [text-shadow:0_1px_8px_rgba(18,12,8,0.85)]">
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
                            : 'w-2 bg-[#FAF7F1]/45 hover:bg-[#FAF7F1]/80'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 2. FEATURES SECTION */}
          <section
            id="features"
            className="relative overflow-hidden scroll-mt-20 py-20 sm:py-24 bg-[#FAF7F1] border-b border-[#E8E1D8]"
          >
            {/* Subtle Ambient Warmth for Frosted Depth */}
            <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#D7BE9D]/30 blur-3xl" aria-hidden="true" />
            <div className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-[#79563F]/15 blur-3xl" aria-hidden="true" />

            <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="max-w-2xl mb-12">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521]">
                  Core SACCO operational modules
                </h2>
                <p className="text-sm sm:text-base text-[#746C64] mt-3 leading-relaxed">
                  Daily counter transactions connected directly to credit appraisal, audit trails,
                  and branch-level financial reporting.
                </p>
              </div>

              {/* Frosted Glass Architectural Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
                {FEATURES.map((feature) => {
                  const Icon = feature.icon;
                  return (
                    <div
                      key={feature.title}
                      className="landing-glass-ivory rounded-xl p-6 sm:p-8 flex flex-col justify-between gap-6 transition-all hover:border-[#D7BE9D]/80"
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs text-[#79563F] font-medium">
                            {feature.index}
                          </span>
                          <Icon size={19} strokeWidth={1.75} className="text-[#493326]" />
                        </div>
                        <div className="relative rounded-lg overflow-hidden border border-[#E8E1D8] bg-[#F8F6F2]">
                          <img
                            src={feature.image}
                            alt={feature.imageAlt}
                            className={`w-full aspect-[16/9] object-cover ${feature.imagePosition}`}
                            loading="lazy"
                            decoding="async"
                          />
                          <span className="landing-glass-pill absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded text-[11px] font-mono font-medium text-[#292521]">
                            {feature.highlight}
                          </span>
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

                      <div className="pt-4 border-t border-[#E8E1D8]/80 font-mono text-[11px] text-[#746C64]">
                        {feature.meta}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3. INTERACTIVE 6-STAGE LOAN WORKFLOW */}
          <LoanWorkflowSection />

          {/* 3A. LOAN REQUIREMENTS & DOCUMENT CHECKLIST EXPLORER */}
          <LoanRequirementsSection
            activeLoanProducts={liveStats.activeLoanProducts}
            statsLoading={statsLoading}
          />

          {/* 3B. LIVE PLATFORM STATISTICS */}
          <section
            id="statistics"
            className="relative overflow-hidden scroll-mt-20 py-16 sm:py-20 bg-[#F1ECE4] border-b border-[#E8E1D8]"
          >
            <div className="pointer-events-none absolute -top-20 left-1/4 w-96 h-96 rounded-full bg-[#D7BE9D]/45 blur-3xl" aria-hidden="true" />
            <div className="pointer-events-none absolute -bottom-24 right-1/5 w-80 h-80 rounded-full bg-[#79563F]/20 blur-3xl" aria-hidden="true" />

            <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521]">
                    Live institutional figures from core ledgers
                  </h2>
                </div>
                <p className="font-mono text-xs text-[#746C64]">
                  {publicStats.organizationName || 'Imara SACCO'} · Real-time ledger feed
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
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
                    className="landing-glass-stat rounded-xl p-5 sm:p-6"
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
              </div>

              <p className="mt-5 text-xs text-[#746C64]">
                Figures reflect live records posted to the core SACCO ledger across active branches.
              </p>
            </div>
          </section>

          {/* 3C. MEMBER INCLUSION, ASSISTED CHANNELS & ACTIVE BRANCHES */}
          <InclusionBranchesSection
            branches={publicStats.branches}
            statsLoading={statsLoading}
            organizationName={publicStats.organizationName}
          />

          {/* 4. ABOUT & PLATFORM BENEFITS */}
          <section
            id="about"
            className="relative overflow-hidden scroll-mt-20 py-20 sm:py-24 bg-[#FAF7F1] border-b border-[#E8E1D8]"
          >
            <div className="pointer-events-none absolute -bottom-24 right-10 w-96 h-96 rounded-full bg-[#D7BE9D]/35 blur-3xl" aria-hidden="true" />
            <div className="pointer-events-none absolute top-10 -left-24 w-72 h-72 rounded-full bg-[#79563F]/15 blur-3xl" aria-hidden="true" />

            <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
                {/* Left Editorial Narrative & Architectural Image */}
                <div className="lg:col-span-5 space-y-6">
                  <div>
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521]">
                      Built for institutional accountability and steady member growth.
                    </h2>
                    <p className="text-sm sm:text-base text-[#746C64] leading-relaxed mt-3">
                      Imara SACCO combines core cooperative banking ledgers with portfolio monitoring,
                      giving administrators, managers, loan officers, and accountants one verifiable
                      operational record.
                    </p>
                  </div>

                  <figure className="relative border border-[#E8E1D8] rounded-xl overflow-hidden bg-[#FAF7F1]">
                    <img
                      src="/assets/about-cooperative-meeting.webp"
                      alt="East African cooperative members reviewing financial ledger books during a SACCO group meeting"
                      className="w-full aspect-[4/3] object-cover object-center"
                      loading="lazy"
                      decoding="async"
                    />
                    <figcaption className="landing-glass-pill px-4 py-3 border-t border-white/70 flex items-center justify-between text-xs text-[#292521]">
                      <span className="font-medium">Cooperative member assembly</span>
                      <span className="font-mono text-[#79563F]">SASRA-aligned governance</span>
                    </figcaption>
                  </figure>
                </div>

                {/* Right Benefits List */}
                <div className="lg:col-span-7 border-t border-[#E8E1D8] divide-y divide-[#E8E1D8]">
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
                </div>
              </div>

              {/* Role Separation & Governance Accountability */}
              <div className="mt-14 pt-12 border-t border-[#E8E1D8]">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                  <div>
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#79563F] font-medium">
                      Governance &amp; Separation of Duties
                    </span>
                    <h3 className="font-display text-xl font-semibold text-[#292521] mt-1">
                      Accountable roles across every loan decision
                    </h3>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-medium text-[#79563F]">
                    <Link to="/privacy" className="underline underline-offset-4 hover:text-[#493326]">
                      Privacy &amp; Data Protection
                    </Link>
                    <Link to="/terms" className="underline underline-offset-4 hover:text-[#493326]">
                      Governance Terms
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {GOVERNANCE_ROLES.map((item) => (
                    <div
                      key={item.role}
                      className="landing-glass-ivory p-4 rounded-xl space-y-1.5"
                    >
                      <p className="font-display text-sm font-semibold text-[#292521]">
                        {item.role}
                      </p>
                      <p className="text-xs text-[#746C64] leading-relaxed">{item.duty}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </main>

        <LandingFooter />
      </div>
    </MotionConfig>
  );
};

export default LandingPage;

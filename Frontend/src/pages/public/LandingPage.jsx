import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Users,
  TrendingUp,
  Gift,
  GitBranch,
  ClipboardCheck,
  HelpCircle,
  MapPin,
  BarChart3,
  ShieldCheck,
} from 'lucide-react';
import LandingNavbar from '../../components/landing/LandingNavbar';
import LandingFooter from '../../components/landing/LandingFooter';
import StatisticsSection from '../../components/landing/StatisticsSection';
import MemberLifecycleStrip from '../../components/landing/MemberLifecycleStrip';
import PublicProductEstimatorSection from '../../components/landing/PublicProductEstimatorSection';
import HeroDashboardPreview from '../../components/landing/HeroDashboardPreview';
import SaccoChannelsOverviewSection from '../../components/landing/SaccoChannelsOverviewSection';
import { EMPTY_PUBLIC_DATA, EMPTY_PUBLIC_PRODUCTS, fetchPublicLandingStats, fetchPublicProducts } from '../../components/landing/publicStats';
import { usePublicPageMetadata } from '../../utils/documentMeta';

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

const DIRECTORY_CARDS = [
  {
    path: '/features',
    bar: 'Second Header',
    icon: Users,
    title: 'Core SACCO Modules',
    description:
      'Explore member KYC onboarding, savings ledgers, loan management, and financial reporting.',
  },
  {
    path: '/invest',
    bar: 'Second Header',
    icon: TrendingUp,
    title: 'Invest With Us',
    description:
      'Subscribe to Share Capital, lock Fixed Deposits, and earn annual dividends and interest rebates.',
  },
  {
    path: '/benefits',
    bar: 'Second Header',
    icon: Gift,
    title: 'Member Benefits',
    description:
      'Access 3x savings multipliers, M-Pesa & standing orders, digital guarantor consent, and online statements.',
  },
  {
    path: '/workflow',
    bar: 'Second Header',
    icon: GitBranch,
    title: 'Loan Workflow',
    description:
      'Inspect the 6-stage credit appraisal lifecycle from intake and guarantor consent to disbursement.',
  },
  {
    path: '/requirements',
    bar: 'Top Header',
    icon: ClipboardCheck,
    title: 'Loan Requirements',
    description:
      'Review document checklists, Kenyan National ID & KRA PIN verification, and product limits.',
  },
  {
    path: '/faqs',
    bar: 'Top Header',
    icon: HelpCircle,
    title: 'Kenyan SACCO FAQs',
    description:
      'Read categorized answers on eligibility, BOSA vs Share Capital, guarantors, and annual dividends.',
  },
  {
    path: '/support',
    bar: 'Top Header',
    icon: MapPin,
    title: 'Branches & Support',
    description:
      'Connect with our Kisii branch desks, digital self-service support, and member enquiries team.',
  },
  {
    path: '/statistics',
    bar: 'Top Header',
    icon: BarChart3,
    title: 'Live Institutional Figures',
    description:
      'Track total savings deposits, loan recovery rate, PAR > 30 risk, and liquidity reserve ratios.',
  },
  {
    path: '/about',
    bar: 'Second Header',
    icon: ShieldCheck,
    title: 'Governance & About',
    description:
      'Learn how maker-checker controls and role separation safeguard member capital across branches.',
  },
];

const LEGACY_HASH_ROUTES = {
  features: '/features',
  invest: '/invest',
  benefits: '/benefits',
  workflow: '/workflow',
  requirements: '/requirements',
  statistics: '/statistics',
  support: '/support',
  faqs: '/faqs',
  about: '/about',
};

const LandingPage = () => {
  const location = useLocation();
  const navigate = useNavigate();

  usePublicPageMetadata({
    title: 'Cooperative Financial Management',
    description:
      'Manage member savings, loan workflows, rule-based eligibility checks, and multi-branch accounting from one shared record.',
  });
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);
  const [isHeroPaused, setIsHeroPaused] = useState(false);
  const [publicStats, setPublicStats] = useState(EMPTY_PUBLIC_DATA);
  const [publicProducts, setPublicProducts] = useState(EMPTY_PUBLIC_PRODUCTS);
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    if (!location.hash) return;
    const clean = location.hash.replace('#', '').toLowerCase();
    if (LEGACY_HASH_ROUTES[clean]) {
      navigate(LEGACY_HASH_ROUTES[clean], { replace: true });
    }
  }, [location.hash, navigate]);

  useEffect(() => {
    let mounted = true;
    const loadStats = async () => {
      try {
        const [statsRes, productsRes] = await Promise.all([
          fetchPublicLandingStats().catch(() => null),
          fetchPublicProducts().catch(() => null),
        ]);
        if (mounted && statsRes) setPublicStats(statsRes);
        if (mounted && productsRes) setPublicProducts(productsRes);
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

  useEffect(() => {
    if (isHeroPaused) return undefined;
    const timerId = window.setTimeout(() => {
      setHeroSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => window.clearTimeout(timerId);
  }, [isHeroPaused, heroSlideIdx]);

  const activeHeroSlide = HERO_SLIDES[heroSlideIdx];
  const activeHeroMotion = ALTERNATING_HERO_MOTIONS[heroSlideIdx % ALTERNATING_HERO_MOTIONS.length];

  return (
    <div className="landing-readable min-h-dvh flex flex-col bg-[#F8F6F2] text-[#1F1B18]">
      <LandingNavbar />

        <main className="flex-1">
          <section
            id="home"
            onMouseEnter={() => setIsHeroPaused(true)}
            onMouseLeave={() => setIsHeroPaused(false)}
            className="relative overflow-hidden border-b border-[#E8E1D8] bg-[#493326] min-h-[560px] lg:min-h-[630px] flex items-center py-14 sm:py-20 lg:py-24"
          >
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

            <div
              className="absolute inset-0 z-10 pointer-events-none"
              style={{
                background:
                  'linear-gradient(98deg, rgba(25, 18, 14, 0.72) 0%, rgba(41, 37, 33, 0.48) 42%, rgba(73, 51, 38, 0.14) 70%, rgba(121, 86, 63, 0.0) 100%)',
              }}
              aria-hidden="true"
            />

            <div className="relative z-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
              <div className="max-w-2xl space-y-6">
                <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.85rem] font-semibold tracking-tight text-white leading-[1.13] [text-shadow:0_2px_16px_rgba(18,12,8,0.85)]">
                  Member savings, loan workflows, and ledgers in one cooperative system.
                </h1>

                <p className="text-base sm:text-lg text-[#FAF7F1] leading-relaxed max-w-xl [text-shadow:0_1px_12px_rgba(18,12,8,0.8)]">
                  Manage member registration, share capital, loan document checklists, rule-based
                  eligibility checks, and multi-branch accounting from one shared record.
                </p>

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
                    onClick={() => navigate('/workflow')}
                    className="inline-flex items-center justify-center px-5 py-3 text-sm font-medium text-[#292521] bg-[#FAF7F1] border border-[#E8E1D8] hover:bg-white rounded-md shadow-sm transition-colors"
                  >
                    View Loan Workflow
                  </button>
                </div>
              </div>
            </div>
          </section>

          <MemberLifecycleStrip />

          <PublicProductEstimatorSection
            externalProducts={publicProducts}
            productsLoading={statsLoading}
          />

          <section
            aria-label="Explore SACCO sections"
            className="relative overflow-hidden py-16 sm:py-20 bg-[#FAF7F1] border-b border-[#E8E1D8]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
              <div className="max-w-2xl">
                <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#614432]">
                  Explore Imara SACCO
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18] mt-2">
                  Open any SACCO section directly in its own focused view
                </h2>
                <p className="text-base text-[#4B433C] mt-3 leading-relaxed">
                  Select a card below or use either navigation bar above to review investments, member
                  benefits, loan rules, branch support, or Kenyan SACCO FAQs without page clutter.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {DIRECTORY_CARDS.map((card) => {
                  const Icon = card.icon;
                  return (
                    <Link
                      key={card.path}
                      to={card.path}
                      className="landing-glass-ivory rounded-xl p-6 flex flex-col justify-between gap-4 hover:border-[#614432]/70 transition-all group"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wider text-[#614432]">
                            {card.bar}
                          </span>
                          <span className="w-9 h-9 rounded-md bg-[#FAF7F1] border border-[#E8E1D8] flex items-center justify-center shrink-0">
                            <Icon size={17} className="text-[#493326]" />
                          </span>
                        </div>
                        <h3 className="font-display text-lg font-semibold text-[#1F1B18]">
                          {card.title}
                        </h3>
                        <p className="text-[15px] text-[#4B433C] leading-relaxed">
                          {card.description}
                        </p>
                      </div>

                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#493326] group-hover:text-[#614432] pt-3 border-t border-[#E8E1D8]">
                        Open {card.title}
                        <ArrowRight size={14} />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>

          <StatisticsSection
            liveStats={liveStats}
            statsLoading={statsLoading}
            organizationName={publicStats.organizationName}
          />

          <section
            aria-label="Live operational dashboard and branch preview"
            className="py-16 sm:py-20 bg-white border-t border-[#E8E1D8]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="max-w-2xl mb-8">
                <span className="text-xs uppercase tracking-[0.1em] text-[#614432] font-semibold">
                  Interactive Operational Preview
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18] mt-2">
                  Explore live loan rules, collection schedules & branch activity
                </h2>
                <p className="text-base text-[#4B433C] mt-2 leading-relaxed">
                  Inspect anonymized operational health metrics, eligibility parameters, and branch coverage powering {publicStats.organizationName || 'Imara SACCO'}.
                </p>
              </div>
              <HeroDashboardPreview
                compact={false}
                externalData={{ data: publicStats, loading: statsLoading }}
              />
            </div>
          </section>

          <SaccoChannelsOverviewSection organization={publicProducts.organization} />
        </main>

      <LandingFooter />
    </div>
  );
};

export default LandingPage;

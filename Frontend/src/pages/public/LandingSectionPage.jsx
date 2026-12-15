import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import LandingNavbar from '../../components/landing/LandingNavbar';
import LandingFooter from '../../components/landing/LandingFooter';
import CoreFeaturesSection from '../../components/landing/CoreFeaturesSection';
import InvestWithUsSection from '../../components/landing/InvestWithUsSection';
import MemberBenefitsSection from '../../components/landing/MemberBenefitsSection';
import LoanWorkflowSection from '../../components/landing/LoanWorkflowSection';
import LoanRequirementsSection from '../../components/landing/LoanRequirementsSection';
import StatisticsSection from '../../components/landing/StatisticsSection';
import HeroDashboardPreview from '../../components/landing/HeroDashboardPreview';
import InclusionBranchesSection from '../../components/landing/InclusionBranchesSection';
import SaccoFaqsSection from '../../components/landing/SaccoFaqsSection';
import AboutGovernanceSection from '../../components/landing/AboutGovernanceSection';
import { EMPTY_PUBLIC_DATA, EMPTY_PUBLIC_PRODUCTS, fetchPublicLandingStats, fetchPublicProducts } from '../../components/landing/publicStats';
import { usePublicPageMetadata } from '../../utils/documentMeta';

const SECTION_META = {
  features: {
    title: 'Core Operational Modules',
    group: 'Platform',
    description: 'Explore member KYC onboarding, savings ledgers, loan management, and financial reporting.',
  },
  invest: {
    title: 'Invest With Us',
    group: 'Members & Investors',
    description: 'Review SACCO share capital opportunities, dividend transparency, and member investment yields.',
  },
  benefits: {
    title: 'Member Benefits',
    group: 'Members & Investors',
    description: 'Compare 3x savings multipliers, emergency access, digital statements, and guarantor protections.',
  },
  workflow: {
    title: '6-Stage Loan Workflow',
    group: 'Credit Operations',
    description: 'Understand each stage from digital loan application and document checklist to final disbursement.',
  },
  requirements: {
    title: 'Loan Requirements & Checklists',
    group: 'Credit Operations',
    description: 'View National ID, KRA PIN, cashflow evidence, and guarantor prerequisites by loan product.',
  },
  statistics: {
    title: 'Live Institutional Figures',
    group: 'Transparency',
    description: 'Inspect live SACCO savings base, active loan portfolio, recovery rates, and liquidity metrics.',
  },
  support: {
    title: 'Branches & Member Support',
    group: 'Member Care',
    description: 'Locate active SACCO branches, desk services, and digital support channels.',
  },
  faqs: {
    title: 'Kenyan SACCO FAQs',
    group: 'Member Care',
    description: 'Answers to common questions about SACCO membership, share capital, dividends, and loans in Kenya.',
  },
  about: {
    title: 'Institutional Governance & About',
    group: 'Governance',
    description: 'See how maker-checker controls, role separation, and audit logs protect member deposits.',
  },
};

const LandingSectionPage = ({ section }) => {
  const [publicStats, setPublicStats] = useState(EMPTY_PUBLIC_DATA);
  const [publicProducts, setPublicProducts] = useState(EMPTY_PUBLIC_PRODUCTS);
  const [statsLoading, setStatsLoading] = useState(true);
  const meta = SECTION_META[section] || {
    title: 'SACCO Overview',
    group: 'Imara SACCO',
    description: 'Explore Imara SACCO operational modules, member benefits, and financial services.',
  };

  usePublicPageMetadata({
    title: meta.title,
    description: meta.description,
  });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [section]);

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
        // Retain safe zero defaults when public telemetry is unreachable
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

  const renderSection = () => {
    switch (section) {
      case 'features':
        return <CoreFeaturesSection />;
      case 'invest':
        return (
          <InvestWithUsSection
            liveStats={liveStats}
            statsLoading={statsLoading}
            organizationName={publicStats.organizationName}
          />
        );
      case 'benefits':
        return <MemberBenefitsSection />;
      case 'workflow':
        return <LoanWorkflowSection />;
      case 'requirements':
        return (
          <LoanRequirementsSection
            activeLoanProducts={liveStats.activeLoanProducts}
            statsLoading={statsLoading}
            externalProducts={publicProducts}
          />
        );
      case 'statistics':
        return (
          <>
            <StatisticsSection
              liveStats={liveStats}
              statsLoading={statsLoading}
              organizationName={publicStats.organizationName}
            />
            <section
              aria-label="Interactive live operations preview"
              className="py-16 sm:py-20 bg-[#FAF7F1] border-t border-[#E8E1D8]"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="max-w-2xl mb-8">
                  <span className="text-xs uppercase tracking-[0.1em] text-[#614432] font-semibold">
                    Live Operational Telemetry
                  </span>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18] mt-2">
                    Explore branch activity, loan engine rules & savings trends
                  </h2>
                </div>
                <HeroDashboardPreview
                  compact={false}
                  externalData={{ data: publicStats, loading: statsLoading }}
                />
              </div>
            </section>
          </>
        );
      case 'support':
        return (
          <InclusionBranchesSection
            branches={publicStats.branches}
            statsLoading={statsLoading}
            organizationName={publicStats.organizationName}
            organization={publicProducts.organization}
          />
        );
      case 'faqs':
        return <SaccoFaqsSection />;
      case 'about':
        return <AboutGovernanceSection />;
      default:
        return <CoreFeaturesSection />;
    }
  };

  return (
    <div className="landing-readable min-h-dvh flex flex-col bg-[#F8F6F2] text-[#1F1B18]">
      <LandingNavbar />

      <div className="bg-[#FAF7F1] border-b border-[#E8E1D8]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 font-semibold text-[#493326] hover:text-[#614432] transition-colors"
          >
            <ArrowLeft size={15} />
            Back to Home
          </Link>
          <span className="text-xs sm:text-sm uppercase tracking-wider text-[#4B433C] font-medium">
            {meta.group} / <strong className="text-[#1F1B18]">{meta.title}</strong>
          </span>
        </div>
      </div>

      <main className="flex-1">{renderSection()}</main>

      <LandingFooter />
    </div>
  );
};

export default LandingSectionPage;

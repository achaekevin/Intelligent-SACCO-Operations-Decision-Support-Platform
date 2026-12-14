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
import InclusionBranchesSection from '../../components/landing/InclusionBranchesSection';
import SaccoFaqsSection from '../../components/landing/SaccoFaqsSection';
import AboutGovernanceSection from '../../components/landing/AboutGovernanceSection';
import { EMPTY_PUBLIC_DATA, fetchPublicLandingStats } from '../../components/landing/publicStats';

const SECTION_META = {
  features: { title: 'Core Operational Modules', group: 'Platform' },
  invest: { title: 'Invest With Us', group: 'Members & Investors' },
  benefits: { title: 'Member Benefits', group: 'Members & Investors' },
  workflow: { title: '6-Stage Loan Workflow', group: 'Credit Operations' },
  requirements: { title: 'Loan Requirements & Checklists', group: 'Credit Operations' },
  statistics: { title: 'Live Institutional Figures', group: 'Transparency' },
  support: { title: 'Branches & Member Support', group: 'Member Care' },
  faqs: { title: 'Kenyan SACCO FAQs', group: 'Member Care' },
  about: { title: 'Institutional Governance & About', group: 'Governance' },
};

const LandingSectionPage = ({ section }) => {
  const [publicStats, setPublicStats] = useState(EMPTY_PUBLIC_DATA);
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [section]);

  useEffect(() => {
    let mounted = true;
    const loadStats = async () => {
      try {
        const data = await fetchPublicLandingStats();
        if (mounted && data) setPublicStats(data);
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
  const meta = SECTION_META[section] || { title: 'SACCO Overview', group: 'Imara SACCO' };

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
          />
        );
      case 'statistics':
        return (
          <StatisticsSection
            liveStats={liveStats}
            statsLoading={statsLoading}
            organizationName={publicStats.organizationName}
          />
        );
      case 'support':
        return (
          <InclusionBranchesSection
            branches={publicStats.branches}
            statsLoading={statsLoading}
            organizationName={publicStats.organizationName}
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
    <div className="min-h-screen flex flex-col bg-[#F8F6F2] text-[#292521]">
      <LandingNavbar />

      <div className="bg-[#FAF7F1] border-b border-[#E8E1D8]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 font-semibold text-[#493326] hover:text-[#79563F] transition-colors"
          >
            <ArrowLeft size={14} />
            Back to Home
          </Link>
          <span className="font-mono text-[11px] uppercase tracking-wider text-[#746C64]">
            {meta.group} / <strong className="text-[#292521]">{meta.title}</strong>
          </span>
        </div>
      </div>

      <main className="flex-1">{renderSection()}</main>

      <LandingFooter />
    </div>
  );
};

export default LandingSectionPage;

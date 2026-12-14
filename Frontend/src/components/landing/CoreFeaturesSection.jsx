import { Users, Wallet, FileCheck2, BarChart3 } from 'lucide-react';

export const FEATURES = [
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

const CoreFeaturesSection = () => {
  return (
    <section
      id="features"
      className="relative overflow-hidden py-16 sm:py-20 bg-[#FAF7F1] border-b border-[#E8E1D8]"
    >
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
  );
};

export default CoreFeaturesSection;

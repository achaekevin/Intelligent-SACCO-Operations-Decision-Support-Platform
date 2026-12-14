import { Link } from 'react-router-dom';
import {
  Percent,
  Coins,
  Repeat,
  ShieldCheck,
  FileText,
  Headset,
  ArrowRight,
} from 'lucide-react';

const MEMBER_BENEFITS = [
  {
    icon: Percent,
    badge: 'Affordable Credit',
    title: 'Up to 3x Savings Multiplier & Smallholder Tiers',
    description:
      'Access Development, Emergency, and Business & Asset Booster loans with live interest calculation before you apply and transparent reducing-balance terms.',
  },
  {
    icon: Coins,
    badge: 'Annual Returns',
    title: 'Dividends on Shares & Rebates on Deposits',
    description:
      'Every member shares in annual cooperative performance through declared share dividends and interest rebates credited directly into member accounts.',
  },
  {
    icon: Repeat,
    badge: 'Automated Saving',
    title: 'M-Pesa, Payroll Check-Off & Standing Orders',
    description:
      'Grow savings steadily via standing orders, employer check-off schedules, branch counter deposits, or convenient mobile payment confirmations.',
  },
  {
    icon: ShieldCheck,
    badge: 'Guarantor Control',
    title: 'Independent Digital Guarantor Consent',
    description:
      'Guarantors review requests and explicitly accept or decline commitments inside their own authenticated Member Portal—protecting everyone from unauthorized liability.',
  },
  {
    icon: FileText,
    badge: 'Live Tracking',
    title: '4-Step Loan Application & Milestone Visibility',
    description:
      'Upload ID or KRA documents cleanly in Step 3 and monitor real-time status from submission through guarantor sign-off, officer review, and disbursement.',
  },
  {
    icon: Headset,
    badge: 'Kisii & Online',
    title: '24/7 Self-Service Statements + Walk-In Desk',
    description:
      'Download official loan repayment schedules and account statements online anytime, backed by personal service at our Kisii offices and active branches.',
  },
];

const MemberBenefitsSection = () => {
  return (
    <section
      id="benefits"
      className="relative overflow-hidden scroll-mt-24 py-20 sm:py-24 bg-[#FAF7F1] border-b border-[#E8E1D8]"
    >
      <div className="pointer-events-none absolute -top-24 right-10 w-80 h-80 rounded-full bg-[#D7BE9D]/35 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-24 -left-16 w-80 h-80 rounded-full bg-[#79563F]/15 blur-3xl" aria-hidden="true" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="max-w-2xl">
          <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#614432]">
            Member Benefits
          </span>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18] mt-2">
            Practical financial advantages for every registered SACCO member
          </h2>
          <p className="text-base text-[#4B433C] mt-3 leading-relaxed">
            Designed for salaried staff, agribusiness owners, boda boda entrepreneurs, and chamas
            seeking fair credit, disciplined savings, and responsive support.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
          {MEMBER_BENEFITS.map((benefit) => {
            const Icon = benefit.icon;
            return (
              <div
                key={benefit.title}
                className="landing-glass-ivory rounded-xl p-6 flex flex-col gap-4 transition-all hover:border-[#CBBCAE]"
              >
                <div className="flex items-center justify-between">
                  <span className="landing-glass-pill px-3 py-1 rounded text-xs font-semibold text-[#614432]">
                    {benefit.badge}
                  </span>
                  <span className="w-9 h-9 rounded-md bg-[#FAF7F1] border border-[#E8E1D8] flex items-center justify-center shrink-0">
                    <Icon size={18} className="text-[#493326]" />
                  </span>
                </div>

                <h3 className="font-display text-lg font-semibold text-[#1F1B18]">
                  {benefit.title}
                </h3>
                <p className="text-[15px] text-[#4B433C] leading-relaxed">
                  {benefit.description}
                </p>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-[#D7BE9D] bg-[#F8F6F2] px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-display text-lg font-semibold text-[#1F1B18]">
              Ready to unlock member credit, dividends, and digital self-service?
            </p>
            <p className="text-sm text-[#4B433C]">
              Apply online in four guided steps with your Kenyan National ID and Next of Kin details.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/join-member"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#493326] hover:bg-[#3A271C] rounded-md transition-colors"
            >
              Apply for Membership
              <ArrowRight size={15} />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#1F1B18] bg-white border border-[#CBBCAE] hover:bg-[#FAF7F1] rounded-md transition-colors"
            >
              Member Sign In
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
};

export default MemberBenefitsSection;

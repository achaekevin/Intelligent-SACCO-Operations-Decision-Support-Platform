import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';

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

const AboutGovernanceSection = () => {
  return (
    <section
      id="about"
      className="relative overflow-hidden py-16 sm:py-20 bg-[#FAF7F1] border-b border-[#E8E1D8]"
    >
      <div className="pointer-events-none absolute -bottom-24 right-10 w-96 h-96 rounded-full bg-[#D7BE9D]/35 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute top-10 -left-24 w-72 h-72 rounded-full bg-[#79563F]/15 blur-3xl" aria-hidden="true" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 space-y-6">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18]">
                Built for institutional accountability and steady member growth.
              </h2>
              <p className="text-base text-[#4B433C] leading-relaxed mt-3">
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
              <figcaption className="landing-glass-pill px-4 py-3 border-t border-white/70 flex items-center justify-between text-xs sm:text-sm text-[#1F1B18]">
                <span className="font-semibold">Cooperative member assembly</span>
                <span className="font-semibold text-[#614432]">SASRA-aligned governance</span>
              </figcaption>
            </figure>
          </div>

          <div className="lg:col-span-7 border-t border-[#E8E1D8] divide-y divide-[#E8E1D8]">
            {PLATFORM_BENEFITS.map((benefit) => (
              <div
                key={benefit.title}
                className="py-6 sm:py-7 flex items-start gap-4 first:pt-6"
              >
                <span
                  className="mt-1 w-6 h-6 rounded-full bg-[#FAF7F1] border border-[#D7BE9D] flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <Check size={13} className="text-[#493326]" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#1F1B18]">
                    {benefit.title}
                  </h3>
                  <p className="text-[15px] text-[#4B433C] leading-relaxed mt-1.5">
                    {benefit.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-14 pt-12 border-t border-[#E8E1D8]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <span className="text-xs uppercase tracking-[0.1em] text-[#614432] font-semibold">
                Governance &amp; Separation of Duties
              </span>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-[#1F1B18] mt-1">
                Accountable roles across every loan decision
              </h3>
            </div>
            <div className="flex items-center gap-4 text-sm font-semibold text-[#614432]">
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
                className="landing-glass-ivory p-5 rounded-xl space-y-2"
              >
                <p className="font-display text-base font-semibold text-[#1F1B18]">
                  {item.role}
                </p>
                <p className="text-sm text-[#4B433C] leading-relaxed">{item.duty}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default AboutGovernanceSection;

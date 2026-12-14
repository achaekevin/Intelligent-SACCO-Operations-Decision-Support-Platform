import { Link } from 'react-router-dom';
import { UserCheck, PiggyBank, Landmark, ArrowRight } from 'lucide-react';

const LIFECYCLE_STEPS = [
  {
    step: '01',
    icon: UserCheck,
    title: 'Apply & Verify KYC',
    summary:
      'Complete digital membership onboarding with your National ID, next-of-kin details, and verified contact records without branch queues.',
    note: 'Online approval tracking & instant member number issuance',
    linkTo: '/join-member',
    linkLabel: 'Start Membership Application',
  },
  {
    step: '02',
    icon: PiggyBank,
    title: 'Build Shares & Monthly Deposits',
    summary:
      'Establish permanent Share Capital equity and grow monthly non-withdrawable BOSA deposits via M-Pesa STK Push, check-off, or branch counters.',
    note: 'Earns annual dividends & builds 3x borrowing base',
    linkTo: '/invest',
    linkLabel: 'Compare Savings Vehicles',
  },
  {
    step: '03',
    icon: Landmark,
    title: 'Borrow & Track Repayments',
    summary:
      'Request Development, Emergency, or Business loans online with digital guarantor consent, transparent schedules, and full statement history.',
    note: 'Reducing balance & flat-rate transparency',
    linkTo: '/requirements',
    linkLabel: 'Inspect Loan Checklist',
  },
];

const MemberLifecycleStrip = () => {
  return (
    <section
      aria-labelledby="lifecycle-heading"
      className="py-12 sm:py-14 bg-[#FAF7F1] border-b border-[#E8E1D8]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <span className="text-xs uppercase tracking-[0.1em] text-[#614432] font-semibold">
              How SACCO Membership Works
            </span>
            <h2
              id="lifecycle-heading"
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18] mt-1.5"
            >
              From onboarding to borrowing in three structured stages
            </h2>
          </div>
          <a
            href="#estimator"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#493326] hover:text-[#614432] underline underline-offset-4 shrink-0"
          >
            Jump to Loan & Savings Estimator
            <ArrowRight size={15} aria-hidden="true" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {LIFECYCLE_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.step}
                className="rounded-lg bg-white border border-[#E8E1D8] p-6 flex flex-col justify-between gap-4 hover:border-[#C2A681] transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center justify-center w-10 h-10 rounded-md bg-[#FAF7F1] border border-[#E8E1D8] text-[#493326]">
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className="font-mono-id text-xs font-bold px-2.5 py-1 rounded bg-[#493326] text-[#FAF7F1]">
                      STEP {item.step}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#1F1B18]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#4B433C] leading-relaxed">
                    {item.summary}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#E8E1D8] space-y-2.5">
                  <p className="text-xs font-semibold text-[#614432]">{item.note}</p>
                  <Link
                    to={item.linkTo}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#493326] hover:text-[#614432]"
                  >
                    {item.linkLabel}
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default MemberLifecycleStrip;

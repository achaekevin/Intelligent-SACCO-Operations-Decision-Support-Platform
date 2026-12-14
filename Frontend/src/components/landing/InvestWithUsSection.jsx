import { Link } from 'react-router-dom';
import SavingsComparisonTable from './SavingsComparisonTable';
import {
  TrendingUp,
  Landmark,
  Layers,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { formatCompactKES } from './publicStats';

const INVESTMENT_VEHICLES = [
  {
    icon: Landmark,
    tag: 'Cooperative Equity',
    title: 'Share Capital Ownership',
    description:
      'Subscribe to permanent SACCO shares that make you a co-owner of the cooperative and qualify you for annual shareholder dividends declared after audit.',
    highlights: [
      'Annual AGM dividend entitlement',
      'Permanent equity backing institutional lending',
      'Transparent shareholding ledger certificate',
    ],
  },
  {
    icon: TrendingUp,
    tag: 'Contracted Term Yield',
    title: 'Fixed & Term Deposits',
    description:
      'Lock lump-sum KES capital for 3, 6, or 12 months under structured fixed-deposit contracts designed to preserve principal while generating steady returns.',
    highlights: [
      'Flexible maturity tenors for individuals and chamas',
      'Backed by high-recovery member loan book',
      'Verified maturity and rollover tracking',
    ],
  },
  {
    icon: Layers,
    tag: 'Compounded BOSA Base',
    title: 'Monthly Deposits & Rebates',
    description:
      'Build consistent non-withdrawable deposits that earn annual interest rebates while unlocking low-cost development credit up to 3x your deposit base.',
    highlights: [
      'Competitive annual interest on member deposits',
      'Directly multiplies personal borrowing power',
      'Supports payroll check-off and standing orders',
    ],
  },
  {
    icon: ShieldCheck,
    tag: 'Capital Stewardship',
    title: 'Audited & SASRA-Aligned Controls',
    description:
      'Every investment shilling is safeguarded by maker-checker approvals, real-time Portfolio-at-Risk tracking, liquidity ratio alerts, and double-entry ledgers.',
    highlights: [
      'Dual-control disbursement & committee review',
      'Dedicated statutory reserve & liquidity checks',
      '100% immutable transaction audit trail',
    ],
  },
];

const InvestWithUsSection = ({
  liveStats = {},
  statsLoading = false,
  organizationName = 'Imara SACCO',
}) => {
  const proofMetrics = [
    {
      label: 'Total Share Capital',
      value: statsLoading ? '—' : formatCompactKES(liveStats.totalShareCapital),
    },
    {
      label: 'Member Savings Base',
      value: statsLoading ? '—' : formatCompactKES(liveStats.totalSavings),
    },
    {
      label: 'Loan Recovery Rate',
      value: statsLoading ? '—' : `${Number(liveStats.loanRecoveryRate || 0).toFixed(1)}%`,
    },
    {
      label: 'Liquidity Ratio',
      value: statsLoading ? '—' : `${Number(liveStats.liquidityRatio || 0).toFixed(1)}%`,
    },
  ];

  return (
    <section
      id="invest"
      className="relative overflow-hidden scroll-mt-24 py-20 sm:py-24 bg-[#F1ECE4] border-b border-[#E8E1D8]"
    >
      <div className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#D7BE9D]/45 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-24 right-0 w-96 h-96 rounded-full bg-[#79563F]/15 blur-3xl" aria-hidden="true" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#614432]">
              Invest With Us · Wealth &amp; Cooperative Equity
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18] mt-2">
              Put your shillings to work inside a disciplined, member-owned SACCO.
            </h2>
            <p className="text-base text-[#4B433C] mt-3 leading-relaxed">
              Unlike passive bank accounts, {organizationName} channels member deposits and share
              capital directly into productive credit within Kisii and across Kenya—returning annual
              dividends, deposit rebates, and institutional security to investors.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/join-member"
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#493326] hover:bg-[#3A271C] rounded-md shadow-sm transition-colors"
            >
              Start Investing Today
              <ArrowRight size={15} />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-[#1F1B18] bg-white border border-[#CBBCAE] hover:bg-[#FAF7F1] rounded-md transition-colors"
            >
              View Products in Portal
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
          {INVESTMENT_VEHICLES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="landing-glass-ivory rounded-xl p-6 sm:p-7 flex flex-col justify-between gap-5 transition-all hover:border-[#614432]/60"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs uppercase tracking-wider text-[#614432] font-semibold">
                      {item.tag}
                    </span>
                    <span className="w-9 h-9 rounded-md bg-[#FAF7F1] border border-[#E8E1D8] flex items-center justify-center shrink-0">
                      <Icon size={18} className="text-[#493326]" />
                    </span>
                  </div>

                  <div>
                    <h3 className="font-display text-xl font-semibold text-[#1F1B18]">
                      {item.title}
                    </h3>
                    <p className="text-[15px] text-[#4B433C] leading-relaxed mt-2">
                      {item.description}
                    </p>
                  </div>
                </div>

                <ul className="pt-4 border-t border-[#E8E1D8] space-y-2.5">
                  {item.highlights.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5 text-sm text-[#1F1B18]">
                      <CheckCircle2 size={16} className="text-[#287A52] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl bg-[#493326] text-[#FAF7F1] p-6 sm:p-8 border border-[#3A271C] grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 space-y-2">
            <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#F3E5D0]">
              Verified Capital Backing
            </span>
            <h3 className="font-display text-xl font-bold text-white">
              Live balance-sheet transparency before you commit capital
            </h3>
            <p className="text-[15px] text-[#FAF7F1]/95 leading-relaxed">
              Monitor capital adequacy, active savings growth, and portfolio recovery directly from
              core accounting ledgers.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            {proofMetrics.map((metric) => (
              <div
                key={metric.label}
                className="rounded-lg bg-[#3A271C] border border-[#79563F]/70 px-4 py-3.5"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-[#F3E5D0]">
                  {metric.label}
                </p>
                <p className="mt-1.5 font-display text-lg sm:text-xl font-bold text-white tabular-nums">
                  {metric.value}
                </p>
              </div>
            ))}
          </div>
        </div>

        <SavingsComparisonTable />
      </div>
    </section>
  );
};

export default InvestWithUsSection;

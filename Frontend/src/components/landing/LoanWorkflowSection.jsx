import { useState } from 'react';
import {
  FileText,
  ClipboardCheck,
  ShieldCheck,
  UserCheck,
  Scale,
  Landmark,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Check,
} from 'lucide-react';

const WORKFLOW_STAGES = [
  {
    step: '01',
    title: 'Application Capture',
    owner: 'Member Portal or Branch Desk',
    milestone: 'Submitted',
    icon: FileText,
    summary:
      'Creates a single numbered application record capturing the chosen loan product, requested amount, stated purpose, and timestamp.',
    controls: [
      'Unique application reference assigned immediately',
      'Product amount and repayment duration policy bounds checked',
      'Digital or printed acknowledgement provided to the applicant',
    ],
    safeguard:
      'Replaces loose paper forms and informal chat requests with one controlled record from day one.',
  },
  {
    step: '02',
    title: 'Document Checklist Gate',
    owner: 'Loan Officer',
    milestone: 'Checklist Review',
    icon: ClipboardCheck,
    summary:
      'Verifies that all supporting documents required for the specific loan product are attached and legible before appraisal begins.',
    controls: [
      'Product-specific required document checklist verified',
      'Clear completeness status recorded on the application file',
      'Missing or unclear items trigger Return-for-Correction with a reason code',
    ],
    safeguard:
      'Applicants see the exact missing document and fix it directly instead of restarting or chasing updates in person.',
  },
  {
    step: '03',
    title: 'Member & Policy Verification',
    owner: 'Loan Officer (Rule-Assisted)',
    milestone: 'Eligibility Verified',
    icon: ShieldCheck,
    summary:
      'Confirms membership standing, share/savings multiplier limits, active arrears status, and guarantor coverage against SACCO-approved rules.',
    controls: [
      'Verified member standing and minimum contribution tenure',
      'Transparent savings multiplier and maximum exposure rule check',
      'Guarantor eligibility and total collateral cover confirmed',
    ],
    safeguard:
      'Uses transparent SACCO policy rules with full officer and committee review.',
  },
  {
    step: '04',
    title: 'Loan Appraisal Workspace',
    owner: 'Loan Officer',
    milestone: 'Under Appraisal',
    icon: UserCheck,
    summary:
      'Loan officers record structured affordability assessments, attach verified income evidence, and enter a formal written recommendation.',
    controls: [
      'Standardized appraisal worksheet with supporting attachments',
      'Debt-to-income ratio and household/business repayment check',
      'Appraising officer identity and timestamp locked to the file',
    ],
    safeguard:
      'The system supports—and never replaces—human credit judgment and contextual member understanding.',
  },
  {
    step: '05',
    title: 'Delegated Approval & Decision',
    owner: 'Credit Manager & Credit Committee',
    milestone: 'Committee Decision',
    icon: Scale,
    summary:
      'Routes completed appraisals to the authorized manager or credit committee based on loan amount and SACCO delegation limits.',
    controls: [
      'Four clear outcomes: Approve, Decline, Defer, or Return',
      'Mandatory documented reason code for every decision outcome',
      'Strict separation of duties: preparers cannot self-approve',
    ],
    safeguard:
      'Enforces authorization limits so 100% of credit decisions are attributable to an authorized reviewer.',
  },
  {
    step: '06',
    title: 'Disbursement Hand-Off & Follow-Up',
    owner: 'Finance / Accounts & Loan Officer',
    milestone: 'Disbursed & Scheduled',
    icon: Landmark,
    summary:
      'Hands off approved loans cleanly to Finance for disbursement verification, ledger posting, and ongoing repayment follow-up.',
    controls: [
      'Independent Finance confirmation before marking funds disbursed',
      'Double-entry ledger synchronization and repayment schedule issue',
      'Due-date reminders and structured arrears follow-up trail',
    ],
    safeguard:
      'Separates credit approval from funds disbursement, creating a clean audit trail from submission to repayment.',
  },
];

const MEMBER_MILESTONES = [
  'Submitted',
  'Checklist Review',
  'Returned (With Reason)',
  'Under Appraisal',
  'Committee Decision',
  'Disbursed',
];

const LoanWorkflowSection = () => {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = WORKFLOW_STAGES[activeIdx];
  const CurrentIcon = current.icon;

  return (
    <section
      id="workflow"
      className="relative overflow-hidden scroll-mt-20 py-20 sm:py-24 bg-[#F8F6F2] border-b border-[#E8E1D8]"
    >
      <div className="pointer-events-none absolute top-12 right-12 w-96 h-96 rounded-full bg-[#D7BE9D]/35 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute bottom-10 left-1/3 w-80 h-80 rounded-full bg-[#79563F]/15 blur-3xl" aria-hidden="true" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mb-12">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#79563F] font-medium">
            SACCO Loan Workflow
          </span>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521] mt-2">
            Six controlled stages from intake to disbursement
          </h2>
          <p className="text-sm sm:text-base text-[#746C64] mt-3 leading-relaxed">
            Every loan moves through one accountable digital workflow with completeness checks,
            delegation-limit routing, and documented human decisions.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Interactive Stage Selector */}
          <div
            className="lg:col-span-5 space-y-2.5"
            role="tablist"
            aria-label="Loan workflow stages"
          >
            {WORKFLOW_STAGES.map((stage, idx) => {
              const selected = idx === activeIdx;
              return (
                <button
                  key={stage.step}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveIdx(idx)}
                  className={`w-full text-left px-4 py-3.5 rounded-lg border transition-all flex items-center justify-between gap-3 ${
                    selected
                      ? 'bg-[#493326] text-white border-[#493326] shadow-sm'
                      : 'bg-white text-[#292521] border-[#E8E1D8] hover:border-[#79563F]/60 hover:bg-[#FAF7F1]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`inline-flex items-center justify-center w-8 h-8 rounded font-mono text-xs font-semibold shrink-0 ${
                        selected
                          ? 'bg-[#79563F] text-white border border-[#D7BE9D]/40'
                          : 'bg-[#FAF7F1] text-[#493326] border border-[#E8E1D8]'
                      }`}
                    >
                      {stage.step}
                    </span>
                    <div className="min-w-0">
                      <p className="font-display text-sm sm:text-base font-semibold truncate">
                        {stage.title}
                      </p>
                      <p
                        className={`text-xs truncate ${
                          selected ? 'text-[#D7BE9D]' : 'text-[#746C64]'
                        }`}
                      >
                        Owner: {stage.owner}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded shrink-0 hidden sm:inline-block ${
                      selected
                        ? 'bg-white/10 text-[#FAF7F1]'
                        : 'bg-[#F1ECE4] text-[#79563F]'
                    }`}
                  >
                    {stage.milestone}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Stage Detail Card */}
          <div
            role="tabpanel"
            aria-label={current.title}
            className="lg:col-span-7 landing-glass-ivory rounded-xl p-6 sm:p-8 space-y-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8E1D8] pb-5">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-md bg-[#FAF7F1] border border-[#E8E1D8] flex items-center justify-center shrink-0">
                  <CurrentIcon size={20} className="text-[#493326]" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#79563F]">
                      Stage {current.step} of 0{WORKFLOW_STAGES.length}
                    </span>
                    <span className="text-[#E8E1D8]">•</span>
                    <span className="font-mono text-xs text-[#746C64]">
                      Responsible: {current.owner}
                    </span>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-[#292521] mt-1">
                    {current.title}
                  </h3>
                </div>
              </div>

              <span className="px-2.5 py-1 rounded bg-[#FAF7F1] border border-[#D7BE9D] font-mono text-[11px] font-medium text-[#493326]">
                Member Status: {current.milestone}
              </span>
            </div>

            <p className="text-sm sm:text-base text-[#292521] leading-relaxed">
              {current.summary}
            </p>

            <div className="space-y-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#746C64] font-medium">
                Key Controls &amp; Audit Evidence Captured
              </p>
              <ul className="space-y-2.5">
                {current.controls.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-[#746C64]">
                    <span className="mt-0.5 w-5 h-5 rounded-full bg-[#FAF7F1] border border-[#D7BE9D] flex items-center justify-center shrink-0">
                      <Check size={12} className="text-[#493326]" />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-[#FAF7F1] border border-[#E8E1D8] rounded-md p-4 flex items-start gap-3">
              <RotateCcw size={16} className="text-[#79563F] mt-0.5 shrink-0" />
              <div className="text-xs sm:text-sm text-[#746C64] leading-relaxed">
                <span className="font-semibold text-[#292521]">Governance Safeguard: </span>
                {current.safeguard}
              </div>
            </div>

            <div className="pt-2 border-t border-[#E8E1D8] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveIdx((prev) => Math.max(0, prev - 1))}
                disabled={activeIdx === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#E8E1D8] bg-white text-[#292521] hover:bg-[#FAF7F1] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft size={14} /> Previous Stage
              </button>
              <button
                type="button"
                onClick={() =>
                  setActiveIdx((prev) => Math.min(WORKFLOW_STAGES.length - 1, prev + 1))
                }
                disabled={activeIdx === WORKFLOW_STAGES.length - 1}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#493326] bg-[#493326] text-white hover:bg-[#33231A] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Next Stage <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Member Status Visibility Strip */}
        <div className="mt-10 landing-glass-ivory rounded-xl p-5 sm:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-4">
            <p className="font-display text-sm font-semibold text-[#292521]">
              Plain-Language Status Milestones Visible to Members
            </p>
            <p className="text-xs text-[#746C64]">
              Sensitive financial figures stay protected inside the authenticated member portal.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {MEMBER_MILESTONES.map((label, idx) => (
              <div key={label} className="flex items-center gap-2">
                <span
                  className={`px-3 py-1.5 rounded-md font-mono text-[11px] border ${
                    label.startsWith('Returned')
                      ? 'bg-[#FAF7F1] border-[#D7BE9D] text-[#79563F]'
                      : 'bg-[#F8F6F2] border-[#E8E1D8] text-[#292521]'
                  }`}
                >
                  {label}
                </span>
                {idx < MEMBER_MILESTONES.length - 1 && (
                  <span className="text-[#D7BE9D] text-xs font-mono" aria-hidden="true">
                    →
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default LoanWorkflowSection;

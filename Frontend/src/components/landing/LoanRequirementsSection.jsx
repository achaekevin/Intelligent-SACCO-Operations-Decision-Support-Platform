import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckSquare, Square, ShieldAlert } from 'lucide-react';
import { EMPTY_PUBLIC_PRODUCTS, fetchPublicProducts } from './publicStats';
import { formatNumber } from '../../utils/format';

const PRODUCT_CHECKLIST_BY_CODE = {
  'LN-DEV': {
    summary: 'Medium-to-long-term facility for household, education, or development projects.',
    guarantorRule: 'Confirmed SACCO guarantors covering any amount above own deposits',
    requiredDocuments: [
      'Valid National ID or Passport copy',
      'Completed loan application with stated purpose and requested term',
      'Latest 3 months certified payslips or bank / M-Pesa statements',
      'Confirmed guarantor consent matching SACCO collateral threshold',
      'Up-to-date BOSA deposit contribution record',
    ],
  },
  'LN-EMG': {
    summary: 'Rapid-review facility for urgent medical, bereavement, or unforeseen family needs.',
    guarantorRule: 'Active guarantors or documented emergency proof per policy',
    requiredDocuments: [
      'Valid National ID or Passport copy',
      'Signed emergency application stating urgent reason',
      'Supporting evidence of urgency (hospital bill, fee notice, or official letter)',
      'Verified active membership with zero overdue arrears',
    ],
  },
  'LN-BUS': {
    summary: 'Structured working-capital and equipment financing reviewed by Credit Committee.',
    guarantorRule: 'Guarantor commitment plus documented asset or business security',
    requiredDocuments: [
      'Valid National ID and KRA PIN copy',
      'Business registration certificate / permit or enterprise cash-flow sheet',
      'Latest 6 months business bank or M-Pesa till statements',
      'Pro-forma invoice, valuation report, or asset ownership proof',
      'Signed guarantor forms covering delegated committee thresholds',
    ],
  },
  'LN-SHB': {
    summary: 'Accessible credit facility tailored for smallholder traders, farmers, and micro-enterprises.',
    guarantorRule: 'Flexible smallholder appraisal using verified ID / KRA and cashflow proof',
    requiredDocuments: [
      'Valid Kenyan National ID or KRA PIN certificate',
      'Simple trade permit, market receipt, or farm / business cashflow summary',
      'M-Pesa statement or sales record demonstrating repayment capacity',
    ],
  },
};

const DEFAULT_CHECKLIST = {
  summary: 'Configured SACCO loan facility governed by rule-based eligibility and KYC verification.',
  guarantorRule: 'Guarantor coverage and verification determined by active product policy',
  requiredDocuments: [
    'Valid Kenyan National ID or KRA PIN copy',
    'Completed loan application with clear purpose and repayment period',
    'Income, payslip, or business cashflow evidence supporting repayment capacity',
  ],
};

const LoanRequirementsSection = ({
  activeLoanProducts = 0,
  statsLoading = false,
  externalProducts = null,
}) => {
  const [catalog, setCatalog] = useState(externalProducts || EMPTY_PUBLIC_PRODUCTS);
  const [loadingCatalog, setLoadingCatalog] = useState(externalProducts === null);
  const [selectedCode, setSelectedCode] = useState('');
  const [checkedDocs, setCheckedDocs] = useState({});

  useEffect(() => {
    if (externalProducts !== null) {
      setCatalog(externalProducts);
      setLoadingCatalog(false);
      return undefined;
    }
    let mounted = true;
    const load = async () => {
      try {
        const data = await fetchPublicProducts();
        if (mounted && data) setCatalog(data);
      } catch {
        // Offline empty fallback
      } finally {
        if (mounted) setLoadingCatalog(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [externalProducts]);

  const productGuides = useMemo(() => {
    const liveList = Array.isArray(catalog?.loanProducts) ? catalog.loanProducts : [];
    return liveList.map((lp) => {
      const code = String(lp.code || lp.id || 'LOAN').toUpperCase();
      const template = PRODUCT_CHECKLIST_BY_CODE[code] || DEFAULT_CHECKLIST;
      const mult = Number(lp.savingsMultiplier ?? 0);
      return {
        code,
        name: lp.name,
        summary: template.summary,
        amountRange: `KES ${formatNumber(lp.minAmount)} – ${formatNumber(lp.maxAmount)}`,
        repaymentTerm: `${lp.minTermMonths} – ${lp.maxTermMonths} months`,
        interestRule: `${Number(lp.interestRate || 0)}% p.a. (${lp.interestMethodLabel || 'Reducing Balance'})`,
        savingsRule:
          mult > 0
            ? `Up to ${mult}x member non-withdrawable deposits`
            : 'Cashflow & KYC assessed (no multiplier lock)',
        guarantorRule: template.guarantorRule,
        requiredDocuments: template.requiredDocuments,
      };
    });
  }, [catalog]);

  const activeProduct =
    productGuides.find((p) => p.code === selectedCode) || productGuides[0] || null;

  const toggleDoc = (docLabel) => {
    if (!activeProduct) return;
    const key = `${activeProduct.code}::${docLabel}`;
    setCheckedDocs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const completedCount = activeProduct
    ? activeProduct.requiredDocuments.filter((doc) => Boolean(checkedDocs[`${activeProduct.code}::${doc}`])).length
    : 0;
  const totalDocs = activeProduct ? activeProduct.requiredDocuments.length : 0;
  const allReady = totalDocs > 0 && completedCount === totalDocs;
  const liveCount = activeLoanProducts || productGuides.length;

  return (
    <section
      id="requirements"
      className="relative overflow-hidden scroll-mt-20 py-20 sm:py-24 bg-[#FAF7F1] border-b border-[#E8E1D8]"
    >
      <div className="pointer-events-none absolute -top-20 left-12 w-80 h-80 rounded-full bg-[#D7BE9D]/35 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-24 right-10 w-96 h-96 rounded-full bg-[#79563F]/15 blur-3xl" aria-hidden="true" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-10">
          <div className="max-w-2xl">
            <span className="text-xs uppercase tracking-[0.1em] text-[#614432] font-semibold">
              Applicant Readiness
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18] mt-2">
              Loan requirements &amp; document checklist
            </h2>
            <p className="text-base text-[#4B433C] mt-3 leading-relaxed">
              Review required documents and live cooperative policy parameters configured in the SACCO
              product catalog before submitting your application.
            </p>
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-[#FAF7F1] border border-[#D7BE9D] text-sm font-semibold text-[#493326] shrink-0 self-start lg:self-auto">
            <span className="w-2 h-2 rounded-full bg-[#614432]" aria-hidden="true" />
            {statsLoading || loadingCatalog
              ? 'Loading configured products...'
              : `${liveCount} active loan product${liveCount === 1 ? '' : 's'} configured`}
          </div>
        </div>

        {loadingCatalog ? (
          <div className="landing-glass-ivory rounded-xl p-8 text-center text-sm text-[#4B433C]">
            Loading configured SACCO loan product requirements...
          </div>
        ) : !activeProduct ? (
          <div className="landing-glass-ivory rounded-xl p-8 text-center text-sm text-[#4B433C]">
            No active loan products are currently published.
          </div>
        ) : (
          <>
            <div
              className="flex flex-wrap gap-2.5 mb-8"
              role="tablist"
              aria-label="SACCO loan product categories"
            >
              {productGuides.map((product) => {
                const active = product.code === activeProduct.code;
                return (
                  <button
                    key={product.code}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCode(product.code)}
                    className={`px-4 py-2.5 rounded-md border text-sm font-semibold transition-colors flex items-center gap-2 ${
                      active
                        ? 'bg-[#493326] text-white border-[#493326]'
                        : 'bg-white text-[#1F1B18] border-[#CBBCAE] hover:border-[#614432]'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs px-1.5 py-0.5 rounded ${
                        active ? 'bg-[#79563F] text-white' : 'bg-[#FAF7F1] text-[#614432] border border-[#E8E1D8]'
                      }`}
                    >
                      {product.code}
                    </span>
                    <span>{product.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              <div className="lg:col-span-5 landing-glass-stat rounded-xl p-6 space-y-5">
                <div>
                  <span className="text-xs uppercase tracking-wider text-[#614432] font-semibold">
                    Policy Parameters ({activeProduct.code})
                  </span>
                  <h3 className="font-display text-xl font-semibold text-[#1F1B18] mt-1">
                    {activeProduct.name}
                  </h3>
                  <p className="text-[15px] text-[#4B433C] mt-1.5 leading-relaxed">
                    {activeProduct.summary}
                  </p>
                </div>

                <dl className="divide-y divide-[#E8E1D8] border-y border-[#E8E1D8] text-sm">
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#4B433C] font-medium">Loan Amount Range</dt>
                    <dd className="font-semibold text-[#1F1B18] text-right tabular-nums">
                      {activeProduct.amountRange}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#4B433C] font-medium">Repayment Period</dt>
                    <dd className="font-semibold text-[#1F1B18] text-right tabular-nums">
                      {activeProduct.repaymentTerm}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#4B433C] font-medium">Interest Basis</dt>
                    <dd className="font-semibold text-[#1F1B18] text-right">
                      {activeProduct.interestRule}
                    </dd>
                  </div>
                  <div className="py-3 space-y-1">
                    <dt className="text-[#4B433C] font-medium">Savings Deposit Rule</dt>
                    <dd className="font-semibold text-[#1F1B18]">{activeProduct.savingsRule}</dd>
                  </div>
                  <div className="py-3 space-y-1">
                    <dt className="text-[#4B433C] font-medium">Guarantor Coverage</dt>
                    <dd className="font-semibold text-[#1F1B18]">{activeProduct.guarantorRule}</dd>
                  </div>
                </dl>

                <div className="flex items-start gap-2.5 text-sm text-[#4B433C] leading-relaxed">
                  <ShieldAlert size={16} className="text-[#614432] mt-0.5 shrink-0" />
                  <span>
                    Meeting rule criteria allows submission for appraisal. Final approval depends on
                    Loan Officer verification and Credit Committee review.
                  </span>
                </div>
              </div>

              <div className="lg:col-span-7 landing-glass-ivory rounded-xl p-6 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E1D8] pb-4">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-[#1F1B18]">
                      Required Document Readiness Check
                    </h3>
                    <p className="text-sm text-[#4B433C] mt-0.5">
                      Tick off items you already have ready before starting your application.
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded text-xs sm:text-sm font-semibold border tabular-nums ${
                      allReady
                        ? 'bg-[#F1ECE4] border-[#493326] text-[#493326]'
                        : 'bg-[#FAF7F1] border-[#D7BE9D] text-[#614432]'
                    }`}
                  >
                    {completedCount} / {totalDocs} Ready
                  </span>
                </div>

                <div className="space-y-2.5">
                  {activeProduct.requiredDocuments.map((doc) => {
                    const checked = Boolean(checkedDocs[`${activeProduct.code}::${doc}`]);
                    return (
                      <button
                        key={doc}
                        type="button"
                        onClick={() => toggleDoc(doc)}
                        aria-pressed={checked}
                        className={`w-full text-left p-3.5 rounded-md border transition-colors flex items-start gap-3 ${
                          checked
                            ? 'bg-[#FAF7F1] border-[#614432] text-[#1F1B18]'
                            : 'bg-white border-[#E8E1D8] text-[#1F1B18] hover:bg-[#FAF7F1]'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare size={18} className="text-[#493326] mt-0.5 shrink-0" />
                        ) : (
                          <Square size={18} className="text-[#4B433C] mt-0.5 shrink-0" />
                        )}
                        <span className="text-[15px] leading-snug">{doc}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-4 border-t border-[#E8E1D8] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-sm text-[#4B433C]">
                    {allReady
                      ? 'All checklist items marked ready for completeness screening.'
                      : 'Complete your checklist to reduce back-and-forth returns.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <Link
                      to="/login"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#493326] hover:bg-[#33231A] rounded-md transition-colors"
                    >
                      Sign In to Apply &amp; Track
                      <ArrowRight size={15} />
                    </Link>
                    <Link
                      to="/join-member"
                      className="inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold text-[#1F1B18] bg-white border border-[#CBBCAE] hover:bg-[#FAF7F1] rounded-md transition-colors"
                    >
                      New Member? Register
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
};

export default LoanRequirementsSection;

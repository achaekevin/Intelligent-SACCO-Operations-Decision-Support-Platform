import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calculator, PiggyBank, ArrowRight, ShieldCheck, Info } from 'lucide-react';
import { calculateLoanQuote } from '../../utils/loanCalculator';
import { formatKES, formatNumber } from '../../utils/format';
import { EMPTY_PUBLIC_PRODUCTS, fetchPublicProducts } from './publicStats';

const FALLBACK_LOAN_PRODUCTS = [
  {
    id: 'fallback-dev',
    name: 'Normal Development Loan',
    code: 'LN-DEV',
    interestRate: 12,
    interestMethod: 'reducing_balance',
    interestMethodLabel: 'Reducing Balance',
    minAmount: 5000,
    maxAmount: 2000000,
    minTermMonths: 3,
    maxTermMonths: 48,
    savingsMultiplier: 3,
    minGuarantors: 2,
  },
  {
    id: 'fallback-emg',
    name: 'Instant Emergency Loan',
    code: 'LN-EMG',
    interestRate: 14,
    interestMethod: 'flat',
    interestMethodLabel: 'Flat Rate',
    minAmount: 1000,
    maxAmount: 250000,
    minTermMonths: 1,
    maxTermMonths: 12,
    savingsMultiplier: 2,
    minGuarantors: 1,
  },
  {
    id: 'fallback-bus',
    name: 'Business & Asset Booster',
    code: 'LN-BUS',
    interestRate: 13.5,
    interestMethod: 'reducing_balance',
    interestMethodLabel: 'Reducing Balance',
    minAmount: 10000,
    maxAmount: 5000000,
    minTermMonths: 6,
    maxTermMonths: 60,
    savingsMultiplier: 4,
    minGuarantors: 2,
  },
];

const FALLBACK_SAVINGS_PRODUCTS = [
  {
    id: 'fallback-bosa',
    name: 'Monthly BOSA Deposits',
    code: 'SAV-BOSA',
    description: 'Non-withdrawable core deposits that determine 3x borrowing power and annual interest rebates.',
    interestRate: 8.5,
    postingFrequency: 'ANNUALLY',
    minDeposit: 1000,
    allowWithdrawal: false,
  },
  {
    id: 'fallback-fosa',
    name: 'Flexible FOSA Savings',
    code: 'SAV-FOSA',
    description: 'Accessible day-to-day savings account for salary remittances and M-Pesa withdrawals.',
    interestRate: 4.5,
    postingFrequency: 'QUARTERLY',
    minDeposit: 500,
    allowWithdrawal: true,
  },
  {
    id: 'fallback-fixed',
    name: 'Fixed & Term Deposit',
    code: 'SAV-FXD',
    description: 'Locked lump-sum investment plan offering priority yield over agreed 6 to 24 month tenors.',
    interestRate: 10.5,
    postingFrequency: 'AT_MATURITY',
    minDeposit: 10000,
    allowWithdrawal: false,
  },
];

const AMOUNT_PRESETS = [50000, 150000, 500000, 1000000];
const SAVINGS_PRESETS = [1500, 5000, 10000, 25000];

const PublicProductEstimatorSection = ({
  externalProducts = null,
  productsLoading = false,
}) => {
  const [internalProducts, setInternalProducts] = useState(EMPTY_PUBLIC_PRODUCTS);
  const [internalLoading, setInternalLoading] = useState(externalProducts === null);
  const [activeTab, setActiveTab] = useState('loan');

  useEffect(() => {
    if (externalProducts !== null) return undefined;
    let mounted = true;
    const load = async () => {
      try {
        const data = await fetchPublicProducts();
        if (mounted && data) setInternalProducts(data);
      } catch {
        // Fallback schedule displayed cleanly when offline
      } finally {
        if (mounted) setInternalLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [externalProducts]);

  const catalog = externalProducts || internalProducts;
  const isLoading = externalProducts !== null ? productsLoading : internalLoading;

  const hasLiveLoans = Array.isArray(catalog.loanProducts) && catalog.loanProducts.length > 0;
  const hasLiveSavings = Array.isArray(catalog.savingsProducts) && catalog.savingsProducts.length > 0;

  const loanProducts = hasLiveLoans ? catalog.loanProducts : FALLBACK_LOAN_PRODUCTS;
  const savingsProducts = hasLiveSavings ? catalog.savingsProducts : FALLBACK_SAVINGS_PRODUCTS;
  const fees = catalog.fees || EMPTY_PUBLIC_PRODUCTS.fees;

  const [selectedLoanId, setSelectedLoanId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [termInput, setTermInput] = useState('12');

  const [selectedSavingsId, setSelectedSavingsId] = useState('');
  const [monthlyContribution, setMonthlyContribution] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');
  const [savingsMonths, setSavingsMonths] = useState('12');

  const selectedLoan = useMemo(() => {
    return loanProducts.find((p) => p.id === selectedLoanId) || loanProducts[0];
  }, [loanProducts, selectedLoanId]);

  const selectedSavings = useMemo(() => {
    return savingsProducts.find((p) => p.id === selectedSavingsId) || savingsProducts[0];
  }, [savingsProducts, selectedSavingsId]);

  const handleSelectLoanProduct = (product) => {
    setSelectedLoanId(product.id);
    if (amountInput !== '') {
      const minAmt = Number(product.minAmount || 5000);
      const maxAmt = Number(product.maxAmount || 2000000);
      const currentAmt = Number(amountInput) || minAmt;
      if (currentAmt < minAmt) setAmountInput(String(minAmt));
      else if (currentAmt > maxAmt) setAmountInput(String(maxAmt));
    }

    const minTerm = Number(product.minTermMonths || 1);
    const maxTerm = Number(product.maxTermMonths || 48);
    const currentTerm = Number(termInput) || 12;
    if (currentTerm < minTerm) setTermInput(String(minTerm));
    else if (currentTerm > maxTerm) setTermInput(String(maxTerm));
  };

  const minLoanAmount = Number(selectedLoan?.minAmount || 1000);
  const maxLoanAmount = Number(selectedLoan?.maxAmount || 2000000);
  const minLoanTerm = Number(selectedLoan?.minTermMonths || 1);
  const maxLoanTerm = Number(selectedLoan?.maxTermMonths || 60);

  const parsedAmount = Number(amountInput);
  const hasAmountInput = amountInput !== '' && Number.isFinite(parsedAmount) && parsedAmount > 0;
  const clampedAmount = hasAmountInput
    ? Math.min(maxLoanAmount, Math.max(minLoanAmount, parsedAmount))
    : 0;
  const sliderAmount = hasAmountInput ? clampedAmount : minLoanAmount;
  const clampedTerm = Math.min(maxLoanTerm, Math.max(minLoanTerm, Math.round(Number(termInput) || minLoanTerm)));

  const quote = useMemo(() => {
    return calculateLoanQuote(
      clampedAmount,
      Number(selectedLoan?.interestRate || 12),
      selectedLoan?.interestMethod || 'reducing_balance',
      clampedTerm
    );
  }, [clampedAmount, clampedTerm, selectedLoan]);

  const rawMultiplier = Number(selectedLoan?.savingsMultiplier ?? 0);
  const hasSavingsMultiplier = rawMultiplier > 0;
  const requiredSavings = hasSavingsMultiplier ? Math.ceil(clampedAmount / rawMultiplier) : 0;
  const processingFeePct =
    selectedLoan?.processingFeePercent !== undefined
      ? Number(selectedLoan.processingFeePercent)
      : Number(fees.processingFeePercent || 1.5);
  const insuranceFeePct =
    selectedLoan?.insuranceFeePercent !== undefined
      ? Number(selectedLoan.insuranceFeePercent)
      : Number(fees.insuranceFeePercent || 0.5);

  const savingsProjection = useMemo(() => {
    const monthly = Math.max(0, Number(monthlyContribution) || 0);
    const initial = Math.max(0, Number(openingBalance) || 0);
    const months = Math.min(120, Math.max(1, Math.round(Number(savingsMonths) || 12)));
    const annualRate = Number(selectedSavings?.interestRate || 6);
    const monthlyRate = annualRate / 100 / 12;

    let balance = initial;
    for (let i = 0; i < months; i += 1) {
      balance = (balance + monthly) * (1 + monthlyRate);
    }
    const totalContributed = initial + monthly * months;
    const projectedInterest = Math.max(0, Math.round(balance - totalContributed));
    const projectedTotal = Math.round(balance);
    const borrowingPower = Math.round(projectedTotal * 3);

    return {
      months,
      annualRate,
      totalContributed,
      projectedInterest,
      projectedTotal,
      borrowingPower,
    };
  }, [monthlyContribution, openingBalance, savingsMonths, selectedSavings]);

  const visibleLoanPresets = AMOUNT_PRESETS.filter(
    (preset) => preset >= minLoanAmount && preset <= maxLoanAmount
  );

  return (
    <section
      id="estimator"
      aria-labelledby="estimator-heading"
      className="relative overflow-hidden py-16 sm:py-20 bg-[#F8F6F2] border-b border-[#E8E1D8]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <span className="text-xs uppercase tracking-[0.1em] text-[#614432] font-semibold">
              Live Financial Planning Tool
            </span>
            <h2
              id="estimator-heading"
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18] mt-2"
            >
              Calculate your SACCO loan repayments & savings growth before applying
            </h2>
            <p className="text-base text-[#4B433C] mt-2.5 leading-relaxed">
              Rates, repayment ceilings, and savings multipliers below read from active{' '}
              {catalog.organization?.name || 'SACCO'} product configurations so prospective members
              can plan real commitments transparently.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-semibold ${
                hasLiveLoans
                  ? 'bg-[#493326] text-[#FAF7F1] border-[#493326]'
                  : 'bg-[#FAF7F1] text-[#493326] border-[#D7BE9D]'
              }`}
            >
              <ShieldCheck size={14} aria-hidden="true" />
              {isLoading
                ? 'Loading configured rates...'
                : hasLiveLoans
                  ? `Live Catalog · ${loanProducts.length} Active Loan Products`
                  : 'Representative SACCO Schedule'}
            </span>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Financial estimator mode"
          className="inline-flex flex-wrap p-1 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8] mb-6 gap-1"
        >
          <button
            type="button"
            role="tab"
            id="tab-loan-estimator"
            aria-selected={activeTab === 'loan'}
            aria-controls="panel-loan-estimator"
            onClick={() => setActiveTab('loan')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold transition-colors ${
              activeTab === 'loan'
                ? 'bg-[#493326] text-[#FAF7F1] shadow-xs'
                : 'text-[#4B433C] hover:text-[#1F1B18] hover:bg-white'
            }`}
          >
            <Calculator size={16} aria-hidden="true" />
            Loan Repayment Estimator
          </button>
          <button
            type="button"
            role="tab"
            id="tab-savings-projector"
            aria-selected={activeTab === 'savings'}
            aria-controls="panel-savings-projector"
            onClick={() => setActiveTab('savings')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold transition-colors ${
              activeTab === 'savings'
                ? 'bg-[#493326] text-[#FAF7F1] shadow-xs'
                : 'text-[#4B433C] hover:text-[#1F1B18] hover:bg-white'
            }`}
          >
            <PiggyBank size={16} aria-hidden="true" />
            Savings & Dividend Projector
          </button>
        </div>

        {activeTab === 'loan' ? (
          <div
            role="tabpanel"
            id="panel-loan-estimator"
            aria-labelledby="tab-loan-estimator"
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
          >
            <div className="lg:col-span-7 rounded-lg bg-white border border-[#E8E1D8] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-6">
                <div>
                  <label
                    htmlFor="estimator-loan-product"
                    className="block text-sm font-semibold text-[#1F1B18] mb-2"
                  >
                    1. Select SACCO Loan Product
                  </label>
                  <select
                    id="estimator-loan-product"
                    value={selectedLoan?.id || ''}
                    onChange={(e) => {
                      const found = loanProducts.find((p) => p.id === e.target.value);
                      if (found) handleSelectLoanProduct(found);
                    }}
                    className="w-full rounded-md border border-[#D7BE9D] bg-[#FAF7F1] px-3.5 py-2.5 text-sm font-semibold text-[#1F1B18] focus:outline-none focus:ring-2 focus:ring-[#614432]"
                  >
                    {loanProducts.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} ({product.code || 'LOAN'}) — {product.interestRate}% p.a. ({product.interestMethodLabel})
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 text-xs text-[#4B433C]">
                    <div className="rounded-md bg-[#FAF7F1] border border-[#E8E1D8] px-3 py-2">
                      <span className="block text-[#614432] font-semibold">Amount Ceiling</span>
                      <span className="font-mono-id tabular-nums font-bold text-[#1F1B18]">
                        KES {formatNumber(minLoanAmount)} – {formatNumber(maxLoanAmount)}
                      </span>
                    </div>
                    <div className="rounded-md bg-[#FAF7F1] border border-[#E8E1D8] px-3 py-2">
                      <span className="block text-[#614432] font-semibold">Tenure Range</span>
                      <span className="tabular-nums font-bold text-[#1F1B18]">
                        {minLoanTerm} – {maxLoanTerm} months
                      </span>
                    </div>
                    <div className="rounded-md bg-[#FAF7F1] border border-[#E8E1D8] px-3 py-2">
                      <span className="block text-[#614432] font-semibold">Savings Rule</span>
                      <span className="tabular-nums font-bold text-[#1F1B18]">
                        {hasSavingsMultiplier
                          ? `Up to ${rawMultiplier}x member deposits`
                          : 'Cashflow & KYC Assessed (No multiplier cap)'}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <label
                      htmlFor="estimator-loan-amount-input"
                      className="text-sm font-semibold text-[#1F1B18]"
                    >
                      2. Desired Loan Amount (KES)
                    </label>
                    <span className="text-xs font-mono-id tabular-nums font-semibold text-[#614432]">
                      Min {formatKES(minLoanAmount)} · Max {formatKES(maxLoanAmount)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <input
                      id="estimator-loan-amount-range"
                      aria-label="Loan amount slider"
                      type="range"
                      min={minLoanAmount}
                      max={maxLoanAmount}
                      step={maxLoanAmount >= 100000 ? 5000 : 1000}
                      value={sliderAmount}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="sm:col-span-7 accent-[#493326] cursor-pointer"
                    />
                    <div className="sm:col-span-5">
                      <input
                        id="estimator-loan-amount-input"
                        type="number"
                        min={minLoanAmount}
                        max={maxLoanAmount}
                        value={amountInput}
                        placeholder="Enter amount (KES)"
                        onChange={(e) => setAmountInput(e.target.value)}
                        onBlur={() => {
                          if (amountInput !== '') setAmountInput(String(clampedAmount));
                        }}
                        className="w-full rounded-md border border-[#D7BE9D] bg-white px-3 py-2 text-sm font-bold tabular-nums text-[#1F1B18] focus:outline-none focus:ring-2 focus:ring-[#614432]"
                      />
                    </div>
                  </div>

                  {visibleLoanPresets.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-3">
                      {visibleLoanPresets.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAmountInput(String(preset))}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold tabular-nums border transition-colors ${
                            clampedAmount === preset
                              ? 'bg-[#493326] text-[#FAF7F1] border-[#493326]'
                              : 'bg-[#FAF7F1] text-[#493326] border-[#E8E1D8] hover:border-[#614432]'
                          }`}
                        >
                          KES {formatNumber(preset)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <label
                      htmlFor="estimator-loan-term-input"
                      className="text-sm font-semibold text-[#1F1B18]"
                    >
                      3. Repayment Period (Months)
                    </label>
                    <span className="text-xs font-semibold tabular-nums text-[#614432]">
                      {clampedTerm} monthly installments
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <input
                      id="estimator-loan-term-range"
                      aria-label="Repayment period slider"
                      type="range"
                      min={minLoanTerm}
                      max={maxLoanTerm}
                      step={1}
                      value={clampedTerm}
                      onChange={(e) => setTermInput(e.target.value)}
                      className="sm:col-span-7 accent-[#493326] cursor-pointer"
                    />
                    <div className="sm:col-span-5">
                      <input
                        id="estimator-loan-term-input"
                        type="number"
                        min={minLoanTerm}
                        max={maxLoanTerm}
                        value={termInput}
                        onChange={(e) => setTermInput(e.target.value)}
                        onBlur={() => setTermInput(String(clampedTerm))}
                        className="w-full rounded-md border border-[#D7BE9D] bg-white px-3 py-2 text-sm font-bold tabular-nums text-[#1F1B18] focus:outline-none focus:ring-2 focus:ring-[#614432]"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-md bg-[#FAF7F1] border border-[#E8E1D8] p-4 flex items-start gap-3 text-xs text-[#4B433C] leading-relaxed">
                <Info size={16} className="text-[#614432] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Statutory fees such as loan processing ({processingFeePct}%) and credit life insurance ({insuranceFeePct}%) are itemized transparently during member appraisal and guarantor confirmation.
                </span>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-lg bg-[#493326] text-[#FAF7F1] p-6 sm:p-8 flex flex-col justify-between gap-6 border border-[#493326]">
              <div>
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#79563F]/60">
                  <div>
                    <span className="text-xs uppercase tracking-[0.1em] text-[#E5D2B5] font-semibold">
                      Estimated Repayment Schedule
                    </span>
                    <h3 className="font-display text-lg font-bold text-white mt-0.5">
                      {selectedLoan?.name}
                    </h3>
                  </div>
                  <span className="font-mono-id text-xs font-semibold px-2.5 py-1 rounded bg-[#614432] text-[#FAF7F1]">
                    {selectedLoan?.code || 'SACCO'}
                  </span>
                </div>

                <div className="py-5 border-b border-[#79563F]/60">
                  <p className="text-xs uppercase tracking-wider text-[#E5D2B5] font-semibold">
                    Estimated Monthly Installment
                  </p>
                  <p
                    data-testid="estimator-monthly-installment"
                    className="font-display text-3xl sm:text-4xl font-bold text-white tabular-nums mt-1"
                  >
                    {formatKES(quote.monthlyInstallment)}
                  </p>
                  <p className="text-xs text-[#E5D2B5] mt-1.5">
                    Based on {quote.annualRate}% p.a. ({selectedLoan?.interestMethodLabel}) over {quote.termMonths} months
                  </p>
                </div>

                <dl className="divide-y divide-[#79563F]/50 text-sm pt-2">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#E5D2B5]">Principal Amount</dt>
                    <dd className="font-semibold text-white tabular-nums">{formatKES(quote.principal)}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#E5D2B5]">Estimated Total Interest</dt>
                    <dd className="font-semibold text-white tabular-nums">{formatKES(quote.totalInterest)}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#E5D2B5]">Total Repayable</dt>
                    <dd className="font-bold text-[#D7BE9D] tabular-nums">{formatKES(quote.totalRepayable)}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#E5D2B5]">
                      {hasSavingsMultiplier
                        ? `Minimum Member Deposits (${rawMultiplier}x rule)`
                        : 'Savings Multiplier Requirement'}
                    </dt>
                    <dd className="font-semibold text-white tabular-nums">
                      {hasSavingsMultiplier ? formatKES(requiredSavings) : 'Flexible / No multiplier cap'}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="space-y-3 pt-2">
                <p className="text-xs text-[#E5D2B5] leading-relaxed">
                  Illustrative estimate only. Final approval depends on verified BOSA deposits, active guarantors, and Credit Committee appraisal.
                </p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <Link
                    to="/join-member"
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-md text-sm font-semibold bg-[#FAF7F1] text-[#292521] hover:bg-white transition-colors"
                  >
                    Apply for Membership
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                  <Link
                    to="/requirements"
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-md text-sm font-semibold border border-[#D7BE9D]/50 text-[#FAF7F1] hover:bg-[#614432] transition-colors"
                  >
                    Document Checklist
                  </Link>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            role="tabpanel"
            id="panel-savings-projector"
            aria-labelledby="tab-savings-projector"
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
          >
            <div className="lg:col-span-7 rounded-lg bg-white border border-[#E8E1D8] p-6 sm:p-8 space-y-6">
              <div>
                <label
                  htmlFor="estimator-savings-product"
                  className="block text-sm font-semibold text-[#1F1B18] mb-2"
                >
                  1. Select SACCO Savings / Investment Account
                </label>
                <select
                  id="estimator-savings-product"
                  value={selectedSavings?.id || ''}
                  onChange={(e) => setSelectedSavingsId(e.target.value)}
                  className="w-full rounded-md border border-[#D7BE9D] bg-[#FAF7F1] px-3.5 py-2.5 text-sm font-semibold text-[#1F1B18] focus:outline-none focus:ring-2 focus:ring-[#614432]"
                >
                  {savingsProducts.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.code || 'SAV'}) — {sp.interestRate}% p.a.
                    </option>
                  ))}
                </select>
                {selectedSavings?.description && (
                  <p className="text-xs text-[#4B433C] mt-2 leading-relaxed">
                    {selectedSavings.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="estimator-monthly-deposit"
                    className="block text-sm font-semibold text-[#1F1B18] mb-2"
                  >
                    2. Monthly Contribution (KES)
                  </label>
                  <input
                    id="estimator-monthly-deposit"
                    type="number"
                    min={0}
                    max={5000000}
                    value={monthlyContribution}
                    placeholder="0"
                    onChange={(e) => setMonthlyContribution(e.target.value)}
                    className="w-full rounded-md border border-[#D7BE9D] bg-white px-3.5 py-2.5 text-sm font-bold tabular-nums text-[#1F1B18] focus:outline-none focus:ring-2 focus:ring-[#614432]"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {SAVINGS_PRESETS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setMonthlyContribution(String(amt))}
                        className={`px-2.5 py-1 rounded text-xs font-semibold tabular-nums border transition-colors ${
                          Number(monthlyContribution) === amt
                            ? 'bg-[#493326] text-[#FAF7F1] border-[#493326]'
                            : 'bg-[#FAF7F1] text-[#493326] border-[#E8E1D8]'
                        }`}
                      >
                        {formatNumber(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="estimator-opening-balance"
                    className="block text-sm font-semibold text-[#1F1B18] mb-2"
                  >
                    3. Initial Opening Deposit (KES)
                  </label>
                  <input
                    id="estimator-opening-balance"
                    type="number"
                    min={0}
                    max={50000000}
                    value={openingBalance}
                    placeholder="0"
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    className="w-full rounded-md border border-[#D7BE9D] bg-white px-3.5 py-2.5 text-sm font-bold tabular-nums text-[#1F1B18] focus:outline-none focus:ring-2 focus:ring-[#614432]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label
                    htmlFor="estimator-savings-months"
                    className="text-sm font-semibold text-[#1F1B18]"
                  >
                    4. Saving Horizon (Months)
                  </label>
                  <span className="text-xs font-semibold tabular-nums text-[#614432]">
                    {savingsProjection.months} months
                  </span>
                </div>
                <input
                  id="estimator-savings-months"
                  type="range"
                  min={6}
                  max={60}
                  step={1}
                  value={savingsProjection.months}
                  onChange={(e) => setSavingsMonths(e.target.value)}
                  className="w-full accent-[#493326] cursor-pointer"
                />
              </div>
            </div>

            <div className="lg:col-span-5 rounded-lg bg-[#493326] text-[#FAF7F1] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <span className="text-xs uppercase tracking-[0.1em] text-[#E5D2B5] font-semibold">
                  Projected Accumulation
                </span>
                <p className="font-display text-3xl sm:text-4xl font-bold text-white tabular-nums mt-2">
                  {formatKES(savingsProjection.projectedTotal)}
                </p>
                <p className="text-xs text-[#E5D2B5] mt-1">
                  After {savingsProjection.months} months at {savingsProjection.annualRate}% p.a.
                </p>

                <dl className="divide-y divide-[#79563F]/50 text-sm mt-5 pt-2 border-t border-[#79563F]/60">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#E5D2B5]">Total Principal Contributed</dt>
                    <dd className="font-semibold text-white tabular-nums">{formatKES(savingsProjection.totalContributed)}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#E5D2B5]">Estimated Interest / Rebate</dt>
                    <dd className="font-bold text-[#D7BE9D] tabular-nums">{formatKES(savingsProjection.projectedInterest)}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-[#E5D2B5]">Unlocked 3x Loan Capacity</dt>
                    <dd className="font-semibold text-white tabular-nums">{formatKES(savingsProjection.borrowingPower)}</dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Link
                  to="/invest"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-md text-sm font-semibold bg-[#FAF7F1] text-[#292521] hover:bg-white transition-colors"
                >
                  Compare Investment Vehicles
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link
                  to="/join-member"
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-md text-sm font-semibold border border-[#D7BE9D]/50 text-[#FAF7F1] hover:bg-[#614432] transition-colors"
                >
                  Join Now
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default PublicProductEstimatorSection;

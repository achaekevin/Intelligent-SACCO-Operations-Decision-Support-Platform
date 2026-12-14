import { useEffect, useState } from 'react';
import { EMPTY_PUBLIC_PRODUCTS, fetchPublicProducts } from './publicStats';
import { formatNumber } from '../../utils/format';

const FALLBACK_ROWS = [
  {
    vehicle: 'Monthly BOSA Deposits',
    purpose: 'Core wealth building & loan security multiplier',
    minContribution: 'KES 500 / month',
    withdrawalRule: 'Held against active loans · Refundable on 60-day exit notice',
    returnType: 'Annual Interest Rebate (Configured annually)',
    loanPower: 'Unlocks 3.0x–5.0x loan limit',
  },
  {
    vehicle: 'Flexible FOSA Savings',
    purpose: 'Daily cash flow, salary remittance & emergencies',
    minContribution: 'KES 100',
    withdrawalRule: 'Flexible access via M-Pesa, standing orders, or branch desk',
    returnType: 'Tiered Annual Interest',
    loanPower: 'Supports mobile & instant emergency liquidity',
  },
  {
    vehicle: 'Fixed & Term Deposits',
    purpose: 'Structured lump-sum treasury returns for individuals & Chamas',
    minContribution: 'KES 10,000',
    withdrawalRule: 'Agreed fixed lock period (6, 12, or 24 months)',
    returnType: 'Priority Fixed Yield',
    loanPower: 'Eligible as collateral under committee terms',
  },
];

const formatFrequency = (freq = 'ANNUALLY') => {
  const key = String(freq || 'ANNUALLY').toUpperCase();
  if (key === 'MONTHLY') return 'monthly';
  if (key === 'QUARTERLY') return 'quarterly';
  if (key === 'AT_MATURITY') return 'at maturity';
  return 'annually';
};

const SavingsComparisonTable = ({ externalProducts = null }) => {
  const [productsState, setProductsState] = useState(externalProducts || EMPTY_PUBLIC_PRODUCTS);

  useEffect(() => {
    if (externalProducts !== null) return undefined;
    let mounted = true;
    const load = async () => {
      try {
        const data = await fetchPublicProducts();
        if (mounted && data) setProductsState(data);
      } catch {
        // Fallback comparison parameters render gracefully when offline
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [externalProducts]);

  const activeCatalog = externalProducts || productsState;
  const savingsProducts = Array.isArray(activeCatalog?.savingsProducts)
    ? activeCatalog.savingsProducts
    : [];

  const shareCapitalRow = {
    vehicle: 'Share Capital Equity',
    purpose: 'Permanent SACCO ownership & AGM voting rights',
    minContribution: 'Declared per SACCO by-laws (transferable)',
    withdrawalRule: 'Non-withdrawable · Transferable to another member on exit',
    returnType: 'Annual Dividends on Paid-Up Shares',
    loanPower: 'Required baseline for active SACCO borrowing',
  };

  const liveRows = savingsProducts.map((sp) => {
    const codeUpper = String(sp.code || '').toUpperCase();
    const isBosa = codeUpper.includes('BOSA');
    return {
      vehicle: `${sp.name}${sp.code ? ` (${sp.code})` : ''}`,
      purpose: sp.description || 'Active member savings product',
      minContribution:
        Number(sp.minDeposit) > 0 ? `KES ${formatNumber(sp.minDeposit)}` : 'Flexible entry',
      withdrawalRule: sp.allowWithdrawal
        ? 'Withdrawable via M-Pesa, bank, or branch teller'
        : 'Held for commitment term / exit notice',
      returnType: `${Number(sp.interestRate || 0)}% p.a. (${formatFrequency(sp.postingFrequency)})`,
      loanPower: isBosa
        ? 'Primary collateral base for Development & Business loans'
        : 'Complements member liquidity and savings track record',
    };
  });

  const rows = [
    shareCapitalRow,
    ...(liveRows.length > 0 ? liveRows : FALLBACK_ROWS),
  ];

  return (
    <div className="mt-12 rounded-lg bg-white border border-[#E8E1D8] overflow-hidden">
      <div className="p-6 border-b border-[#E8E1D8] flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FAF7F1]">
        <div>
          <span className="text-xs uppercase tracking-[0.1em] text-[#614432] font-semibold">
            Side-by-Side Comparison
          </span>
          <h3 className="font-display text-xl font-bold text-[#1F1B18] mt-1">
            Compare Share Capital, BOSA Deposits, FOSA & Goal Savings Plans
          </h3>
        </div>
        {savingsProducts.length > 0 && (
          <span className="text-xs font-semibold px-3 py-1 rounded bg-[#493326] text-[#FAF7F1] shrink-0">
            Synced with {savingsProducts.length} Active Savings Products
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[720px]">
          <thead>
            <tr className="border-b border-[#E8E1D8] bg-[#FAF7F1] text-xs uppercase tracking-wider text-[#614432] font-semibold">
              <th className="py-3.5 px-5">Savings / Equity Vehicle</th>
              <th className="py-3.5 px-4">Minimum Deposit</th>
              <th className="py-3.5 px-4">Withdrawal Rules</th>
              <th className="py-3.5 px-4">Configured Yield</th>
              <th className="py-3.5 px-5">Borrowing Impact</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E1D8] text-sm text-[#4B433C]">
            {rows.map((row) => (
              <tr key={row.vehicle} className="hover:bg-[#FAF7F1]/70 transition-colors">
                <td className="py-4 px-5 align-top">
                  <div className="font-display font-bold text-[#1F1B18]">{row.vehicle}</div>
                  <div className="text-xs text-[#4B433C] mt-1">{row.purpose}</div>
                </td>
                <td className="py-4 px-4 align-top font-semibold text-[#1F1B18] tabular-nums">
                  {row.minContribution}
                </td>
                <td className="py-4 px-4 align-top leading-relaxed">
                  {row.withdrawalRule}
                </td>
                <td className="py-4 px-4 align-top font-semibold text-[#493326] tabular-nums">
                  {row.returnType}
                </td>
                <td className="py-4 px-5 align-top leading-relaxed">
                  {row.loanPower}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default SavingsComparisonTable;

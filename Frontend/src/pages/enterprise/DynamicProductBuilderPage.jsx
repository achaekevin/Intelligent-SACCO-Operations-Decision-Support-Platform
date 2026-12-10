import React, { useState, useEffect, useCallback } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'react-toastify';
import { fetchProducts, createProduct } from '../../services/enterpriseApi';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { formatErrorMessage, parseApiError } from '../../utils/apiError';

export default function DynamicProductBuilderPage() {
  const [products, setProducts] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState('LOAN');
  const [name, setName] = useState('');
  const [interestRate, setInterestRate] = useState(8.5);
  const [maxAmount, setMaxAmount] = useState(500000);
  const [gracePeriodMonths, setGracePeriodMonths] = useState(3);
  const [minDeposit, setMinDeposit] = useState(500);
  const [withdrawalLockMonths, setWithdrawalLockMonths] = useState(12);

  const loadProducts = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await fetchProducts();
      setProducts(data || []);
    } catch (err) {
      setLoadError(parseApiError(err));
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      await createProduct({
        name,
        type,
        interestRate: parseFloat(interestRate),
        maxAmount: parseFloat(maxAmount),
        gracePeriodMonths: parseInt(gracePeriodMonths, 10),
        minDeposit: parseFloat(minDeposit),
        withdrawalLockMonths: parseInt(withdrawalLockMonths, 10),
        description: `Dynamic ${type} product generated via Admin Builder.`,
      });
      toast.success('Product created successfully');
      setShowModal(false);
      setName('');
      loadProducts();
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to create product'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadProducts} />}
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex flex-col sm:flex-row justify-between sm:items-center gap-4 border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Dynamic Product Builder</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            Create and configure Savings &amp; Loan financial products with institutional policy limits.
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="px-5 py-3 bg-[#D7BE9D] hover:bg-[#C9AD88] font-semibold rounded-xl text-[#292521] flex items-center gap-2 transition-colors shrink-0"
        >
          <Plus className="w-5 h-5" /> Build New Product
        </button>
      </div>

      {/* Products Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {products.map((p) => (
          <div key={p.id} className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4 hover:border-[#79563F] dark:hover:border-[#D7BE9D] transition-colors">
            <div className="flex justify-between items-center">
              <span className={`px-2.5 py-0.5 rounded text-xs font-semibold uppercase ${p.type === 'SAVINGS' ? 'bg-success-light text-success' : 'bg-[#F1ECE4] dark:bg-ink-700 text-[#493326] dark:text-[#D7BE9D]'}`}>
                {p.type}
              </span>
              <span className="text-xs font-semibold text-[#493326] dark:text-[#D7BE9D] bg-[#FAF7F1] dark:bg-ink-900 px-2 py-0.5 rounded border border-[#E8E1D8] dark:border-ink-700 tabular-nums">
                {p.interestRate}% Interest
              </span>
            </div>

            <div>
              <h3 className="text-xl font-bold text-[#292521] dark:text-ivory">{p.name}</h3>
              <p className="text-xs text-[#746C64] dark:text-ink-300 mt-1 font-medium">{p.description}</p>
            </div>

            <div className="pt-3 border-t border-[#E8E1D8] dark:border-ink-700 space-y-2 text-xs font-semibold text-[#292521] dark:text-ink-100 tabular-nums">
              {p.type === 'SAVINGS' ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-[#746C64] dark:text-ink-300">Min Deposit:</span>
                    <span className="font-bold text-[#292521] dark:text-ivory">KES {p.minDeposit?.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#746C64] dark:text-ink-300">Withdrawal Lock:</span>
                    <span className="font-bold text-[#292521] dark:text-ivory">{p.withdrawalLockMonths} Months</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="text-[#746C64] dark:text-ink-300">Max Limit:</span>
                    <span className="font-bold text-[#292521] dark:text-ivory">KES {p.maxAmount?.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#746C64] dark:text-ink-300">Grace Period:</span>
                    <span className="font-bold text-[#292521] dark:text-ivory">{p.gracePeriodMonths} Months</span>
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-[#292521]/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 p-6 rounded-2xl max-w-md w-full shadow-2xl space-y-4">
            <h2 className="text-xl font-bold text-[#292521] dark:text-ivory border-b border-[#E8E1D8] dark:border-ink-700 pb-2">Build New Financial Product</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#292521] dark:text-ink-200 uppercase mb-1">Product Type</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl text-[#292521] dark:text-ivory focus:ring-2 focus:ring-[#79563F] outline-none"
                >
                  <option value="LOAN">Loan Product</option>
                  <option value="SAVINGS">Savings Product</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#292521] dark:text-ink-200 uppercase mb-1">Product Title</label>
                <input
                  type="text"
                  placeholder="e.g. Holiday Savings, Education Loan"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl text-[#292521] dark:text-ivory focus:ring-2 focus:ring-[#79563F] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#292521] dark:text-ink-200 uppercase mb-1">Annual Interest Rate (%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={interestRate}
                  onChange={(e) => setInterestRate(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl text-[#292521] dark:text-ivory focus:ring-2 focus:ring-[#79563F] outline-none"
                />
              </div>

              {type === 'SAVINGS' ? (
                <>
                  <div>
                    <label className="block text-xs font-bold text-[#292521] dark:text-ink-200 uppercase mb-1">Minimum Deposit (KES)</label>
                    <input
                      type="number"
                      value={minDeposit}
                      onChange={(e) => setMinDeposit(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl text-[#292521] dark:text-ivory focus:ring-2 focus:ring-[#79563F] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#292521] dark:text-ink-200 uppercase mb-1">Withdrawal Lock (Months)</label>
                    <input
                      type="number"
                      value={withdrawalLockMonths}
                      onChange={(e) => setWithdrawalLockMonths(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl text-[#292521] dark:text-ivory focus:ring-2 focus:ring-[#79563F] outline-none"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-bold text-[#292521] dark:text-ink-200 uppercase mb-1">Maximum Loan Cap (KES)</label>
                    <input
                      type="number"
                      value={maxAmount}
                      onChange={(e) => setMaxAmount(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl text-[#292521] dark:text-ivory focus:ring-2 focus:ring-[#79563F] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#292521] dark:text-ink-200 uppercase mb-1">Grace Period (Months)</label>
                    <input
                      type="number"
                      value={gracePeriodMonths}
                      onChange={(e) => setGracePeriodMonths(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl text-[#292521] dark:text-ivory focus:ring-2 focus:ring-[#79563F] outline-none"
                    />
                  </div>
                </>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="w-1/2 py-2.5 bg-[#F1ECE4] hover:bg-[#E8E1D8] dark:bg-ink-700 dark:hover:bg-ink-600 text-[#292521] dark:text-ivory font-semibold rounded-xl text-xs transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-1/2 py-2.5 bg-[#493326] hover:bg-[#5E4232] text-white font-semibold rounded-xl text-xs transition-colors"
                >
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

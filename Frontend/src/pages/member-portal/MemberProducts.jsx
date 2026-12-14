import { useState, useEffect, useCallback } from 'react'
import { toast } from 'react-toastify'
import { Package, Coins, Printer } from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import { SkeletonCard } from '../../components/loaders/Skeleton'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatKES } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const MemberProducts = () => {
  const [catalog, setCatalog] = useState({ savingsProducts: [], loanProducts: [] })
  const [dividends, setDividends] = useState({ shareAccounts: [], dividends: [], totalShareCapital: 0 })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [pRes, dRes] = await Promise.all([
        api.get('/api/v1/operations/products/active'),
        api.get('/api/v1/operations/my-dividends'),
      ])
      setCatalog(pRes.data?.data || { savingsProducts: [], loanProducts: [] })
      setDividends(dRes.data?.data || { shareAccounts: [], dividends: [], totalShareCapital: 0 })
    } catch (err) {
      const parsed = parseApiError(err)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load products and dividends'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  return (
    <div className="space-y-6">
      <PageHeader
        title="SACCO Products & Dividend Entitlements"
        subtitle="Explore available savings schemes, loan facilities, and annual dividend payouts"
      />
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadData} />}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card title="Available Savings Products">
              <div className="space-y-3 text-sm">
                {(catalog.savingsProducts || []).map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 space-y-1.5"
                  >
                    <div className="flex justify-between items-center gap-2 font-bold text-[#292521] dark:text-ivory">
                      <span className="flex items-center gap-1.5">
                        <Package size={15} className="text-[#493326] dark:text-[#D7BE9D]" /> {p.name}
                      </span>
                      <Badge variant="info">{p.interest_rate}% p.a.</Badge>
                    </div>
                    <p className="text-xs text-[#5A524B] dark:text-ink-300">{p.description}</p>
                    <p className="text-xs font-semibold text-[#292521] dark:text-ink-200 tabular-nums">
                      Min Deposit: {formatKES(p.min_deposit)} · Min Balance: {formatKES(p.min_balance)}
                    </p>
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Available Loan Products">
              <div className="space-y-3 text-sm">
                {(catalog.loanProducts || []).map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 space-y-1.5"
                  >
                    <div className="flex justify-between items-center gap-2 font-bold text-[#292521] dark:text-ivory">
                      <span>
                        {p.name} <span className="font-mono-id font-semibold text-xs">({p.code})</span>
                      </span>
                      <Badge variant="info">{p.interest_rate}% ({p.interest_type})</Badge>
                    </div>
                    <p className="text-xs font-semibold text-[#292521] dark:text-ink-200 tabular-nums">
                      Range: {formatKES(p.min_amount)} – {formatKES(p.max_amount)}
                    </p>
                    <p className="text-xs text-[#5A524B] dark:text-ink-300 tabular-nums">
                      Term: {p.min_duration_months}–{p.max_duration_months} months · Multiplier: {p.max_multiplier_of_savings}x savings
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card title="My Share Capital & Dividends">
            <div className="mb-4 p-4 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 flex flex-wrap justify-between items-center gap-2">
              <span className="text-sm font-bold text-[#292521] dark:text-ivory flex items-center gap-2">
                <Coins size={16} className="text-[#79563F] dark:text-[#D7BE9D]" /> Total Share Capital Balance
              </span>
              <div className="flex items-center gap-3">
                <span className="font-display text-xl font-bold text-[#493326] dark:text-[#D7BE9D] tabular-nums">
                  {formatKES(dividends.totalShareCapital || 0)}
                </span>
                <Button size="sm" variant="outline" icon={Printer} onClick={() => window.print()}>
                  Print Statement
                </Button>
              </div>
            </div>
            {(dividends.dividends || []).length === 0 ? (
              <p className="text-xs text-[#5A524B] dark:text-ink-300">
                No annual dividends declared for your share account yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-[#E8E1D8] dark:border-ink-700 bg-[#FAF7F1] dark:bg-ink-900/50 uppercase text-[#5A524B] dark:text-ink-300">
                      <th className="p-2.5">Financial Year</th>
                      <th className="p-2.5">Rate</th>
                      <th className="p-2.5 text-right">Gross</th>
                      <th className="p-2.5 text-right">WHT</th>
                      <th className="p-2.5 text-right">Net Payout</th>
                      <th className="p-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700">
                    {dividends.dividends.map((d) => (
                      <tr key={d.id}>
                        <td className="p-2.5 font-bold">{d.financial_year}</td>
                        <td className="p-2.5">{d.dividend_rate}%</td>
                        <td className="p-2.5 text-right">{formatKES(d.gross_dividend)}</td>
                        <td className="p-2.5 text-right">{formatKES(d.withholding_tax)}</td>
                        <td className="p-2.5 text-right font-bold">{formatKES(d.net_dividend)}</td>
                        <td className="p-2.5"><Badge>{d.status}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  )
}

export default MemberProducts

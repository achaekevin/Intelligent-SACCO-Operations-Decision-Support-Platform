import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Package, Coins } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import { formatKES } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const MemberProducts = () => {
  const [catalog, setCatalog] = useState({ savingsProducts: [], loanProducts: [] })
  const [dividends, setDividends] = useState({ shareAccounts: [], dividends: [], totalShareCapital: 0 })

  useEffect(() => {
    Promise.all([
      axios.get(`${API_URL}/operations/products/active`, authHeader()),
      axios.get(`${API_URL}/operations/my-dividends`, authHeader()),
    ])
      .then(([pRes, dRes]) => {
        setCatalog(pRes.data?.data || { savingsProducts: [], loanProducts: [] })
        setDividends(dRes.data?.data || { shareAccounts: [], dividends: [], totalShareCapital: 0 })
      })
      .catch(() => toast.error('Failed to load products and dividends'))
  }, [])

  return (
    <div className="space-y-6">
      <PageHeader title="SACCO Products &amp; Dividend Entitlements" subtitle="Explore available savings schemes, loan facilities, and annual dividend payouts" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Available Savings Products">
          <div className="space-y-3 text-sm">
            {(catalog.savingsProducts || []).map((p) => (
              <div key={p.id} className="p-4 rounded-xl bg-[#FAF7F1] border space-y-1">
                <div className="flex justify-between font-bold">
                  <span className="flex items-center gap-1.5"><Package size={15} className="text-[#493326]" /> {p.name}</span>
                  <Badge>{p.interest_rate}% p.a.</Badge>
                </div>
                <p className="text-xs text-[#746C64]">{p.description}</p>
                <p className="text-xs font-semibold">Min Deposit: {formatKES(p.min_deposit)} · Min Balance: {formatKES(p.min_balance)}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Available Loan Products">
          <div className="space-y-3 text-sm">
            {(catalog.loanProducts || []).map((p) => (
              <div key={p.id} className="p-4 rounded-xl bg-[#FAF7F1] border space-y-1">
                <div className="flex justify-between font-bold">
                  <span>{p.name} ({p.code})</span>
                  <Badge>{p.interest_rate}% ({p.interest_type})</Badge>
                </div>
                <p className="text-xs font-semibold">Range: {formatKES(p.min_amount)} – {formatKES(p.max_amount)}</p>
                <p className="text-xs text-[#746C64]">Term: {p.min_duration_months}–{p.max_duration_months} months · Multiplier: {p.max_multiplier_of_savings}x savings</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card title="My Share Capital &amp; Dividends">
        <div className="mb-4 p-4 rounded-xl bg-[#FAF7F1] border flex justify-between items-center">
          <span className="text-sm font-bold flex items-center gap-2"><Coins size={16} className="text-[#79563F]" /> Total Share Capital Balance</span>
          <span className="text-xl font-black text-[#493326]">{formatKES(dividends.totalShareCapital || 0)}</span>
        </div>
        {(dividends.dividends || []).length === 0 ? (
          <p className="text-xs text-[#746C64]">No annual dividends declared for your share account yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b bg-[#FAF7F1] uppercase text-[#746C64]">
                  <th className="p-2">Financial Year</th>
                  <th className="p-2">Rate</th>
                  <th className="p-2 text-right">Gross</th>
                  <th className="p-2 text-right">WHT</th>
                  <th className="p-2 text-right">Net Payout</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {dividends.dividends.map((d) => (
                  <tr key={d.id}>
                    <td className="p-2 font-bold">{d.financial_year}</td>
                    <td className="p-2">{d.dividend_rate}%</td>
                    <td className="p-2 text-right">{formatKES(d.gross_dividend)}</td>
                    <td className="p-2 text-right">{formatKES(d.withholding_tax)}</td>
                    <td className="p-2 text-right font-bold">{formatKES(d.net_dividend)}</td>
                    <td className="p-2"><Badge>{d.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}

export default MemberProducts

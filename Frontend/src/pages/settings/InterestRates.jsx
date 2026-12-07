import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Save } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const InterestRates = () => {
  const [loanProducts, setLoanProducts] = useState([])
  const [savingsProducts, setSavingsProducts] = useState([])

  const loadAll = async () => {
    try {
      const [lp, sp] = await Promise.all([
        axios.get(`${API_URL}/admin/products/loans`, authHeader()),
        axios.get(`${API_URL}/admin/products/savings`, authHeader()),
      ])
      setLoanProducts(lp.data?.data || [])
      setSavingsProducts(sp.data?.data || [])
    } catch {
      toast.error('Failed to load interest rates')
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const updateLoanRate = async (p) => {
    try {
      await axios.patch(`${API_URL}/admin/products/loans/${p.id}`, {
        interestRate: p.interest_rate,
        penaltyRate: p.penalty_rate,
      }, authHeader())
      toast.success(`Updated rates for ${p.name}`)
    } catch {
      toast.error('Failed to update loan rate')
    }
  }

  const updateSavingsRate = async (p) => {
    try {
      await axios.patch(`${API_URL}/admin/products/savings/${p.id}`, {
        interestRate: p.interest_rate,
      }, authHeader())
      toast.success(`Updated savings rate for ${p.name}`)
    } catch {
      toast.error('Failed to update savings rate')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Interest Rate & Penalty Configuration" subtitle="Configure lending rates, penalty rates, and annual deposit return rates" />

      <Card title="Loan Interest & Penalty Schedule">
        <div className="space-y-3">
          {loanProducts.map((p) => (
            <div key={p.id} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center p-3 rounded-xl bg-[#FAF7F1] border">
              <div>
                <p className="font-bold text-sm">{p.name}</p>
                <p className="text-xs text-[#746C64]">{p.code} · {p.interest_type}</p>
              </div>
              <div>
                <label className="text-xs text-[#746C64]">Annual Rate (%)</label>
                <input
                  type="number" step="0.1" value={p.interest_rate}
                  onChange={(e) => setLoanProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, interest_rate: e.target.value } : x)))}
                  className="w-full px-3 py-1.5 border bg-white rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-[#746C64]">Late Penalty (%)</label>
                <input
                  type="number" step="0.1" value={p.penalty_rate}
                  onChange={(e) => setLoanProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, penalty_rate: e.target.value } : x)))}
                  className="w-full px-3 py-1.5 border bg-white rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end">
                <Button size="sm" icon={Save} onClick={() => updateLoanRate(p)}>Update</Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Savings Interest Rates">
        <div className="space-y-3">
          {savingsProducts.map((p) => (
            <div key={p.id} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center p-3 rounded-xl bg-[#FAF7F1] border">
              <div>
                <p className="font-bold text-sm">{p.name}</p>
                <p className="text-xs text-[#746C64]">{p.code} · {p.interest_posting_frequency}</p>
              </div>
              <div>
                <label className="text-xs text-[#746C64]">Annual Interest (%)</label>
                <input
                  type="number" step="0.1" value={p.interest_rate}
                  onChange={(e) => setSavingsProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, interest_rate: e.target.value } : x)))}
                  className="w-full px-3 py-1.5 border bg-white rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end">
                <Button size="sm" icon={Save} onClick={() => updateSavingsRate(p)}>Update</Button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

export default InterestRates

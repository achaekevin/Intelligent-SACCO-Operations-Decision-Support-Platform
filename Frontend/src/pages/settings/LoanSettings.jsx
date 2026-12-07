import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Plus } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { formatKES } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const LoanSettings = () => {
  const [products, setProducts] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({
    name: '', code: '', interestRate: 12, interestType: 'REDUCING_BALANCE',
    minAmount: 5000, maxAmount: 2000000, minDurationMonths: 3, maxDurationMonths: 48,
    maxMultiplierOfSavings: 3, penaltyRate: 2,
  })

  const loadProducts = async () => {
    try {
      const res = await axios.get(`${API_URL}/admin/products/loans`, authHeader())
      setProducts(res.data?.data || [])
    } catch {
      setProducts([])
    }
  }

  useEffect(() => {
    loadProducts()
  }, [])

  const createProduct = async (e) => {
    e.preventDefault()
    try {
      await axios.post(`${API_URL}/admin/products/loans`, form, authHeader())
      toast.success('Loan product configured')
      setShowForm(false)
      loadProducts()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create loan product')
    }
  }

  const toggleStatus = async (p) => {
    try {
      await axios.patch(`${API_URL}/admin/products/loans/${p.id}`, { status: p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }, authHeader())
      toast.success('Loan product updated')
      loadProducts()
    } catch {
      toast.error('Update failed')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Loan Products & Interest Configuration"
        subtitle="Configure loan products, ceilings, multipliers, and interest methodologies"
        actions={<Button icon={Plus} onClick={() => setShowForm((s) => !s)}>{showForm ? 'Cancel' : 'New Loan Product'}</Button>}
      />

      {showForm && (
        <Card title="Create Loan Product">
          <form onSubmit={createProduct} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <input required placeholder="Product Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input required placeholder="Code (e.g. LN-SCH)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input type="number" step="0.1" placeholder="Interest Rate (%)" value={form.interestRate} onChange={(e) => setForm({ ...form, interestRate: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <select value={form.interestType} onChange={(e) => setForm({ ...form, interestType: e.target.value })} className="px-3 py-2 border rounded-xl">
              <option value="REDUCING_BALANCE">Reducing Balance</option>
              <option value="FLAT">Flat Rate</option>
            </select>
            <input type="number" placeholder="Min Amount" value={form.minAmount} onChange={(e) => setForm({ ...form, minAmount: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input type="number" placeholder="Max Amount" value={form.maxAmount} onChange={(e) => setForm({ ...form, maxAmount: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input type="number" placeholder="Max Duration (Months)" value={form.maxDurationMonths} onChange={(e) => setForm({ ...form, maxDurationMonths: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input type="number" step="0.5" placeholder="Savings Multiplier (e.g. 3)" value={form.maxMultiplierOfSavings} onChange={(e) => setForm({ ...form, maxMultiplierOfSavings: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input type="number" step="0.1" placeholder="Penalty Rate (%)" value={form.penaltyRate} onChange={(e) => setForm({ ...form, penaltyRate: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <div className="md:col-span-3 flex justify-end"><Button type="submit">Save Loan Product</Button></div>
          </form>
        </Card>
      )}

      <Card title="Configured Loan Products">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                <th className="p-3">Code</th>
                <th className="p-3">Product Name</th>
                <th className="p-3">Rate &amp; Method</th>
                <th className="p-3">Min - Max Limit</th>
                <th className="p-3">Multiplier</th>
                <th className="p-3">Status</th>
                <th className="p-3">Toggle</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="p-3 font-mono font-bold">{p.code}</td>
                  <td className="p-3 font-bold">{p.name}</td>
                  <td className="p-3">{p.interest_rate}% p.a. ({p.interest_type})</td>
                  <td className="p-3">{formatKES(p.min_amount)} – {formatKES(p.max_amount)}</td>
                  <td className="p-3">{p.max_multiplier_of_savings}x savings</td>
                  <td className="p-3"><Badge>{p.status}</Badge></td>
                  <td className="p-3">
                    <button onClick={() => toggleStatus(p)} className="text-xs font-bold text-[#493326] hover:underline">
                      {p.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

export default LoanSettings

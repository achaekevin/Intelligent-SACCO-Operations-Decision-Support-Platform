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

const SavingsSettings = () => {
  const [products, setProducts] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({
    name: '', code: '', description: '', interestRate: 5,
    interestPostingFrequency: 'ANNUALLY', minBalance: 500, minDeposit: 100, allowWithdrawal: true,
  })

  const loadProducts = async () => {
    try {
      const res = await axios.get(`${API_URL}/admin/products/savings`, authHeader())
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
      await axios.post(`${API_URL}/admin/products/savings`, form, authHeader())
      toast.success('Savings product created')
      setShowForm(false)
      loadProducts()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Creation failed')
    }
  }

  const toggleStatus = async (p) => {
    try {
      await axios.patch(`${API_URL}/admin/products/savings/${p.id}`, { status: p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }, authHeader())
      toast.success(`Savings product ${p.status === 'ACTIVE' ? 'deactivated' : 'activated'}`)
      loadProducts()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update product status')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Savings Products Configuration"
        subtitle="Manage BOSA, FOSA, and target savings account rules"
        actions={<Button icon={Plus} onClick={() => setShowForm((s) => !s)}>{showForm ? 'Cancel' : 'New Savings Product'}</Button>}
      />

      {showForm && (
        <Card title="Create Savings Product">
          <form onSubmit={createProduct} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <input required placeholder="Product Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input required placeholder="Code (e.g. SAV-PRM)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input type="number" step="0.1" placeholder="Interest Rate (%)" value={form.interestRate} onChange={(e) => setForm({ ...form, interestRate: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input type="number" placeholder="Minimum Balance" value={form.minBalance} onChange={(e) => setForm({ ...form, minBalance: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input type="number" placeholder="Minimum Deposit" value={form.minDeposit} onChange={(e) => setForm({ ...form, minDeposit: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <select value={form.interestPostingFrequency} onChange={(e) => setForm({ ...form, interestPostingFrequency: e.target.value })} className="px-3 py-2 border rounded-xl">
              <option value="MONTHLY">Monthly Interest Posting</option>
              <option value="QUARTERLY">Quarterly Interest Posting</option>
              <option value="ANNUALLY">Annual Interest Posting</option>
            </select>
            <input placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="md:col-span-2 px-3 py-2 border rounded-xl" />
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={form.allowWithdrawal} onChange={(e) => setForm({ ...form, allowWithdrawal: e.target.checked })} />
              Allow Withdrawals
            </label>
            <div className="md:col-span-3 flex justify-end"><Button type="submit">Save Savings Product</Button></div>
          </form>
        </Card>
      )}

      <Card title="Configured Savings Products">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                <th className="p-3">Code</th>
                <th className="p-3">Name</th>
                <th className="p-3">Interest Rate</th>
                <th className="p-3">Min Balance</th>
                <th className="p-3">Min Deposit</th>
                <th className="p-3">Status</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="p-3 font-mono font-bold">{p.code}</td>
                  <td className="p-3 font-bold">{p.name}</td>
                  <td className="p-3">{p.interest_rate}% ({p.interest_posting_frequency})</td>
                  <td className="p-3">{formatKES(p.min_balance)}</td>
                  <td className="p-3">{formatKES(p.min_deposit)}</td>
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

export default SavingsSettings

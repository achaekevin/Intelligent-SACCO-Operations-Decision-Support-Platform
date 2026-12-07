import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Plus } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import { formatKES, formatDate } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const IncomeExpenses = () => {
  const [data, setData] = useState({ incomeCategories: [], expenseCategories: [], income: [], expenses: [], summary: {} })
  const [form, setForm] = useState({
    kind: 'EXPENSE', categoryId: '', amount: '', party: '', description: '', date: new Date().toISOString().split('T')[0],
  })

  const loadData = async () => {
    try {
      const res = await axios.get(`${API_URL}/accounting/income-expenses`, authHeader())
      const payload = res.data?.data || { incomeCategories: [], expenseCategories: [], income: [], expenses: [], summary: {} }
      setData(payload)
      if (!form.categoryId && payload.expenseCategories?.length) {
        setForm((f) => ({ ...f, categoryId: payload.expenseCategories[0].id }))
      }
    } catch {
      toast.error('Failed to load income & expenses')
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const cats = form.kind === 'INCOME' ? data.incomeCategories : data.expenseCategories

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      await axios.post(`${API_URL}/accounting/income-expenses`, {
        ...form,
        categoryId: form.categoryId || cats[0]?.id,
      }, authHeader())
      toast.success(`${form.kind} recorded and posted to ledger`)
      setForm((f) => ({ ...f, amount: '', party: '', description: '' }))
      loadData()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Recording failed')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Income & Expenditure Management" subtitle="Record operating income and expenses with automatic GL journal posting" />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card title="Recorded Income"><p className="text-2xl font-black text-[#287A52]">{formatKES(data.summary?.totalIncome || 0)}</p></Card>
        <Card title="Operating Expenses"><p className="text-2xl font-black text-[#B42318]">{formatKES(data.summary?.totalExpenses || 0)}</p></Card>
        <Card title="Net Surplus"><p className="text-2xl font-black text-[#292521]">{formatKES(data.summary?.netSurplus || 0)}</p></Card>
      </div>

      <Card title="Record Income or Expenditure">
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <select
            value={form.kind}
            onChange={(e) => {
              const nextKind = e.target.value
              const list = nextKind === 'INCOME' ? data.incomeCategories : data.expenseCategories
              setForm({ ...form, kind: nextKind, categoryId: list[0]?.id || '' })
            }}
            className="px-3 py-2 border rounded-xl font-bold"
          >
            <option value="EXPENSE">Expense Voucher</option>
            <option value="INCOME">Income Receipt</option>
          </select>
          <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="px-3 py-2 border rounded-xl">
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input required type="number" step="0.01" min="1" placeholder="Amount (KES)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <input required placeholder={form.kind === 'INCOME' ? 'Received From' : 'Paid To'} value={form.party} onChange={(e) => setForm({ ...form, party: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <input required placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <input required type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <div className="md:col-span-3 flex justify-end">
            <Button type="submit" icon={Plus}>Post {form.kind === 'INCOME' ? 'Income' : 'Expense'}</Button>
          </div>
        </form>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Recent Income Vouchers">
          <div className="space-y-2 text-xs">
            {(data.income || []).length === 0 ? <p className="text-[#746C64]">No income vouchers recorded.</p> : data.income.map((i) => (
              <div key={i.id} className="flex justify-between p-3 rounded-xl bg-[#FAF7F1] border">
                <div><p className="font-bold">{i.description}</p><p className="text-[#746C64]">{i.received_from} · {formatDate(i.income_date)}</p></div>
                <span className="font-bold text-[#287A52]">{formatKES(i.amount)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Recent Expense Vouchers">
          <div className="space-y-2 text-xs">
            {(data.expenses || []).length === 0 ? <p className="text-[#746C64]">No expense vouchers recorded.</p> : data.expenses.map((ex) => (
              <div key={ex.id} className="flex justify-between p-3 rounded-xl bg-[#FAF7F1] border">
                <div><p className="font-bold">{ex.description}</p><p className="text-[#746C64]">{ex.paid_to} · {formatDate(ex.expense_date)}</p></div>
                <span className="font-bold text-[#B42318]">{formatKES(ex.amount)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}

export default IncomeExpenses

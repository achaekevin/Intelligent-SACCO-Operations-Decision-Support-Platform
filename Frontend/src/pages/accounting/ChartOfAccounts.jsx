import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Plus, BookOpen } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { formatKES } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const ChartOfAccounts = () => {
  const [accounts, setAccounts] = useState([])
  const [typeFilter, setTypeFilter] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ code: '', name: '', type: 'ASSET' })

  const loadAccounts = async () => {
    try {
      const qs = typeFilter ? `?type=${typeFilter}` : ''
      const res = await axios.get(`${API_URL}/accounting/accounts${qs}`, authHeader())
      setAccounts(res.data?.data || [])
    } catch {
      toast.error('Failed to load chart of accounts')
    }
  }

  useEffect(() => {
    loadAccounts()
  }, [typeFilter])

  const handleCreate = async (e) => {
    e.preventDefault()
    try {
      await axios.post(`${API_URL}/accounting/accounts`, form, authHeader())
      toast.success('GL Account added to Chart of Accounts')
      setShowForm(false)
      setForm({ code: '', name: '', type: 'ASSET' })
      loadAccounts()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add account')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chart of Accounts"
        subtitle="SACCO double-entry ledger structure and live account balances"
        actions={<Button icon={Plus} onClick={() => setShowForm((s) => !s)}>{showForm ? 'Cancel' : 'New Account'}</Button>}
      />

      {showForm && (
        <Card title="Add Ledger Account">
          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
            <input required placeholder="Code (e.g. 5003)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="px-3 py-2 border rounded-xl" />
            <input required placeholder="Account Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="sm:col-span-2 px-3 py-2 border rounded-xl" />
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="px-3 py-2 border rounded-xl">
              <option value="ASSET">Asset</option>
              <option value="LIABILITY">Liability</option>
              <option value="EQUITY">Equity</option>
              <option value="INCOME">Income</option>
              <option value="EXPENSE">Expense</option>
            </select>
            <div className="sm:col-span-4 flex justify-end"><Button type="submit">Create Account</Button></div>
          </form>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        {['', 'ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'].map((t) => (
          <button
            key={t || 'ALL'}
            onClick={() => setTypeFilter(t)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold ${typeFilter === t ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8]'}`}
          >
            {t || 'All Account Types'}
          </button>
        ))}
      </div>

      <Card title="Active General Ledger Accounts">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                <th className="p-3">Code</th>
                <th className="p-3">Account Name</th>
                <th className="p-3">Type</th>
                <th className="p-3">Normal Bal</th>
                <th className="p-3 text-right">Total Debit</th>
                <th className="p-3 text-right">Total Credit</th>
                <th className="p-3 text-right">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {accounts.map((a) => (
                <tr key={a.id} className="hover:bg-[#FAF7F1]">
                  <td className="p-3 font-mono font-bold"><span className="inline-flex items-center gap-1.5"><BookOpen size={13} className="text-[#79563F]" /> {a.code}</span></td>
                  <td className="p-3 font-bold">{a.name}</td>
                  <td className="p-3"><Badge>{a.type}</Badge></td>
                  <td className="p-3 text-xs uppercase text-[#746C64]">{a.normalBalance}</td>
                  <td className="p-3 text-right">{formatKES(a.totalDebit || 0)}</td>
                  <td className="p-3 text-right">{formatKES(a.totalCredit || 0)}</td>
                  <td className="p-3 text-right font-extrabold">{formatKES(a.balance || 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

export default ChartOfAccounts

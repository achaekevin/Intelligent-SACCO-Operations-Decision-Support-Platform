import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Scale, CheckCircle2 } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { formatKES, formatDate } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const ReconciliationsPage = () => {
  const [recs, setRecs] = useState([])
  const [mpesaTxns, setMpesaTxns] = useState([])
  const [bookBalances, setBookBalances] = useState({ BANK: 0, CASHBOOK: 0, MPESA: 0 })
  const [cashbook, setCashbook] = useState({ summary: {}, entries: [] })
  const [form, setForm] = useState({
    reconciliationType: 'BANK',
    statementDate: new Date().toISOString().split('T')[0],
    systemBalance: '',
    externalBalance: '',
    matchedCount: 0,
    unmatchedCount: 0,
    notes: '',
  })

  const loadAll = async () => {
    try {
      const [rRes, mRes, bRes, cRes] = await Promise.all([
        axios.get(`${API_URL}/accounting/reconciliations`, authHeader()),
        axios.get(`${API_URL}/mpesa/transactions?limit=25`, authHeader()).catch(() => ({ data: { data: [] } })),
        axios.get(`${API_URL}/accounting/book-balances`, authHeader()).catch(() => ({ data: { data: { BANK: 0, CASHBOOK: 0, MPESA: 0 } } })),
        axios.get(`${API_URL}/accounting/cashbook?limit=30`, authHeader()).catch(() => ({ data: { data: { summary: {}, entries: [] } } })),
      ])
      setRecs(rRes.data?.data || [])
      setMpesaTxns(mRes.data?.data || [])
      if (bRes.data?.data) setBookBalances(bRes.data.data)
      if (cRes.data?.data) setCashbook(cRes.data.data)
    } catch {
      toast.error('Failed to load reconciliations')
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const submitRecon = async (e) => {
    e.preventDefault()
    try {
      await axios.post(`${API_URL}/accounting/reconciliations`, form, authHeader())
      toast.success('Reconciliation statement logged')
      setForm({ ...form, systemBalance: '', externalBalance: '', notes: '' })
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not record reconciliation')
    }
  }

  const approveRecon = async (id) => {
    try {
      await axios.patch(`${API_URL}/accounting/reconciliations/${id}/approve`, {}, authHeader())
      toast.success('Reconciliation verified & approved')
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Maker-Checker blocked self-approval')
    }
  }

  const reconcileMpesa = async (id) => {
    try {
      await axios.patch(`${API_URL}/mpesa/transactions/${id}/reconcile`, {}, authHeader())
      toast.success('M-Pesa transaction marked reconciled')
      loadAll()
    } catch {
      toast.error('Failed to mark reconciled')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Bank, Cashbook & M-Pesa Reconciliation" subtitle="Verify physical cash, bank statements, and M-Pesa Paybill float against SACCO ledgers" />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
        <Card title="Cash & Bank GL Balance (1001)">
          <p className="text-xl font-black text-[#292521] dark:text-ivory">{formatKES(bookBalances.cashBankBalance || 0)}</p>
        </Card>
        <Card title="M-Pesa Clearing GL Balance (1002)">
          <p className="text-xl font-black text-[#493326] dark:text-[#D7BE9D]">{formatKES(bookBalances.mpesaBalance || 0)}</p>
        </Card>
        <Card title="Cashbook Net Movement (Recent 30)">
          <p className="text-xl font-black text-[#287A52]">{formatKES(cashbook.summary?.netMovement || 0)}</p>
        </Card>
      </div>

      <Card title="Prepare Reconciliation Statement">
        <form onSubmit={submitRecon} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <select value={form.reconciliationType} onChange={(e) => setForm({ ...form, reconciliationType: e.target.value })} className="px-3 py-2 border rounded-xl font-bold">
            <option value="BANK">Bank Statement Reconciliation</option>
            <option value="CASHBOOK">Cashbook Reconciliation</option>
            <option value="MPESA">M-Pesa Float Reconciliation</option>
          </select>
          <input type="date" value={form.statementDate} onChange={(e) => setForm({ ...form, statementDate: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <div className="flex gap-2">
            <input required type="number" step="0.01" placeholder="System Ledger Balance" value={form.systemBalance} onChange={(e) => setForm({ ...form, systemBalance: e.target.value })} className="flex-1 px-3 py-2 border rounded-xl" />
            <button
              type="button"
              onClick={() => {
                const bal = bookBalances[form.reconciliationType] ?? 0
                setForm((prev) => ({ ...prev, systemBalance: String(bal) }))
              }}
              className="px-2.5 py-2 rounded-xl border border-[#D7BE9D] bg-[#FAF7F1] text-xs font-semibold text-[#493326] hover:bg-[#EFE6D8] shrink-0"
            >
              Load Book
            </button>
          </div>
          <input required type="number" step="0.01" placeholder="External Statement Balance" value={form.externalBalance} onChange={(e) => setForm({ ...form, externalBalance: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <input placeholder="Notes / Variance Explanation" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="md:col-span-2 px-3 py-2 border rounded-xl" />
          <div className="md:col-span-3 flex flex-wrap justify-between items-center gap-3">
            {form.systemBalance !== '' && form.externalBalance !== '' && (
              <span className="text-xs font-semibold tabular-nums text-[#493326]">
                Computed Variance: {formatKES((parseFloat(form.externalBalance) || 0) - (parseFloat(form.systemBalance) || 0))}
              </span>
            )}
            <Button type="submit" icon={Scale}>Record Reconciliation</Button>
          </div>
        </form>
      </Card>

      <Card title="Reconciliation History">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                <th className="p-3">Channel</th>
                <th className="p-3">Date</th>
                <th className="p-3 text-right">System</th>
                <th className="p-3 text-right">Statement</th>
                <th className="p-3 text-right">Variance</th>
                <th className="p-3">Status</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {recs.length === 0 ? <tr><td colSpan="7" className="p-4 text-center text-[#746C64]">No reconciliations submitted yet.</td></tr> : recs.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-bold">{r.reconciliation_type}</td>
                  <td className="p-3 text-xs">{formatDate(r.statement_date)}</td>
                  <td className="p-3 text-right">{formatKES(r.system_balance)}</td>
                  <td className="p-3 text-right">{formatKES(r.external_balance)}</td>
                  <td className="p-3 text-right font-bold">{formatKES(r.variance)}</td>
                  <td className="p-3"><Badge>{r.status}</Badge></td>
                  <td className="p-3">
                    {r.status !== 'APPROVED' && (
                      <button onClick={() => approveRecon(r.id)} className="text-xs font-bold text-[#287A52] hover:underline flex items-center gap-1">
                        <CheckCircle2 size={13} /> Verify (Checker)
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="M-Pesa Transactions Queue">
        <div className="space-y-2 text-xs">
          {mpesaTxns.length === 0 ? <p className="text-[#746C64]">No M-Pesa transactions recorded.</p> : mpesaTxns.map((m) => (
            <div key={m.id} className="flex justify-between items-center p-3 rounded-xl border bg-[#FAF7F1]">
              <div>
                <p className="font-bold">{m.mpesaReceiptNumber || m.mpesa_receipt_number || m.accountReference || m.id}</p>
                <p className="text-[#746C64]">{m.phoneNumber || m.phone_number} · {formatKES(m.amount)}</p>
              </div>
              <div className="flex items-center gap-3">
                <Badge>{m.status}</Badge>
                {String(m.status).toUpperCase() !== 'RECONCILED' && (
                  <button onClick={() => reconcileMpesa(m.id)} className="font-bold text-[#493326] hover:underline">Mark Reconciled</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

export default ReconciliationsPage

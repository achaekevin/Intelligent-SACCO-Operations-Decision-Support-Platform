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
      const [rRes, mRes] = await Promise.all([
        axios.get(`${API_URL}/accounting/reconciliations`, authHeader()),
        axios.get(`${API_URL}/mpesa/transactions?limit=25`, authHeader()).catch(() => ({ data: { data: [] } })),
      ])
      setRecs(rRes.data?.data || [])
      setMpesaTxns(mRes.data?.data || [])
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

      <Card title="Prepare Reconciliation Statement">
        <form onSubmit={submitRecon} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <select value={form.reconciliationType} onChange={(e) => setForm({ ...form, reconciliationType: e.target.value })} className="px-3 py-2 border rounded-xl font-bold">
            <option value="BANK">Bank Statement Reconciliation</option>
            <option value="CASHBOOK">Cashbook Reconciliation</option>
            <option value="MPESA">M-Pesa Float Reconciliation</option>
          </select>
          <input type="date" value={form.statementDate} onChange={(e) => setForm({ ...form, statementDate: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <input required type="number" step="0.01" placeholder="System Ledger Balance" value={form.systemBalance} onChange={(e) => setForm({ ...form, systemBalance: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <input required type="number" step="0.01" placeholder="External Statement Balance" value={form.externalBalance} onChange={(e) => setForm({ ...form, externalBalance: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <input placeholder="Notes / Variance Explanation" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="md:col-span-2 px-3 py-2 border rounded-xl" />
          <div className="md:col-span-3 flex justify-end"><Button type="submit" icon={Scale}>Record Reconciliation</Button></div>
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

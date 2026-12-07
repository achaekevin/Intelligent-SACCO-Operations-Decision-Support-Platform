import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Plus, RotateCcw, Lock } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { formatKES, formatDate } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const Journals = () => {
  const [entries, setEntries] = useState([])
  const [accounts, setAccounts] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [description, setDescription] = useState('')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [lines, setLines] = useState([
    { accountCode: '1001', type: 'debit', amount: '' },
    { accountCode: '4002', type: 'credit', amount: '' },
  ])

  const loadAll = async () => {
    try {
      const [jRes, aRes] = await Promise.all([
        axios.get(`${API_URL}/accounting/journal-entries?limit=50`, authHeader()),
        axios.get(`${API_URL}/accounting/accounts`, authHeader()),
      ])
      setEntries(jRes.data?.data || [])
      setAccounts(aRes.data?.data || [])
    } catch {
      toast.error('Failed to load journal entries')
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const totalDr = lines.filter((l) => l.type === 'debit').reduce((s, l) => s + parseFloat(l.amount || 0), 0)
  const totalCr = lines.filter((l) => l.type === 'credit').reduce((s, l) => s + parseFloat(l.amount || 0), 0)
  const isBalanced = totalDr > 0 && Math.abs(totalDr - totalCr) < 0.01

  const submitJournal = async (e) => {
    e.preventDefault()
    if (!isBalanced) {
      toast.error('Journal entry must balance (Debits must equal Credits)')
      return
    }
    try {
      await axios.post(`${API_URL}/accounting/journal-entries`, {
        description,
        date,
        lines: lines.map((l) => ({ ...l, amount: parseFloat(l.amount) })),
      }, authHeader())
      toast.success('Balanced journal entry posted to General Ledger')
      setShowForm(false)
      setDescription('')
      setLines([
        { accountCode: '1001', type: 'debit', amount: '' },
        { accountCode: '4002', type: 'credit', amount: '' },
      ])
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to post journal')
    }
  }

  const handleReverse = async (entry) => {
    const reason = window.prompt(`Enter reason for controlled reversal of ${entry.reference}:`)
    if (!reason || reason.trim().length < 3) return
    try {
      await axios.post(`${API_URL}/accounting/journal-entries/${entry.id}/reverse`, { reason }, authHeader())
      toast.success(`Controlled offsetting reversal posted for ${entry.reference}`)
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Reversal blocked (check maker-checker or duplicate reversal)')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Journal Entries & Controlled Reversals"
        subtitle="Post balanced double-entry journals. Posted records are immutable and require offsetting reversals."
        actions={<Button icon={Plus} onClick={() => setShowForm((s) => !s)}>{showForm ? 'Cancel' : 'Post Journal Entry'}</Button>}
      />

      <div className="p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] text-xs text-[#493326] flex items-center gap-2">
        <Lock size={14} /> Accounting Control Active: Posted financial entries cannot be edited or deleted directly. Use controlled reversal for adjustments.
      </div>

      {showForm && (
        <Card title="New Double-Entry Journal Posting">
          <form onSubmit={submitJournal} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
              <input required placeholder="Narration / Description" value={description} onChange={(e) => setDescription(e.target.value)} className="md:col-span-2 px-3 py-2 border rounded-xl" />
              <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 border rounded-xl" />
            </div>
            <div className="space-y-2">
              {lines.map((ln, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-sm">
                  <select
                    value={ln.accountCode}
                    onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, accountCode: e.target.value } : x)))}
                    className="sm:col-span-2 px-3 py-2 border rounded-xl"
                  >
                    {accounts.map((a) => <option key={a.id} value={a.code}>{a.code} - {a.name}</option>)}
                  </select>
                  <select
                    value={ln.type}
                    onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, type: e.target.value } : x)))}
                    className="px-3 py-2 border rounded-xl"
                  >
                    <option value="debit">Debit (DR)</option>
                    <option value="credit">Credit (CR)</option>
                  </select>
                  <input
                    required type="number" step="0.01" min="0.01" placeholder="Amount"
                    value={ln.amount}
                    onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
                    className="px-3 py-2 border rounded-xl"
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap justify-between items-center gap-3 pt-2 border-t text-xs">
              <div className="flex gap-3 font-bold">
                <span>Debits: {formatKES(totalDr)}</span>
                <span>Credits: {formatKES(totalCr)}</span>
                <span className={isBalanced ? 'text-[#287A52]' : 'text-[#B42318]'}>
                  {isBalanced ? 'Balanced' : 'Out of Balance'}
                </span>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setLines([...lines, { accountCode: accounts[0]?.code || '1001', type: 'debit', amount: '' }])}>+ Add Line</Button>
                <Button type="submit" size="sm" disabled={!isBalanced}>Post Entry</Button>
              </div>
            </div>
          </form>
        </Card>
      )}

      <Card title="Posted Journal Register">
        <div className="space-y-3">
          {entries.length === 0 ? (
            <p className="text-sm text-[#746C64] py-4">No journal entries posted yet.</p>
          ) : entries.map((e) => (
            <div key={e.id} className="p-4 rounded-xl border bg-white space-y-2">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <span className="font-mono font-bold text-xs text-[#79563F]">{e.reference}</span> · <span className="text-xs text-[#746C64]">{formatDate(e.date)}</span>
                  <p className="font-bold text-sm text-[#292521]">{e.description}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-extrabold">{formatKES(e.totalDebit)}</span>
                  <Badge>{e.status}</Badge>
                  {!String(e.description || '').startsWith('[REVERSAL OF ') && (
                    <button
                      onClick={() => handleReverse(e)}
                      className="text-xs font-bold text-[#B42318] hover:underline flex items-center gap-1"
                    >
                      <RotateCcw size={13} /> Reverse
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs text-[#746C64] bg-[#FAF7F1] p-2 rounded-lg">
                {(e.lines || []).map((ln) => (
                  <div key={ln.id} className="flex justify-between">
                    <span>{ln.account?.code} {ln.account?.name}</span>
                    <span className="font-mono font-semibold">{ln.debit > 0 ? `DR ${formatKES(ln.debit)}` : `CR ${formatKES(ln.credit)}`}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

export default Journals

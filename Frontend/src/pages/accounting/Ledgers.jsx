import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import { formatKES, formatDate } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const Ledgers = () => {
  const [rows, setRows] = useState([])
  const [accounts, setAccounts] = useState([])
  const [accountId, setAccountId] = useState('')

  const loadData = async () => {
    try {
      const qs = accountId ? `?accountId=${accountId}` : ''
      const [glRes, coaRes] = await Promise.all([
        axios.get(`${API_URL}/accounting/general-ledger${qs}`, authHeader()),
        axios.get(`${API_URL}/accounting/accounts`, authHeader()),
      ])
      setRows(glRes.data?.data || [])
      setAccounts(coaRes.data?.data || [])
    } catch {
      toast.error('Failed to load general ledger')
    }
  }

  useEffect(() => {
    loadData()
  }, [accountId])

  return (
    <div className="space-y-6">
      <PageHeader title="General Ledger" subtitle="Complete chronological ledger postings and running account balances" />

      <div className="flex gap-3">
        <select
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          className="px-3 py-2 border bg-white rounded-xl text-sm font-semibold"
        >
          <option value="">All Accounts</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
        </select>
      </div>

      <Card title="General Ledger Postings">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                <th className="p-3">Date</th>
                <th className="p-3">Entry #</th>
                <th className="p-3">Account</th>
                <th className="p-3">Narration</th>
                <th className="p-3 text-right">Debit</th>
                <th className="p-3 text-right">Credit</th>
                <th className="p-3 text-right">Running Bal</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.length === 0 ? (
                <tr><td colSpan="7" className="p-4 text-center text-[#746C64]">No general ledger postings yet.</td></tr>
              ) : rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 text-xs">{formatDate(r.postingDate)}</td>
                  <td className="p-3 font-mono text-xs">{r.entryNumber}</td>
                  <td className="p-3 font-semibold">{r.accountCode} {r.accountName}</td>
                  <td className="p-3 text-xs text-[#746C64]">{r.narration}</td>
                  <td className="p-3 text-right">{r.debit > 0 ? formatKES(r.debit) : '—'}</td>
                  <td className="p-3 text-right">{r.credit > 0 ? formatKES(r.credit) : '—'}</td>
                  <td className="p-3 text-right font-bold">{formatKES(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

export default Ledgers

import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Download, Printer } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { formatKES } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const TrialBalance = () => {
  const [data, setData] = useState({ accounts: [], totalDebits: 0, totalCredits: 0, isBalanced: true })

  useEffect(() => {
    axios.get(`${API_URL}/accounting/trial-balance`, authHeader())
      .then((res) => setData(res.data?.data || { accounts: [], totalDebits: 0, totalCredits: 0, isBalanced: true }))
      .catch(() => toast.error('Failed to load trial balance'))
  }, [])

  const exportCsv = () => {
    const lines = ['Code,Account Name,Type,Debit Balance,Credit Balance']
    for (const a of data.accounts || []) {
      lines.push(`"${a.code}","${a.name}","${a.type}",${a.debitBalance ?? 0},${a.creditBalance ?? 0}`)
    }
    const blob = new window.Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `trial-balance-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trial Balance"
        subtitle="Verification of total general ledger debits against credits"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" icon={Download} onClick={exportCsv}>Export CSV</Button>
            <Button size="sm" icon={Printer} onClick={() => window.print()}>Print / PDF</Button>
          </div>
        }
      />

      <div className="flex items-center gap-3">
        <Badge>{data.isBalanced ? 'Trial Balance In Balance' : 'Out of Balance'}</Badge>
      </div>

      <Card title="General Ledger Trial Balance">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E8E1D8] dark:border-ink-700 bg-[#FAF7F1] dark:bg-ink-900/50 text-xs uppercase text-[#5A524B] dark:text-ink-300">
                <th className="p-3">Account Code</th>
                <th className="p-3">Account Name</th>
                <th className="p-3">Classification</th>
                <th className="p-3 text-right">Debit (KES)</th>
                <th className="p-3 text-right">Credit (KES)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700">
              {(data.accounts || []).map((a) => (
                <tr key={a.id} className="hover:bg-[#FAF7F1]/60 dark:hover:bg-ink-700/30">
                  <td className="p-3 font-mono-id font-bold">{a.code}</td>
                  <td className="p-3 font-semibold">{a.name}</td>
                  <td className="p-3 text-xs uppercase text-[#5A524B] dark:text-ink-300">{a.type}</td>
                  <td className="p-3 text-right tabular-nums">{formatKES(a.debitBalance ?? (a.normalBalance === 'debit' ? a.balance : 0))}</td>
                  <td className="p-3 text-right tabular-nums">{formatKES(a.creditBalance ?? (a.normalBalance === 'credit' ? a.balance : 0))}</td>
                </tr>
              ))}
              <tr className="bg-[#FAF7F1] dark:bg-ink-900/60 font-bold border-t-2 border-[#D7BE9D] dark:border-ink-600">
                <td colSpan="3" className="p-3 text-right uppercase">Totals</td>
                <td className="p-3 text-right tabular-nums">{formatKES(data.totalDebits)}</td>
                <td className="p-3 text-right tabular-nums">{formatKES(data.totalCredits)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

export default TrialBalance

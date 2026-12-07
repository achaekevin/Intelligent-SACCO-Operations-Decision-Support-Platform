import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Download, Printer } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import { formatKES } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const ProfitAndLoss = () => {
  const [data, setData] = useState({ income: [], expenses: [], totalIncome: 0, totalExpenses: 0, netIncome: 0 })
  const [dates, setDates] = useState({ startDate: '', endDate: '' })

  const loadReport = async () => {
    try {
      const qs = new window.URLSearchParams(Object.fromEntries(Object.entries(dates).filter(([, v]) => v))).toString()
      const res = await axios.get(`${API_URL}/accounting/profit-loss${qs ? `?${qs}` : ''}`, authHeader())
      setData(res.data?.data || { income: [], expenses: [], totalIncome: 0, totalExpenses: 0, netIncome: 0 })
    } catch {
      toast.error('Failed to load income statement')
    }
  }

  useEffect(() => {
    loadReport()
  }, [])

  const exportCsv = () => {
    const lines = ['Section,Code,Account,Balance']
    ;(data.income || []).forEach((i) => lines.push(`"Income","${i.code}","${i.name}",${i.balance}`))
    ;(data.expenses || []).forEach((e) => lines.push(`"Expense","${e.code}","${e.name}",${e.balance}`))
    lines.push(`"Summary","","Net Surplus / Loss",${data.netIncome}`)
    const url = window.URL.createObjectURL(new window.Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `profit-and-loss-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profit & Loss Statement"
        subtitle="SACCO operating revenue, interest income, expenses, and net surplus"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" icon={Download} onClick={exportCsv}>Export CSV</Button>
            <Button size="sm" icon={Printer} onClick={() => window.print()}>Print / PDF</Button>
          </div>
        }
      />

      <div className="flex flex-wrap gap-3 items-center">
        <input type="date" value={dates.startDate} onChange={(e) => setDates({ ...dates, startDate: e.target.value })} className="px-3 py-1.5 border rounded-xl text-sm" />
        <input type="date" value={dates.endDate} onChange={(e) => setDates({ ...dates, endDate: e.target.value })} className="px-3 py-1.5 border rounded-xl text-sm" />
        <Button size="sm" onClick={loadReport}>Refresh Statement</Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card title="Total Income"><p className="text-2xl font-black text-[#287A52]">{formatKES(data.totalIncome)}</p></Card>
        <Card title="Total Expenses"><p className="text-2xl font-black text-[#B42318]">{formatKES(data.totalExpenses)}</p></Card>
        <Card title="Net Surplus / (Loss)"><p className="text-2xl font-black text-[#292521]">{formatKES(data.netIncome)}</p></Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Income Accounts">
          <div className="space-y-2 text-sm">
            {(data.income || []).map((a) => (
              <div key={a.id} className="flex justify-between p-2 border-b">
                <span>{a.code} — {a.name}</span>
                <span className="font-bold">{formatKES(a.balance)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Expense Accounts">
          <div className="space-y-2 text-sm">
            {(data.expenses || []).map((a) => (
              <div key={a.id} className="flex justify-between p-2 border-b">
                <span>{a.code} — {a.name}</span>
                <span className="font-bold">{formatKES(a.balance)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}

export default ProfitAndLoss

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

const BalanceSheet = () => {
  const [bs, setBs] = useState({ assets: [], liabilities: [], equity: [], totalAssets: 0, totalLiabilities: 0, totalEquity: 0, isBalanced: true })
  const [cf, setCf] = useState({ inflow: 0, outflow: 0, netCashFlow: 0 })

  useEffect(() => {
    Promise.all([
      axios.get(`${API_URL}/accounting/balance-sheet`, authHeader()),
      axios.get(`${API_URL}/accounting/cash-flow`, authHeader()),
    ])
      .then(([bRes, cRes]) => {
        if (bRes.data?.data) setBs(bRes.data.data)
        if (cRes.data?.data) setCf(cRes.data.data)
      })
      .catch(() => toast.error('Failed to load balance sheet'))
  }, [])

  const exportCsv = () => {
    const lines = ['Section,Code,Account,Balance']
    ;(bs.assets || []).forEach((a) => lines.push(`"Asset","${a.code}","${a.name}",${a.balance}`))
    ;(bs.liabilities || []).forEach((l) => lines.push(`"Liability","${l.code}","${l.name}",${l.balance}`))
    ;(bs.equity || []).forEach((e) => lines.push(`"Equity","${e.code}","${e.name}",${e.balance}`))
    const url = window.URL.createObjectURL(new window.Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `balance-sheet-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Balance Sheet & Cash Flow Statement"
        subtitle="Statement of financial position (Assets = Liabilities + Equity) and cash flow movements"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" icon={Download} onClick={exportCsv}>Export CSV</Button>
            <Button size="sm" icon={Printer} onClick={() => window.print()}>Print / PDF</Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card title="Total Assets"><p className="text-xl font-black">{formatKES(bs.totalAssets)}</p></Card>
        <Card title="Total Liabilities"><p className="text-xl font-black">{formatKES(bs.totalLiabilities)}</p></Card>
        <Card title="Total Equity & Surplus"><p className="text-xl font-black">{formatKES(bs.totalEquity)}</p></Card>
        <Card title="Net Cash Flow"><p className="text-xl font-black text-[#287A52]">{formatKES(cf.netCashFlow)}</p></Card>
      </div>

      <div className="flex items-center gap-3">
        <Badge>{bs.isBalanced ? 'Assets = Liabilities + Equity (Balanced)' : 'Check Ledger Alignment'}</Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card title="Assets">
          <div className="space-y-2 text-sm">
            {(bs.assets || []).map((a) => (
              <div key={a.id} className="flex justify-between p-2 border-b">
                <span>{a.code} {a.name}</span>
                <span className="font-bold">{formatKES(a.balance)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Liabilities">
          <div className="space-y-2 text-sm">
            {(bs.liabilities || []).map((a) => (
              <div key={a.id} className="flex justify-between p-2 border-b">
                <span>{a.code} {a.name}</span>
                <span className="font-bold">{formatKES(a.balance)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Equity & Reserves">
          <div className="space-y-2 text-sm">
            {(bs.equity || []).map((a) => (
              <div key={a.id} className="flex justify-between p-2 border-b">
                <span>{a.code} {a.name}</span>
                <span className="font-bold">{formatKES(a.balance)}</span>
              </div>
            ))}
            <div className="flex justify-between p-2 border-b text-[#287A52] font-bold">
              <span>Current Period Surplus</span>
              <span>{formatKES(bs.currentSurplus || 0)}</span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}

export default BalanceSheet

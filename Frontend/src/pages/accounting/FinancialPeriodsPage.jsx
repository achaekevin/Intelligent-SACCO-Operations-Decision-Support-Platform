import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { CalendarClock, Lock, Plus } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { formatDate } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const FinancialPeriodsPage = () => {
  const [periods, setPeriods] = useState([])
  const [form, setForm] = useState({ periodName: '', startDate: '', endDate: '' })

  const loadPeriods = async () => {
    try {
      const res = await axios.get(`${API_URL}/accounting/periods`, authHeader())
      setPeriods(res.data?.data || [])
    } catch {
      toast.error('Failed to load financial periods')
    }
  }

  useEffect(() => {
    loadPeriods()
  }, [])

  const openPeriod = async (e) => {
    e.preventDefault()
    try {
      await axios.post(`${API_URL}/accounting/periods`, form, authHeader())
      toast.success('Financial period opened')
      setForm({ periodName: '', startDate: '', endDate: '' })
      loadPeriods()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create period')
    }
  }

  const closePeriod = async (p) => {
    const notes = window.prompt(`Closing ${p.period_name} blocks backdated journal postings. Enter closing notes:`)
    if (!notes) return
    try {
      await axios.post(`${API_URL}/accounting/periods/${p.id}/close`, { closingNotes: notes }, authHeader())
      toast.success(`Financial period ${p.period_name} closed`)
      loadPeriods()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Period close failed')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Financial Period Management" subtitle="Control accounting fiscal windows and lock closed periods against backdated entries" />

      <Card title="Open Accounting Period">
        <form onSubmit={openPeriod} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
          <input required placeholder="Period Name (e.g. Q1 2027)" value={form.periodName} onChange={(e) => setForm({ ...form, periodName: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <input required type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <input required type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="px-3 py-2 border rounded-xl" />
          <Button type="submit" icon={Plus}>Open Period</Button>
        </form>
      </Card>

      <Card title="Fiscal Periods">
        <div className="space-y-3">
          {periods.map((p) => (
            <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl border bg-[#FAF7F1] gap-3">
              <div>
                <p className="font-bold text-sm flex items-center gap-2"><CalendarClock size={15} className="text-[#493326]" /> {p.period_name}</p>
                <p className="text-xs text-[#746C64]">{formatDate(p.start_date)} to {formatDate(p.end_date)}</p>
              </div>
              <div className="flex items-center gap-3">
                <Badge>{p.status}</Badge>
                {p.status === 'OPEN' && (
                  <Button size="sm" variant="outline" icon={Lock} onClick={() => closePeriod(p)}>Close Period</Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

export default FinancialPeriodsPage

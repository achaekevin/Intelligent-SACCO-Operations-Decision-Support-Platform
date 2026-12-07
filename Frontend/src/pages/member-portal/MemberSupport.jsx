import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { HelpCircle, Send } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { formatDateTime } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const MemberSupport = () => {
  const [tickets, setTickets] = useState([])
  const [form, setForm] = useState({ category: 'SAVINGS', subject: '', description: '', priority: 'MEDIUM' })

  const loadTickets = async () => {
    try {
      const res = await axios.get(`${API_URL}/operations/tickets`, authHeader())
      setTickets(res.data?.data || [])
    } catch {
      setTickets([])
    }
  }

  useEffect(() => {
    loadTickets()
  }, [])

  const submitTicket = async (e) => {
    e.preventDefault()
    try {
      await axios.post(`${API_URL}/operations/tickets`, form, authHeader())
      toast.success('Support request submitted to SACCO management')
      setForm({ category: 'SAVINGS', subject: '', description: '', priority: 'MEDIUM' })
      loadTickets()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Submission failed')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Complaints &amp; Member Support" subtitle="Submit inquiries, dispute transactions, or track resolution status" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Submit Support Request / Complaint">
          <form onSubmit={submitTicket} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="px-3 py-2 border rounded-xl">
                <option value="SAVINGS">Savings &amp; Deposits</option>
                <option value="LOANS">Loans &amp; Guarantors</option>
                <option value="MPESA">M-Pesa Integration</option>
                <option value="GENERAL">General Inquiry</option>
              </select>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="px-3 py-2 border rounded-xl">
                <option value="LOW">Low Priority</option>
                <option value="MEDIUM">Medium Priority</option>
                <option value="HIGH">High Priority</option>
              </select>
            </div>
            <input required placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="w-full px-3 py-2 border rounded-xl" />
            <textarea required rows={4} placeholder="Describe your concern or request in detail..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border rounded-xl" />
            <Button type="submit" icon={Send}>Submit Ticket</Button>
          </form>
        </Card>

        <Card title="My Support History">
          {tickets.length === 0 ? (
            <p className="text-xs text-[#746C64] py-4 flex items-center gap-2"><HelpCircle size={15} /> You have no open tickets.</p>
          ) : (
            <div className="space-y-3 text-xs">
              {tickets.map((t) => (
                <div key={t.id} className="p-3 rounded-xl bg-[#FAF7F1] border space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="font-mono text-[#79563F]">{t.ticket_number} · {t.category}</span>
                    <Badge>{t.status}</Badge>
                  </div>
                  <p className="font-bold text-sm text-[#292521]">{t.subject}</p>
                  <p className="text-[#746C64]">{t.description}</p>
                  {t.resolution_notes && <p className="text-[#287A52] font-semibold mt-1">Resolution: {t.resolution_notes}</p>}
                  <p className="text-[11px] text-[#746C64]">{formatDateTime(t.created_at)}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

export default MemberSupport

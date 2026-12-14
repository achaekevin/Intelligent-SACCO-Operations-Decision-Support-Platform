import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { MessageSquareWarning, Megaphone, CheckCircle } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { formatDateTime } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const ComplaintsDesk = () => {
  const [tickets, setTickets] = useState([])
  const [announcements, setAnnouncements] = useState([])
  const [statusFilter, setStatusFilter] = useState('')
  const [selected, setSelected] = useState(null)
  const [resolutionNotes, setResolutionNotes] = useState('')
  const [annForm, setAnnForm] = useState({ title: '', message: '', priority: 'NORMAL' })

  const loadData = async () => {
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : ''
      const [tRes, aRes] = await Promise.all([
        axios.get(`${API_URL}/operations/tickets${qs}`, authHeader()),
        axios.get(`${API_URL}/operations/announcements`, authHeader()),
      ])
      setTickets(tRes.data?.data || [])
      setAnnouncements(aRes.data?.data || [])
    } catch {
      toast.error('Failed to load operational tickets')
    }
  }

  useEffect(() => {
    loadData()
  }, [statusFilter])

  const updateTicket = async (status) => {
    if (!selected) return
    try {
      await axios.patch(`${API_URL}/operations/tickets/${selected.id}`, {
        status,
        resolutionNotes,
      }, authHeader())
      toast.success(`Ticket ${selected.ticket_number} marked ${status}`)
      setSelected(null)
      setResolutionNotes('')
      loadData()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Update failed')
    }
  }

  const publishAnnouncement = async (e) => {
    e.preventDefault()
    try {
      await axios.post(`${API_URL}/operations/announcements`, annForm, authHeader())
      toast.success('SACCO Announcement published')
      setAnnForm({ title: '', message: '', priority: 'NORMAL' })
      loadData()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to publish announcement')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Member Complaints, Escalations & Announcements"
        subtitle="Manage escalated member support tickets and broadcast SACCO notices"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <Card title="Member Complaints & Support Queue">
            <div className="flex justify-end mb-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 border rounded-xl text-xs font-bold"
              >
                <option value="">All Statuses</option>
                <option value="OPEN">Open</option>
                <option value="ESCALATED">Escalated</option>
                <option value="IN_REVIEW">In Review</option>
                <option value="RESOLVED">Resolved</option>
              </select>
            </div>
            <div className="space-y-3">
              {tickets.length === 0 ? (
                <p className="text-sm text-[#746C64] py-4">No complaints or tickets recorded.</p>
              ) : tickets.map((t) => (
                <div
                  key={t.id}
                  onClick={() => { setSelected(t); setResolutionNotes(t.resolution_notes || '') }}
                  className={`p-4 rounded-xl border cursor-pointer transition ${
                    selected?.id === t.id ? 'border-[#493326] bg-[#FAF7F1]' : 'bg-white hover:bg-[#FAF7F1]'
                  }`}
                >
                  <div className="flex justify-between items-center mb-1">
                    <span className="font-mono text-xs font-bold text-[#79563F]">{t.ticket_number} · {t.category}</span>
                    <div className="flex gap-2">
                      <Badge>{t.priority}</Badge>
                      <Badge>{t.status}</Badge>
                    </div>
                  </div>
                  <p className="font-bold text-sm text-[#292521]">{t.subject}</p>
                  <p className="text-xs text-[#746C64] mt-1">{t.description}</p>
                  <p className="text-xs text-[#5A524B] dark:text-ink-300 mt-2">
                    Member: {t.first_name ? `${t.first_name} ${t.last_name} (${t.member_number})` : 'Staff / Member'} · {formatDateTime(t.created_at)}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          <Card title="SACCO Announcements">
            <form onSubmit={publishAnnouncement} className="space-y-3 mb-5 pb-4 border-b">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required placeholder="Announcement Headline" value={annForm.title}
                  onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 border rounded-xl text-sm"
                />
                <select
                  value={annForm.priority}
                  onChange={(e) => setAnnForm({ ...annForm, priority: e.target.value })}
                  className="px-3 py-2 border rounded-xl text-sm"
                >
                  <option value="NORMAL">Normal Priority</option>
                  <option value="IMPORTANT">Important Notice</option>
                </select>
              </div>
              <textarea
                required rows={2} placeholder="Message to SACCO members and staff..."
                value={annForm.message}
                onChange={(e) => setAnnForm({ ...annForm, message: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl text-sm"
              />
              <Button icon={Megaphone} type="submit" size="sm">Publish Announcement</Button>
            </form>
            <div className="space-y-2">
              {announcements.map((a) => (
                <div key={a.id} className="p-3 rounded-xl bg-[#FAF7F1] border text-xs">
                  <div className="flex justify-between font-bold text-[#292521]">
                    <span>{a.title}</span>
                    <Badge>{a.priority}</Badge>
                  </div>
                  <p className="text-[#746C64] mt-1">{a.message}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card title="Resolve / Escalate Complaint">
          {!selected ? (
            <div className="text-xs text-[#746C64] py-8 text-center flex flex-col items-center gap-2">
              <MessageSquareWarning size={24} className="text-[#79563F]" />
              Select a support ticket from the left list to review or resolve it.
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-mono text-[#79563F]">{selected.ticket_number}</p>
                <h4 className="font-bold text-base text-[#292521]">{selected.subject}</h4>
                <p className="text-xs text-[#746C64] mt-1">{selected.description}</p>
              </div>
              <textarea
                rows={4}
                placeholder="Enter resolution or investigation notes..."
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={() => updateTicket('ESCALATED')}>Escalate</Button>
                <Button size="sm" icon={CheckCircle} onClick={() => updateTicket('RESOLVED')}>Mark Resolved</Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

export default ComplaintsDesk

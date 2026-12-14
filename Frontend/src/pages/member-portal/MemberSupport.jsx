import { useState, useEffect, useCallback } from 'react'
import { toast } from 'react-toastify'
import { HelpCircle, Send } from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { SkeletonLine } from '../../components/loaders/Skeleton'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatDateTime } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const MemberSupport = () => {
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [submitError, setSubmitError] = useState(null)
  const [fieldErrors, setFieldErrors] = useState({ subject: '', description: '' })
  const [form, setForm] = useState({ category: 'SAVINGS', subject: '', description: '', priority: 'MEDIUM' })

  const loadTickets = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await api.get('/api/v1/operations/tickets')
      setTickets(res.data?.data || [])
    } catch (err) {
      const parsed = parseApiError(err)
      setLoadError(parsed)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadTickets()
  }, [loadTickets])

  const submitTicket = async (e) => {
    e.preventDefault()
    if (submitting) return
    const nextFieldErrors = {
      subject: form.subject.trim().length < 3 ? 'Subject must be at least 3 characters' : '',
      description: form.description.trim().length < 10 ? 'Please describe your issue in at least 10 characters' : '',
    }
    setFieldErrors(nextFieldErrors)
    if (nextFieldErrors.subject || nextFieldErrors.description) {
      toast.error('Please review the highlighted ticket fields.')
      return
    }

    setSubmitting(true)
    setSubmitError(null)
    try {
      await api.post('/api/v1/operations/tickets', {
        ...form,
        subject: form.subject.trim(),
        description: form.description.trim(),
      })
      toast.success('Support request submitted to SACCO management')
      setForm({ category: 'SAVINGS', subject: '', description: '', priority: 'MEDIUM' })
      setFieldErrors({ subject: '', description: '' })
      loadTickets()
    } catch (err) {
      const parsed = parseApiError(err)
      setSubmitError(parsed)
      if (parsed.fieldErrors?.length > 0) {
        const mapped = { subject: '', description: '' }
        parsed.fieldErrors.forEach((fe) => {
          if (fe.field === 'subject') mapped.subject = fe.message
          if (fe.field === 'description') mapped.description = fe.message
        })
        setFieldErrors(mapped)
      }
      toast.error(formatErrorMessage(parsed, 'Could not submit support request'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Complaints & Member Support" subtitle="Submit inquiries, dispute transactions, or track resolution status" />
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadTickets} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Submit Support Request / Complaint">
          <form onSubmit={submitTicket} noValidate className="space-y-3 text-sm">
            {submitError && <InlineErrorAlert error={submitError} />}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                aria-label="Ticket category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 text-[#292521] dark:text-ivory rounded-xl"
              >
                <option value="SAVINGS">Savings &amp; Deposits</option>
                <option value="LOANS">Loans &amp; Guarantors</option>
                <option value="MPESA">M-Pesa Integration</option>
                <option value="GENERAL">General Inquiry</option>
              </select>
              <select
                aria-label="Ticket priority"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
                className="px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 text-[#292521] dark:text-ivory rounded-xl"
              >
                <option value="LOW">Low Priority</option>
                <option value="MEDIUM">Medium Priority</option>
                <option value="HIGH">High Priority</option>
              </select>
            </div>
            <div>
              <input
                required
                aria-label="Ticket subject"
                placeholder="Subject (min 3 characters)"
                value={form.subject}
                onChange={(e) => {
                  setForm({ ...form, subject: e.target.value })
                  if (fieldErrors.subject) setFieldErrors((prev) => ({ ...prev, subject: '' }))
                }}
                className={`w-full px-3 py-2 border rounded-xl bg-white dark:bg-ink-900 text-[#292521] dark:text-ivory ${
                  fieldErrors.subject ? 'border-[#B42318] bg-[#FEF3F2] dark:bg-[#5E1A14]/30' : 'border-[#E8E1D8] dark:border-ink-600'
                }`}
              />
              {fieldErrors.subject && <p className="text-xs text-[#B42318] mt-1">{fieldErrors.subject}</p>}
            </div>
            <div>
              <textarea
                required
                aria-label="Ticket description"
                rows={4}
                placeholder="Describe your concern or request in detail (min 10 characters)..."
                value={form.description}
                onChange={(e) => {
                  setForm({ ...form, description: e.target.value })
                  if (fieldErrors.description) setFieldErrors((prev) => ({ ...prev, description: '' }))
                }}
                className={`w-full px-3 py-2 border rounded-xl bg-white dark:bg-ink-900 text-[#292521] dark:text-ivory ${
                  fieldErrors.description ? 'border-[#B42318] bg-[#FEF3F2] dark:bg-[#5E1A14]/30' : 'border-[#E8E1D8] dark:border-ink-600'
                }`}
              />
              {fieldErrors.description && <p className="text-xs text-[#B42318] mt-1">{fieldErrors.description}</p>}
            </div>
            <Button type="submit" icon={Send} loading={submitting}>Submit Ticket</Button>
          </form>
        </Card>

        <Card title="My Support History">
          {loading ? (
            <div className="space-y-3 py-2">
              <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 space-y-2">
                <SkeletonLine className="w-1/3" />
                <SkeletonLine className="w-2/3" />
              </div>
              <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 space-y-2">
                <SkeletonLine className="w-1/4" />
                <SkeletonLine className="w-3/4" />
              </div>
            </div>
          ) : tickets.length === 0 ? (
            <p className="text-xs text-[#5A524B] dark:text-ink-300 py-4 flex items-center gap-2">
              <HelpCircle size={15} /> {loadError ? 'Support tickets unavailable until connection is restored.' : 'You have no open tickets.'}
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {tickets.map((t) => (
                <div key={t.id} className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="font-mono-id text-[#79563F] dark:text-[#D7BE9D]">{t.ticket_number} · {t.category}</span>
                    <Badge>{t.status}</Badge>
                  </div>
                  <p className="font-bold text-sm text-[#292521] dark:text-ivory">{t.subject}</p>
                  <p className="text-[#5A524B] dark:text-ink-300">{t.description}</p>
                  {t.resolution_notes && <p className="text-[#287A52] dark:text-[#A7F3D0] font-semibold mt-1">Resolution: {t.resolution_notes}</p>}
                  <p className="text-xs text-[#5A524B] dark:text-ink-300 tabular-nums">{formatDateTime(t.created_at)}</p>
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

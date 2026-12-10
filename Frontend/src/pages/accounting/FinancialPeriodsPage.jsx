import { useState, useEffect, useCallback } from 'react'
import { toast } from 'react-toastify'
import { CalendarClock, Lock, Plus, Pencil, Trash2 } from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import Modal from '../../components/modals/Modal'
import ConfirmDialog from '../../components/modals/ConfirmDialog'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatDate } from '../../utils/format'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

function toDateInputValue(raw) {
  if (!raw) return ''
  const str = String(raw).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10)
  const parsed = new Date(str)
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10)
}

const FinancialPeriodsPage = () => {
  const [periods, setPeriods] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [form, setForm] = useState({ periodName: '', startDate: '', endDate: '' })

  const [editTarget, setEditTarget] = useState(null)
  const [editForm, setEditForm] = useState({ periodName: '', startDate: '', endDate: '' })
  const [editError, setEditError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const loadPeriods = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await api.get('/api/v1/accounting/periods')
      setPeriods(res.data?.data || [])
    } catch (err) {
      const parsed = parseApiError(err)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load financial periods'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadPeriods()
  }, [loadPeriods])

  const openPeriod = async (e) => {
    e.preventDefault()
    if (submitting) return
    if (form.endDate < form.startDate) {
      toast.error('End date must be on or after start date.')
      return
    }
    setSubmitting(true)
    try {
      await api.post('/api/v1/accounting/periods', form)
      toast.success('Financial period opened')
      setForm({ periodName: '', startDate: '', endDate: '' })
      loadPeriods()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Could not create period'))
    } finally {
      setSubmitting(false)
    }
  }

  const openEditModal = (p) => {
    setEditTarget(p)
    setEditError('')
    setEditForm({
      periodName: p.period_name || '',
      startDate: toDateInputValue(p.start_date),
      endDate: toDateInputValue(p.end_date),
    })
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    if (!editTarget || savingEdit) return

    const trimmedName = editForm.periodName.trim()
    if (trimmedName.length < 2) {
      setEditError('Period name must be at least 2 characters.')
      return
    }
    if (!editForm.startDate || !editForm.endDate) {
      setEditError('Start date and end date are required.')
      return
    }
    if (editForm.endDate < editForm.startDate) {
      setEditError('End date must be on or after start date.')
      return
    }

    setSavingEdit(true)
    setEditError('')
    try {
      await api.put(`/api/v1/accounting/periods/${editTarget.id}`, {
        periodName: trimmedName,
        startDate: editForm.startDate,
        endDate: editForm.endDate,
      })
      toast.success(`Financial period ${trimmedName} updated`)
      setEditTarget(null)
      loadPeriods()
    } catch (err) {
      const msg = formatErrorMessage(err, 'Could not update financial period')
      setEditError(msg)
      toast.error(msg)
    } finally {
      setSavingEdit(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      await api.delete(`/api/v1/accounting/periods/${deleteTarget.id}`)
      toast.success(`Financial period ${deleteTarget.period_name} deleted`)
      setDeleteTarget(null)
      loadPeriods()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Could not delete financial period'))
    } finally {
      setDeleting(false)
    }
  }

  const closePeriod = async (p) => {
    const notes = window.prompt(`Closing ${p.period_name} blocks backdated journal postings. Enter closing notes:`)
    if (!notes) return
    try {
      await api.post(`/api/v1/accounting/periods/${p.id}/close`, { closingNotes: notes })
      toast.success(`Financial period ${p.period_name} closed`)
      loadPeriods()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Period close failed'))
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Financial Period Management" subtitle="Control accounting fiscal windows and lock closed periods against backdated entries" />

      {loadError && <InlineErrorAlert error={loadError} onRetry={loadPeriods} />}

      <Card title="Open Accounting Period">
        <form onSubmit={openPeriod} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
          <input
            required
            placeholder="Period Name (e.g. Q1 2027)"
            value={form.periodName}
            onChange={(e) => setForm({ ...form, periodName: e.target.value })}
            className="px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl bg-white dark:bg-ink-900"
          />
          <input
            required
            type="date"
            value={form.startDate}
            onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            className="px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl bg-white dark:bg-ink-900"
          />
          <input
            required
            type="date"
            value={form.endDate}
            onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            className="px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl bg-white dark:bg-ink-900"
          />
          <Button type="submit" icon={Plus} loading={submitting}>Open Period</Button>
        </form>
      </Card>

      <Card title="Fiscal Periods">
        {loading ? (
          <p className="text-sm text-[#746C64] py-4">Loading financial periods...</p>
        ) : periods.length === 0 ? (
          <p className="text-sm text-[#746C64] py-4">No fiscal periods configured yet.</p>
        ) : (
          <div className="space-y-3">
            {periods.map((p) => {
              const isOpen = String(p.status).toUpperCase() === 'OPEN'
              return (
                <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl border border-[#E8E1D8] dark:border-ink-700 bg-[#FAF7F1] dark:bg-ink-900/50 gap-3">
                  <div>
                    <p className="font-bold text-sm text-[#292521] dark:text-ivory flex items-center gap-2">
                      <CalendarClock size={15} className="text-[#493326] dark:text-[#D7BE9D]" /> {p.period_name}
                    </p>
                    <p className="text-xs text-[#746C64] dark:text-ink-300">
                      {formatDate(p.start_date)} to {formatDate(p.end_date)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={isOpen ? 'success' : 'neutral'}>{p.status}</Badge>
                    {isOpen && (
                      <>
                        <Button size="sm" variant="outline" icon={Pencil} onClick={() => openEditModal(p)}>
                          Edit Period
                        </Button>
                        <Button size="sm" variant="danger" icon={Trash2} onClick={() => setDeleteTarget(p)}>
                          Delete Period
                        </Button>
                        <Button size="sm" variant="outline" icon={Lock} onClick={() => closePeriod(p)}>
                          Close Period
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(editTarget)}
        onClose={() => !savingEdit && setEditTarget(null)}
        title={`Edit Financial Period${editTarget ? ` · ${editTarget.period_name}` : ''}`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4 text-sm">
          {editError && <InlineErrorAlert message={editError} />}
          <div>
            <label className="block text-xs font-semibold text-[#746C64] dark:text-ink-300 mb-1">Period Name</label>
            <input
              required
              value={editForm.periodName}
              onChange={(e) => setEditForm({ ...editForm, periodName: e.target.value })}
              className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl bg-white dark:bg-ink-900"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#746C64] dark:text-ink-300 mb-1">Start Date</label>
              <input
                required
                type="date"
                value={editForm.startDate}
                onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })}
                className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl bg-white dark:bg-ink-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#746C64] dark:text-ink-300 mb-1">End Date</label>
              <input
                required
                type="date"
                value={editForm.endDate}
                onChange={(e) => setEditForm({ ...editForm, endDate: e.target.value })}
                className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl bg-white dark:bg-ink-900"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditTarget(null)} disabled={savingEdit}>
              Cancel
            </Button>
            <Button type="submit" loading={savingEdit}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Financial Period"
        description={
          deleteTarget
            ? `Delete open fiscal period "${deleteTarget.period_name}" (${formatDate(deleteTarget.start_date)} to ${formatDate(deleteTarget.end_date)})? This cannot be undone.`
            : ''
        }
        confirmLabel={deleting ? 'Deleting...' : 'Delete Period'}
        danger
      />
    </div>
  )
}

export default FinancialPeriodsPage

import { useState, useEffect, useMemo, useRef } from 'react'
import { toast } from 'react-toastify'
import { Repeat, Plus, Play, PauseCircle, PlayCircle, XCircle, CalendarClock } from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import StatCard from '../../components/cards/StatCard'
import DataTable from '../../components/tables/DataTable'
import Modal from '../../components/modals/Modal'
import EmptyState from '../../components/common/EmptyState'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatKES, formatDate, formatNumber } from '../../utils/format'
import { createIdempotencyKey, formatErrorMessage, parseApiError } from '../../utils/apiError'

const ORDER_STATUS_VARIANTS = {
  ACTIVE: 'success',
  PAUSED: 'warning',
  CANCELLED: 'danger',
}

const TARGET_LABELS = {
  LOAN_REPAYMENT: 'Loan Repayment',
  SAVINGS_TRANSFER: 'Savings Transfer',
  SHARE_PURCHASE: 'Share Capital Purchase',
}

const StandingOrdersPage = ({ staffMode = false }) => {
  const [orders, setOrders] = useState([])
  const [options, setOptions] = useState({ members: [], savingsAccounts: [], loans: [], shareAccounts: [] })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [statusBusyId, setStatusBusyId] = useState(null)
  const [executingDue, setExecutingDue] = useState(false)
  const createIdempotencyRef = useRef(null)

  const [form, setForm] = useState({
    memberId: '',
    sourceAccountId: '',
    targetType: 'LOAN_REPAYMENT',
    targetId: '',
    amount: '',
    frequency: 'MONTHLY',
    nextRunDate: new Date().toISOString().slice(0, 10),
  })

  const loadData = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [ordersRes, optionsRes] = await Promise.all([
        api.get('/api/v1/operations/standing-orders'),
        api.get('/api/v1/operations/standing-orders/options'),
      ])
      setOrders(Array.isArray(ordersRes.data?.data) ? ordersRes.data.data : [])
      setOptions(optionsRes.data?.data || { members: [], savingsAccounts: [], loans: [], shareAccounts: [] })
    } catch (err) {
      const parsed = parseApiError(err)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load standing orders'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [staffMode])

  const filteredSourceAccounts = useMemo(() => {
    if (!staffMode || !form.memberId) return options.savingsAccounts || []
    return (options.savingsAccounts || []).filter((a) => String(a.member_id) === String(form.memberId))
  }, [options.savingsAccounts, staffMode, form.memberId])

  const targetCandidates = useMemo(() => {
    const memberFilterId = staffMode ? form.memberId : null
    if (form.targetType === 'LOAN_REPAYMENT') {
      return (options.loans || [])
        .filter((l) => !memberFilterId || String(l.member_id) === String(memberFilterId))
        .map((l) => ({
          id: l.id,
          label: `${l.loan_number} (${l.product_name || 'Loan'} — Bal: ${formatKES(l.outstanding_balance)})`,
        }))
    }
    if (form.targetType === 'SHARE_PURCHASE') {
      return (options.shareAccounts || [])
        .filter((sh) => !memberFilterId || String(sh.member_id) === String(memberFilterId))
        .map((sh) => ({
          id: sh.id,
          label: `${sh.account_number} (${sh.first_name || ''} ${sh.last_name || ''} — ${formatKES(sh.total_amount)})`,
        }))
    }
    return (options.savingsAccounts || [])
      .filter((a) => String(a.id) !== String(form.sourceAccountId))
      .map((a) => ({
        id: a.id,
        label: `${a.account_number} (${a.first_name || ''} ${a.last_name || ''} — ${a.product_name || 'Savings'})`,
      }))
  }, [form.targetType, form.memberId, form.sourceAccountId, options, staffMode])

  const stats = useMemo(() => {
    const active = orders.filter((o) => String(o.status).toUpperCase() === 'ACTIVE')
    const monthlyCommitment = active.reduce(
      (sum, o) => sum + parseFloat(o.amount || 0) * (String(o.frequency).toUpperCase() === 'WEEKLY' ? 4 : 1),
      0
    )
    return {
      total: orders.length,
      activeCount: active.length,
      monthlyCommitment,
    }
  }, [orders])

  const handleCreate = async (e) => {
    e.preventDefault()
    if (submitting) return
    setSubmitError(null)
    const parsedAmount = parseFloat(form.amount)
    if (!form.sourceAccountId || !form.targetId) {
      const msg = 'Please select both a source savings account and a target instruction.'
      setSubmitError({ status: '422', code: 'VALIDATION_ERROR', message: msg })
      toast.error(msg)
      return
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      const msg = 'Standing order amount must be greater than KES 0.'
      setSubmitError({ status: '422', code: 'VALIDATION_ERROR', message: msg })
      toast.error(msg)
      return
    }

    setSubmitting(true)
    if (!createIdempotencyRef.current) {
      createIdempotencyRef.current = createIdempotencyKey('STORD')
    }
    try {
      const payload = {
        ...(staffMode && form.memberId ? { memberId: form.memberId } : {}),
        sourceAccountId: form.sourceAccountId,
        targetType: form.targetType,
        targetId: form.targetId,
        amount: parsedAmount,
        frequency: form.frequency,
        nextRunDate: form.nextRunDate,
      }
      const res = await api.post('/api/v1/operations/standing-orders', payload, {
        headers: { 'Idempotency-Key': createIdempotencyRef.current },
      })
      createIdempotencyRef.current = null
      toast.success(res.data?.message || 'Standing order created.')
      setCreateOpen(false)
      setForm((prev) => ({ ...prev, sourceAccountId: '', targetId: '', amount: '' }))
      loadData()
    } catch (err) {
      const parsed = parseApiError(err)
      if (!parsed.isFinancialUnknown) createIdempotencyRef.current = null
      setSubmitError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to schedule standing order'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleStatusChange = async (order, nextStatus) => {
    if (statusBusyId) return
    setStatusBusyId(order.id)
    try {
      const res = await api.patch(`/api/v1/operations/standing-orders/${order.id}/status`, { status: nextStatus })
      toast.success(res.data?.message || `Standing order marked ${nextStatus}`)
      loadData()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Status update failed'))
    } finally {
      setStatusBusyId(null)
    }
  }

  const handleExecuteDue = async () => {
    setExecutingDue(true)
    try {
      const res = await api.post('/api/v1/operations/standing-orders/execute-due', {})
      toast.success(res.data?.message || 'Due standing orders executed.')
      loadData()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Execution failed')
    } finally {
      setExecutingDue(false)
    }
  }

  const columns = [
    ...(staffMode
      ? [{
          key: 'member_number',
          label: 'Member',
          sortable: true,
          render: (r) => (
            <div>
              <span className="font-semibold">{r.member_number}</span>
              <span className="block text-xs text-[#746C64]">{`${r.first_name || ''} ${r.last_name || ''}`.trim()}</span>
            </div>
          ),
        }]
      : []),
    { key: 'source_account_number', label: 'Source Savings Acc', sortable: true },
    { key: 'target_type', label: 'Instruction Type', render: (r) => TARGET_LABELS[r.target_type] || r.target_type },
    { key: 'amount', label: 'Amount', sortable: true, render: (r) => <span className="font-semibold">{formatKES(r.amount)}</span> },
    { key: 'frequency', label: 'Frequency', render: (r) => <Badge variant="info">{r.frequency}</Badge> },
    { key: 'next_run_date', label: 'Next Run', sortable: true, render: (r) => formatDate(r.next_run_date) },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge variant={ORDER_STATUS_VARIANTS[String(r.status).toUpperCase()] || 'neutral'}>{r.status}</Badge>,
    },
    {
      key: 'actions',
      label: 'Controls',
      render: (r) => {
        const st = String(r.status).toUpperCase()
        if (st === 'CANCELLED') return <span className="text-xs text-[#746C64]">Cancelled</span>
        return (
          <div className="flex items-center gap-1.5">
            {st === 'ACTIVE' ? (
              <Button variant="outline" className="px-2 py-1 text-xs" icon={PauseCircle} disabled={statusBusyId === r.id} onClick={() => handleStatusChange(r, 'PAUSED')}>
                Pause
              </Button>
            ) : (
              <Button variant="outline" className="px-2 py-1 text-xs" icon={PlayCircle} disabled={statusBusyId === r.id} onClick={() => handleStatusChange(r, 'ACTIVE')}>
                Resume
              </Button>
            )}
            <Button variant="danger" className="px-2 py-1 text-xs" icon={XCircle} disabled={statusBusyId === r.id} onClick={() => handleStatusChange(r, 'CANCELLED')}>
              Cancel
            </Button>
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Standing Orders & Auto-Recovery"
        subtitle="Schedule automated recurring transfers from savings to loans, share capital, or target savings"
        actions={
          <>
            {staffMode && (
              <Button variant="outline" icon={Play} loading={executingDue} onClick={handleExecuteDue}>
                Run Due Orders Now
              </Button>
            )}
            <Button icon={Plus} onClick={() => setCreateOpen(true)}>
              New Standing Order
            </Button>
          </>
        }
      />

      {loadError && <InlineErrorAlert error={loadError} onRetry={loadData} />}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Scheduled Instructions" value={formatNumber(stats.total)} icon={Repeat} accent="bronze" />
        <StatCard label="Active Standing Orders" value={formatNumber(stats.activeCount)} icon={CalendarClock} accent="success" />
        <StatCard label="Est. Monthly Volume" value={formatKES(stats.monthlyCommitment)} icon={PlayCircle} accent="sand" />
      </div>

      <Card>
        {!loading && orders.length === 0 ? (
          <EmptyState
            icon={Repeat}
            title="No standing orders configured"
            description="Create a recurring instruction to automate monthly loan repayments, savings sweeps, or share capital purchases."
          />
        ) : (
          <DataTable columns={columns} data={orders} loading={loading} title="standing-orders" pageSize={8} />
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false)
          setSubmitError(null)
        }}
        title="Schedule Automated Standing Order"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" form="standing-order-form" loading={submitting}>Save Instruction</Button>
          </>
        }
      >
        {submitError && <div className="mb-3"><InlineErrorAlert error={submitError} /></div>}
        <form id="standing-order-form" onSubmit={handleCreate} className="space-y-4">
          {staffMode && (
            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">Member *</label>
              <select
                required
                value={form.memberId}
                onChange={(e) => setForm({ ...form, memberId: e.target.value, sourceAccountId: '', targetId: '' })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900"
              >
                <option value="">Select active member...</option>
                {(options.members || []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.member_number} — {m.first_name} {m.last_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">Source Savings Account *</label>
            <select
              required
              value={form.sourceAccountId}
              onChange={(e) => setForm({ ...form, sourceAccountId: e.target.value, targetId: '' })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900"
            >
              <option value="">Select source savings account...</option>
              {filteredSourceAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.account_number} — {acc.product_name || 'Savings'} (Bal: {formatKES(acc.balance)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">Instruction Target *</label>
              <select
                value={form.targetType}
                onChange={(e) => setForm({ ...form, targetType: e.target.value, targetId: '' })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900"
              >
                <option value="LOAN_REPAYMENT">Loan Repayment</option>
                <option value="SAVINGS_TRANSFER">Savings Transfer</option>
                <option value="SHARE_PURCHASE">Share Capital Purchase</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">Destination Account / Loan *</label>
              <select
                required
                value={form.targetId}
                onChange={(e) => setForm({ ...form, targetId: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900"
              >
                <option value="">Select destination...</option>
                {targetCandidates.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">Amount (KES) *</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">Frequency</label>
              <select
                value={form.frequency}
                onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="WEEKLY">Weekly</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">Next Run Date</label>
              <input
                type="date"
                required
                value={form.nextRunDate}
                onChange={(e) => setForm({ ...form, nextRunDate: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900"
              />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default StandingOrdersPage

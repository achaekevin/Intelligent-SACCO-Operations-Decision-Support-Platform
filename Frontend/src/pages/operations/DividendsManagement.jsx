import { useState, useEffect, useMemo } from 'react'
import { useSelector } from 'react-redux'
import { toast } from 'react-toastify'
import { Coins, CheckCircle2, Plus, Percent, Users, ShieldCheck, Download } from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import StatCard from '../../components/cards/StatCard'
import DataTable from '../../components/tables/DataTable'
import Modal from '../../components/modals/Modal'
import EmptyState from '../../components/common/EmptyState'
import { ROLES } from '../../constants/roles'
import { formatKES, formatDateTime, formatNumber } from '../../utils/format'
import { createIdempotencyKey, formatErrorMessage } from '../../utils/apiError'

const STATUS_VARIANT = {
  DECLARED: 'warning',
  APPROVED: 'info',
  PAID: 'success',
  FAILED: 'danger',
  PENDING: 'info',
}

const DividendsManagement = () => {
  const user = useSelector((state) => state.auth.user)
  const [declarations, setDeclarations] = useState([])
  const [payouts, setPayouts] = useState([])
  const [loading, setLoading] = useState(true)
  const [declareOpen, setDeclareOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [approvingId, setApprovingId] = useState(null)

  const [form, setForm] = useState({
    financialYear: new Date().getFullYear() - 1,
    dividendRate: '10',
    withholdingTaxRate: '5',
  })

  const canDeclare = [ROLES.ACCOUNTANT, ROLES.SACCO_ADMIN].includes(user?.role)
  const canApprove = [ROLES.MANAGER, ROLES.SACCO_ADMIN].includes(user?.role)

  const loadDividends = async () => {
    setLoading(true)
    try {
      const res = await api.get('/api/v1/operations/dividends')
      const data = res.data?.data || {}
      setDeclarations(Array.isArray(data.declarations) ? data.declarations : [])
      setPayouts(Array.isArray(data.payouts) ? data.payouts : [])
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load dividend declarations')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDividends()
  }, [])

  const stats = useMemo(() => {
    const latest = declarations[0]
    const totalPaid = declarations
      .filter((d) => String(d.status).toUpperCase() === 'PAID')
      .reduce((acc, d) => acc + parseFloat(d.total_net || 0), 0)
    const totalWht = declarations.reduce((acc, d) => acc + parseFloat(d.total_tax || 0), 0)
    return {
      latestYear: latest ? `FY ${latest.financial_year}` : 'None yet',
      latestRate: latest ? `${parseFloat(latest.dividend_rate || 0)}%` : '0%',
      totalPaid,
      totalWht,
      memberCount: latest?.member_count || 0,
    }
  }, [declarations])

  const handleDeclare = async (e) => {
    e.preventDefault()
    if (submitting) return
    setSubmitting(true)
    try {
      const res = await api.post('/api/v1/operations/dividends/declare', {
        financialYear: parseInt(form.financialYear, 10),
        dividendRate: parseFloat(form.dividendRate),
        withholdingTaxRate: parseFloat(form.withholdingTaxRate),
      })
      toast.success(res.data?.message || 'Annual dividends declared.')
      setDeclareOpen(false)
      loadDividends()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to declare dividends'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleApproveOnly = async (decl) => {
    if (approvingId) return
    setApprovingId(decl.id)
    try {
      const res = await api.post(`/api/v1/operations/dividends/${decl.id}/approve`, {})
      toast.success(res.data?.message || `FY ${decl.financial_year} declaration approved`)
      loadDividends()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Approval failed'))
    } finally {
      setApprovingId(null)
    }
  }

  const downloadDividendCsv = async (decl) => {
    try {
      const res = await api.get(`/api/v1/operations/dividends/${decl.id}/report?format=csv`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `dividend-report-FY${decl.financial_year}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to download dividend report'))
    }
  }

  const handleApprovePayout = async (decl) => {
    if (approvingId) return
    setApprovingId(decl.id)
    try {
      const res = await api.post(
        `/api/v1/operations/dividends/${decl.id}/approve-payout`,
        {},
        { headers: { 'Idempotency-Key': createIdempotencyKey(`DIV-${decl.financial_year}`) } }
      )
      toast.success(res.data?.message || `FY ${decl.financial_year} dividends paid out.`)
      loadDividends()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Approval and payout failed'))
    } finally {
      setApprovingId(null)
    }
  }

  const declarationColumns = [
    {
      key: 'financial_year',
      label: 'Financial Year',
      sortable: true,
      render: (r) => <span className="font-semibold text-[#292521] dark:text-ivory">FY {r.financial_year}</span>,
    },
    {
      key: 'dividend_rate',
      label: 'Rate / WHT',
      render: (r) => `${parseFloat(r.dividend_rate || 0)}% (WHT ${parseFloat(r.withholding_tax_rate || 0)}%)`,
    },
    {
      key: 'member_count',
      label: 'Shareholders',
      sortable: true,
      render: (r) => formatNumber(r.member_count || 0),
    },
    {
      key: 'total_gross',
      label: 'Gross Pool',
      sortable: true,
      render: (r) => formatKES(r.total_gross),
    },
    {
      key: 'total_tax',
      label: 'Withholding Tax',
      render: (r) => formatKES(r.total_tax),
    },
    {
      key: 'total_net',
      label: 'Net Payout',
      sortable: true,
      render: (r) => <span className="font-semibold text-[#287A52]">{formatKES(r.total_net)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => (
        <Badge variant={STATUS_VARIANT[String(r.status).toUpperCase()] || 'neutral'}>
          {r.status}
        </Badge>
      ),
    },
    {
      key: 'created_at',
      label: 'Declared On',
      render: (r) => formatDateTime(r.created_at),
    },
    {
      key: 'actions',
      label: 'Maker-Checker Action',
      render: (r) => {
        const st = String(r.status).toUpperCase()
        if (st === 'PAID') {
          return (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#746C64]">Paid {r.paid_at ? formatDateTime(r.paid_at) : ''}</span>
              <button
                type="button"
                onClick={() => downloadDividendCsv(r)}
                className="text-xs font-bold text-[#493326] hover:underline flex items-center gap-1"
              >
                <Download size={12} /> CSV
              </button>
            </div>
          )
        }
        const sameUser = user?.id && r.declared_by && String(user.id) === String(r.declared_by)
        if (!canApprove) {
          return <span className="text-xs text-[#746C64]">Awaiting Manager approval</span>
        }
        if (sameUser) {
          return (
            <span className="inline-flex items-center gap-1 text-xs text-[#A36A21] font-medium">
              <ShieldCheck size={13} /> Needs 2nd approver
            </span>
          )
        }
        return (
          <div className="flex flex-wrap gap-1.5">
            {st === 'DECLARED' && (
              <Button
                variant="outline"
                className="px-2.5 py-1 text-xs"
                loading={approvingId === r.id}
                onClick={() => handleApproveOnly(r)}
              >
                Approve
              </Button>
            )}
            <Button
              variant="primary"
              className="px-2.5 py-1 text-xs"
              icon={CheckCircle2}
              loading={approvingId === r.id}
              onClick={() => handleApprovePayout(r)}
            >
              {st === 'APPROVED' ? 'Disburse Payout' : 'Approve & Pay'}
            </Button>
          </div>
        )
      },
    },
  ]

  const payoutColumns = [
    { key: 'financial_year', label: 'FY', sortable: true, render: (r) => `FY ${r.financial_year}` },
    { key: 'member_number', label: 'Member No.', sortable: true },
    {
      key: 'member_name',
      label: 'Member',
      render: (r) => `${r.first_name || ''} ${r.last_name || ''}`.trim() || '—',
    },
    { key: 'account_number', label: 'Share Account' },
    { key: 'gross_dividend', label: 'Gross', render: (r) => formatKES(r.gross_dividend) },
    { key: 'withholding_tax', label: 'WHT (5%)', render: (r) => formatKES(r.withholding_tax) },
    {
      key: 'net_dividend',
      label: 'Net Credit',
      sortable: true,
      render: (r) => <span className="font-semibold">{formatKES(r.net_dividend)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => (
        <Badge variant={STATUS_VARIANT[String(r.status).toUpperCase()] || 'neutral'}>
          {r.status}
        </Badge>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Annual Dividend Declaration & Payout"
        subtitle="Declare shareholder dividends on share capital, enforce withholding tax & maker-checker disbursement"
        actions={
          canDeclare && (
            <Button icon={Plus} onClick={() => setDeclareOpen(true)}>
              Declare Annual Dividend
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Latest Declaration" value={stats.latestYear} icon={Coins} accent="bronze" />
        <StatCard label="Declared Rate" value={stats.latestRate} icon={Percent} accent="sand" />
        <StatCard label="Cumulative Net Paid" value={formatKES(stats.totalPaid)} icon={CheckCircle2} accent="success" />
        <StatCard label="Withholding Tax Pool" value={formatKES(stats.totalWht)} icon={Users} accent="info" />
      </div>

      <Card>
        <div className="mb-4">
          <h2 className="text-base font-display font-semibold text-[#292521] dark:text-ivory">
            Dividend Declarations
          </h2>
          <p className="text-xs text-[#746C64] dark:text-ink-400">
            Credits net dividends directly to member savings accounts and posts balanced GL entries (DR 3200 Retained Earnings, CR 2001 Member Savings &amp; CR 2300 WHT Payable).
          </p>
        </div>

        {!loading && declarations.length === 0 ? (
          <EmptyState
            icon={Coins}
            title="No dividend declarations yet"
            description="Declare a financial year dividend rate to compute pro-rata allocations for active shareholders."
          />
        ) : (
          <DataTable
            columns={declarationColumns}
            data={declarations}
            loading={loading}
            title="dividend-declarations"
            pageSize={6}
          />
        )}
      </Card>

      <Card>
        <div className="mb-4">
          <h2 className="text-base font-display font-semibold text-[#292521] dark:text-ivory">
            Member Dividend Allocations
          </h2>
          <p className="text-xs text-[#746C64] dark:text-ink-400">
            Per-member dividend breakdown across share capital accounts (up to latest 200 records).
          </p>
        </div>
        <DataTable
          columns={payoutColumns}
          data={payouts}
          loading={loading}
          title="member-dividend-payouts"
          pageSize={10}
        />
      </Card>

      <Modal
        open={declareOpen}
        onClose={() => setDeclareOpen(false)}
        title="Declare Annual SACCO Dividend"
        footer={
          <>
            <Button variant="outline" onClick={() => setDeclareOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="declare-dividend-form" loading={submitting}>
              Declare Dividend Pool
            </Button>
          </>
        }
      >
        <form id="declare-dividend-form" onSubmit={handleDeclare} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">
              Financial Year
            </label>
            <input
              type="number"
              min="2000"
              max="2100"
              required
              value={form.financialYear}
              onChange={(e) => setForm({ ...form, financialYear: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900 text-[#292521] dark:text-ivory"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">
                Dividend Rate (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max="100"
                required
                value={form.dividendRate}
                onChange={(e) => setForm({ ...form, dividendRate: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900 text-[#292521] dark:text-ivory"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">
                Withholding Tax Rate (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="50"
                required
                value={form.withholdingTaxRate}
                onChange={(e) => setForm({ ...form, withholdingTaxRate: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900 text-[#292521] dark:text-ivory"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 text-xs text-[#746C64] dark:text-ink-300">
            Dividends are computed across all active share capital accounts with positive balances. A second authorizer (Manager or SACCO Admin) must approve before funds are credited to member savings accounts.
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default DividendsManagement

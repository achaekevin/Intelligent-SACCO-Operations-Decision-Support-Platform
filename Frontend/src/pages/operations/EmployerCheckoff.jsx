import { useState, useEffect, useMemo } from 'react'
import { useSelector } from 'react-redux'
import { toast } from 'react-toastify'
import { UploadCloud, CheckCircle2, FileSpreadsheet, Plus, Trash2, Eye, ShieldCheck } from 'lucide-react'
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

const BATCH_STATUS_VARIANTS = {
  UPLOADED: 'warning',
  PROCESSED: 'success',
  PARTIAL: 'info',
  FAILED: 'danger',
}

const emptyRow = () => ({
  memberNumber: '',
  savingsAmount: '',
  loanRepaymentAmount: '',
  loanNumber: '',
})

const parseCsvRows = (text) => {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const parsed = []
  for (let i = 0; i < lines.length; i += 1) {
    const parts = lines[i].split(',').map((p) => p.trim().replace(/^"|"$/g, ''))
    if (i === 0 && /member/i.test(parts[0])) continue
    const memberNumber = parts[0] || ''
    const savingsAmount = parseFloat(parts[1] || '0') || 0
    const loanRepaymentAmount = parseFloat(parts[2] || '0') || 0
    const loanNumber = parts[3] || ''
    if (memberNumber && savingsAmount + loanRepaymentAmount > 0) {
      parsed.push({
        memberNumber,
        savingsAmount: String(savingsAmount),
        loanRepaymentAmount: String(loanRepaymentAmount),
        loanNumber,
      })
    }
  }
  return parsed
}

const EmployerCheckoff = () => {
  const user = useSelector((state) => state.auth.user)
  const [batches, setBatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [processingId, setProcessingId] = useState(null)
  const [inspectBatch, setInspectBatch] = useState(null)

  const [employerName, setEmployerName] = useState('')
  const [payrollMonth, setPayrollMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [notes, setNotes] = useState('')
  const [csvText, setCsvText] = useState('')
  const [rows, setRows] = useState([emptyRow()])

  const canUpload = [ROLES.ACCOUNTANT, ROLES.SACCO_ADMIN].includes(user?.role)
  const canProcess = [ROLES.MANAGER, ROLES.SACCO_ADMIN, ROLES.ACCOUNTANT].includes(user?.role)

  const loadBatches = async () => {
    setLoading(true)
    try {
      const res = await api.get('/api/v1/operations/checkoff/batches')
      setBatches(Array.isArray(res.data?.data) ? res.data.data : [])
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load check-off batches')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadBatches()
  }, [])

  const stats = useMemo(() => {
    const totalAmount = batches.reduce((acc, b) => acc + parseFloat(b.total_amount || 0), 0)
    const processedRows = batches.reduce((acc, b) => acc + Number(b.processed_rows || 0), 0)
    return {
      totalBatches: batches.length,
      totalAmount,
      processedRows,
    }
  }, [batches])

  const draftTotals = useMemo(() => {
    let savings = 0
    let loans = 0
    for (const r of rows) {
      savings += Math.max(0, parseFloat(r.savingsAmount || 0) || 0)
      loans += Math.max(0, parseFloat(r.loanRepaymentAmount || 0) || 0)
    }
    return { savings, loans, grand: savings + loans }
  }, [rows])

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const content = String(reader.result || '')
      setCsvText(content)
      const parsed = parseCsvRows(content)
      if (parsed.length > 0) {
        setRows(parsed)
        toast.success(`Imported ${parsed.length} row(s) from ${file.name}`)
      } else {
        toast.warning('No valid positive rows found in CSV file')
      }
    }
    reader.readAsText(file)
  }

  const applyCsvPaste = () => {
    const parsed = parseCsvRows(csvText)
    if (parsed.length === 0) {
      toast.warning('Paste CSV lines: memberNumber,savingsAmount,loanRepaymentAmount,loanNumber')
      return
    }
    setRows(parsed)
    toast.success(`Parsed ${parsed.length} check-off row(s)`)
  }

  const downloadTemplate = () => {
    const template = 'memberNumber,savingsAmount,loanRepaymentAmount,loanNumber\nMEM-0001,5000,7500,\nMEM-0002,3000,0,\n'
    const blob = new Blob([template], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'employer-checkoff-template.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const updateRow = (idx, field, val) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)))
  }

  const handleSubmitBatch = async (e) => {
    e.preventDefault()
    const cleanRows = rows
      .filter((r) => String(r.memberNumber || '').trim() && (parseFloat(r.savingsAmount || 0) + parseFloat(r.loanRepaymentAmount || 0) > 0))
      .map((r) => ({
        memberNumber: String(r.memberNumber).trim(),
        savingsAmount: Math.max(0, parseFloat(r.savingsAmount || 0) || 0),
        loanRepaymentAmount: Math.max(0, parseFloat(r.loanRepaymentAmount || 0) || 0),
        loanNumber: r.loanNumber ? String(r.loanNumber).trim() : '',
      }))

    if (cleanRows.length === 0) {
      toast.error('Enter at least one member deduction row with a positive amount')
      return
    }

    setSubmitting(true)
    try {
      const res = await api.post('/api/v1/operations/checkoff/batches', {
        employerName,
        payrollMonth,
        notes,
        rows: cleanRows,
      })
      toast.success(res.data?.message || 'Check-off batch uploaded.')
      setUploadOpen(false)
      setEmployerName('')
      setNotes('')
      setCsvText('')
      setRows([emptyRow()])
      loadBatches()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upload check-off batch')
    } finally {
      setSubmitting(false)
    }
  }

  const handleProcessBatch = async (batch) => {
    setProcessingId(batch.id)
    try {
      const res = await api.post(`/api/v1/operations/checkoff/batches/${batch.id}/process`, {})
      toast.success(res.data?.message || `Batch ${batch.batch_number} processed.`)
      loadBatches()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to process batch')
    } finally {
      setProcessingId(null)
    }
  }

  const parsedInspectRows = useMemo(() => {
    if (!inspectBatch) return []
    try {
      return typeof inspectBatch.rows_payload === 'string'
        ? JSON.parse(inspectBatch.rows_payload || '[]')
        : (inspectBatch.rows_payload || [])
    } catch {
      return []
    }
  }, [inspectBatch])

  const columns = [
    { key: 'batch_number', label: 'Batch No.', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.batch_number}</span> },
    { key: 'employer_name', label: 'Employer', sortable: true },
    { key: 'payroll_month', label: 'Payroll Month', sortable: true },
    {
      key: 'total_rows',
      label: 'Rows',
      render: (r) => `${r.processed_rows || 0}/${r.total_rows || 0} posted${r.failed_rows > 0 ? ` (${r.failed_rows} failed)` : ''}`,
    },
    { key: 'total_amount', label: 'Total Remittance', sortable: true, render: (r) => <span className="font-semibold">{formatKES(r.total_amount)}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge variant={BATCH_STATUS_VARIANTS[String(r.status).toUpperCase()] || 'neutral'}>{r.status}</Badge>,
    },
    { key: 'created_at', label: 'Uploaded', render: (r) => formatDateTime(r.created_at) },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => {
        const isUploaded = String(r.status).toUpperCase() === 'UPLOADED'
        const sameUploader = user?.id && r.uploaded_by && String(user.id) === String(r.uploaded_by)
        return (
          <div className="flex items-center gap-2">
            <Button variant="outline" className="px-2.5 py-1 text-xs" icon={Eye} onClick={() => setInspectBatch(r)}>
              Rows
            </Button>
            {isUploaded && canProcess && (
              sameUploader ? (
                <span className="inline-flex items-center gap-1 text-xs text-[#A36A21] font-medium">
                  <ShieldCheck size={13} /> Needs 2nd checker
                </span>
              ) : (
                <Button
                  variant="primary"
                  className="px-2.5 py-1 text-xs"
                  icon={CheckCircle2}
                  loading={processingId === r.id}
                  onClick={() => handleProcessBatch(r)}
                >
                  Approve &amp; Post
                </Button>
              )
            )}
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employer Check-Off Payroll Batches"
        subtitle="Import monthly employer payroll deduction schedules to split savings credits, loan repayments & GL entries"
        actions={
          canUpload && (
            <Button icon={UploadCloud} onClick={() => setUploadOpen(true)}>
              Upload Check-Off Batch
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Check-Off Batches" value={formatNumber(stats.totalBatches)} icon={FileSpreadsheet} accent="bronze" />
        <StatCard label="Cumulative Remittance" value={formatKES(stats.totalAmount)} icon={UploadCloud} accent="sand" />
        <StatCard label="Posted Member Deductions" value={formatNumber(stats.processedRows)} icon={CheckCircle2} accent="success" />
      </div>

      <Card>
        {!loading && batches.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="No check-off batches uploaded yet"
            description="Upload a payroll CSV schedule or key in deductions for an employer payroll run."
          />
        ) : (
          <DataTable columns={columns} data={batches} loading={loading} title="employer-checkoff-batches" pageSize={8} />
        )}
      </Card>

      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Employer Check-Off Payroll Schedule"
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setUploadOpen(false)}>Cancel</Button>
            <Button type="submit" form="checkoff-upload-form" loading={submitting}>
              Submit Batch ({formatKES(draftTotals.grand)})
            </Button>
          </>
        }
      >
        <form id="checkoff-upload-form" onSubmit={handleSubmitBatch} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">Employer Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Kenya Teachers Service Commission"
                value={employerName}
                onChange={(e) => setEmployerName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">Payroll Month *</label>
              <input
                type="month"
                required
                value={payrollMonth}
                onChange={(e) => setPayrollMonth(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#292521] dark:text-ivory mb-1">Notes / EFT Ref</label>
              <input
                type="text"
                placeholder="Optional remittance ref"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-[#FAF7F1] dark:bg-ink-900"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#292521] dark:text-ivory">
                CSV Import (`memberNumber,savingsAmount,loanRepaymentAmount,loanNumber`)
              </span>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" className="px-2.5 py-1 text-xs" onClick={downloadTemplate}>
                  Download CSV Template
                </Button>
                <label className="cursor-pointer px-3 py-1 rounded-lg bg-[#79563F] text-white text-xs font-semibold hover:bg-[#614432]">
                  Import CSV File
                  <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileUpload} />
                </label>
              </div>
            </div>
            <div className="flex gap-2">
              <textarea
                rows={2}
                placeholder="MEM-0001,5000,2500,LN-202600001"
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-800"
              />
              <Button type="button" variant="secondary" className="px-3 text-xs self-end" onClick={applyCsvPaste}>
                Parse CSV
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto border border-[#E8E1D8] dark:border-ink-700 rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-[#FAF7F1] dark:bg-ink-900 text-[#746C64] uppercase">
                <tr>
                  <th className="text-left px-3 py-2">Member No.</th>
                  <th className="text-left px-3 py-2">Savings Credit (KES)</th>
                  <th className="text-left px-3 py-2">Loan Repayment (KES)</th>
                  <th className="text-left px-3 py-2">Loan No. (optional)</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700">
                {rows.map((row, idx) => (
                  <tr key={idx}>
                    <td className="p-2">
                      <input
                        type="text"
                        placeholder="MEM-0001"
                        value={row.memberNumber}
                        onChange={(e) => updateRow(idx, 'memberNumber', e.target.value)}
                        className="w-full px-2 py-1 rounded border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={row.savingsAmount}
                        onChange={(e) => updateRow(idx, 'savingsAmount', e.target.value)}
                        className="w-full px-2 py-1 rounded border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={row.loanRepaymentAmount}
                        onChange={(e) => updateRow(idx, 'loanRepaymentAmount', e.target.value)}
                        className="w-full px-2 py-1 rounded border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        placeholder="Auto-pick active loan"
                        value={row.loanNumber}
                        onChange={(e) => updateRow(idx, 'loanNumber', e.target.value)}
                        className="w-full px-2 py-1 rounded border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900"
                      />
                    </td>
                    <td className="p-2 text-center">
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[#B42318] hover:opacity-75 p-1"
                          aria-label="Remove row"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <Button type="button" variant="outline" className="px-3 py-1.5 text-xs" icon={Plus} onClick={() => setRows((p) => [...p, emptyRow()])}>
              Add Deduction Row
            </Button>
            <div className="text-[#746C64] dark:text-ink-300 space-x-3">
              <span>Savings: <strong className="text-[#292521] dark:text-ivory">{formatKES(draftTotals.savings)}</strong></span>
              <span>Loans: <strong className="text-[#292521] dark:text-ivory">{formatKES(draftTotals.loans)}</strong></span>
              <span>Grand Total: <strong className="text-[#493326] dark:text-sand-300">{formatKES(draftTotals.grand)}</strong></span>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(inspectBatch)}
        onClose={() => setInspectBatch(null)}
        title={inspectBatch ? `Batch ${inspectBatch.batch_number} — ${inspectBatch.employer_name}` : 'Batch Rows'}
        size="lg"
      >
        <div className="space-y-3">
          <div className="overflow-x-auto border border-[#E8E1D8] dark:border-ink-700 rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-[#FAF7F1] dark:bg-ink-900 text-[#746C64] uppercase">
                <tr>
                  <th className="text-left px-3 py-2">Member</th>
                  <th className="text-right px-3 py-2">Savings</th>
                  <th className="text-right px-3 py-2">Loan Repay</th>
                  <th className="text-left px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700">
                {parsedInspectRows.map((row, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2">
                      <span className="font-mono-id font-semibold">{row.memberNumber}</span>
                      <span className="block text-xs text-[#5A524B] dark:text-ink-300">{row.memberName || '—'}</span>
                    </td>
                    <td className="px-3 py-2 text-right">{formatKES(row.savingsAmount)}</td>
                    <td className="px-3 py-2 text-right">{formatKES(row.loanRepaymentAmount)}</td>
                    <td className="px-3 py-2">
                      <Badge variant={row.status === 'POSTED' ? 'success' : row.status === 'FAILED' ? 'danger' : 'info'}>
                        {row.status}
                      </Badge>
                      {row.error && <p className="text-xs text-[#B42318] mt-0.5">{row.error}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default EmployerCheckoff

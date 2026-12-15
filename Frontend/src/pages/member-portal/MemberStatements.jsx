import { useState, useEffect, useCallback } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { FileDown, Printer, RefreshCw } from 'lucide-react'
import { toast } from 'react-toastify'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatKES, formatDate } from '../../utils/format'
import { decodeBlobApiError, formatErrorMessage, parseApiError } from '../../utils/apiError'

const STATEMENT_CATEGORIES = [
  { key: 'all', label: 'Consolidated Statement' },
  { key: 'savings', label: 'Savings Statement' },
  { key: 'loans', label: 'Loan Disbursements' },
  { key: 'repayments', label: 'Loan Repayments' },
  { key: 'shares', label: 'Share Capital' },
  { key: 'dividends', label: 'Dividends' },
]

const MemberStatements = () => {
  const { id: staffTargetMemberId } = useParams()
  const [searchParams] = useSearchParams()
  const initialCategory = searchParams.get('category') || 'all'
  const validCategories = STATEMENT_CATEGORIES.map((c) => c.key)
  const [category, setCategory] = useState(validCategories.includes(initialCategory) ? initialCategory : 'all')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [statement, setStatement] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState(null)

  const endpointBase = staffTargetMemberId
    ? `/api/v1/reports/statement/${staffTargetMemberId}`
    : '/api/v1/reports/statement'

  const buildQueryParams = useCallback((extra = {}) => {
    const params = new window.URLSearchParams()
    if (category && category !== 'all') params.set('category', category)
    if (startDate) params.set('startDate', startDate)
    if (endDate) params.set('endDate', endDate)
    Object.entries(extra).forEach(([k, v]) => {
      if (v !== undefined && v !== null) params.set(k, String(v))
    })
    return params.toString()
  }, [category, startDate, endDate])

  const loadStatement = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const qs = buildQueryParams()
      const res = await api.get(`${endpointBase}${qs ? `?${qs}` : ''}`)
      setStatement(res.data?.data || null)
    } catch (err) {
      setLoadError(parseApiError(err))
      setStatement(null)
    } finally {
      setLoading(false)
    }
  }, [endpointBase, buildQueryParams])

  useEffect(() => {
    loadStatement()
  }, [loadStatement])

  const handleDownloadStatement = async () => {
    if (downloading) return
    setDownloading(true)
    setDownloadError(null)
    try {
      const qs = buildQueryParams({ format: 'pdf' })
      const res = await api.get(`${endpointBase}?${qs}`, {
        responseType: 'blob',
        timeout: 30000,
      })
      const contentType = res.headers?.['content-type'] || ''
      if (contentType.includes('application/json') && res.data instanceof window.Blob) {
        const text = await res.data.text()
        const json = JSON.parse(text)
        throw { response: { status: 500, data: json } }
      }
      const blob = new window.Blob([res.data], { type: 'application/pdf' })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `member-statement-${statement?.member?.memberNumber || 'account'}-${new Date().toISOString().slice(0, 10)}.pdf`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
      toast.success('Statement PDF downloaded')
    } catch (err) {
      const parsed = await decodeBlobApiError(err)
      setDownloadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Unable to generate member statement'))
    } finally {
      setDownloading(false)
    }
  }

  const summary = statement?.summary || {}
  const ledger = statement?.ledger || []

  return (
    <div className="space-y-6">
      <PageHeader
        title={statement?.member ? `Member Statement — ${statement.member.firstName} ${statement.member.lastName}` : 'Account Statements'}
        subtitle="Filter by account category and date range, inspect running balances, print, or download official PDF"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" icon={Printer} onClick={() => window.print()}>Print</Button>
            <Button icon={FileDown} loading={downloading} onClick={handleDownloadStatement}>
              Download PDF
            </Button>
          </div>
        }
      />

      {loadError && <InlineErrorAlert error={loadError} onRetry={loadStatement} />}
      {downloadError && (
        <InlineErrorAlert
          error={downloadError}
          onRetry={downloadError.isRetrySafe ? handleDownloadStatement : undefined}
        />
      )}

      <Card>
        <div className="flex flex-wrap gap-2 mb-4">
          {STATEMENT_CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCategory(c.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                category === c.key ? 'bg-[#493326] text-white' : 'bg-[#FAF7F1] border border-[#E8E1D8] text-[#292521]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-3 items-end text-xs">
          <div>
            <label htmlFor="stmt-start" className="block font-semibold text-[#746C64] mb-1">Start Date</label>
            <input
              id="stmt-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
            />
          </div>
          <div>
            <label htmlFor="stmt-end" className="block font-semibold text-[#746C64] mb-1">End Date</label>
            <input
              id="stmt-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
            />
          </div>
          <Button size="sm" variant="outline" icon={RefreshCw} loading={loading} onClick={loadStatement}>
            Refresh Statement
          </Button>
          {(startDate || endDate) && (
            <Button size="sm" variant="outline" onClick={() => { setStartDate(''); setEndDate('') }}>
              Clear Dates
            </Button>
          )}
        </div>
      </Card>

      {statement && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
            <Card title="Opening Savings">
              <p className="text-base font-bold text-[#292521] dark:text-ivory">{formatKES(summary.openingSavingsBalance || 0)}</p>
            </Card>
            <Card title="Closing Savings">
              <p className="text-base font-bold text-[#287A52]">{formatKES(summary.closingSavingsBalance || 0)}</p>
            </Card>
            <Card title="Period Credits">
              <p className="text-base font-bold text-[#287A52]">{formatKES(summary.totalCredits || 0)}</p>
            </Card>
            <Card title="Period Debits">
              <p className="text-base font-bold text-[#B42318]">{formatKES(summary.totalDebits || 0)}</p>
            </Card>
            <Card title="Share Capital">
              <p className="text-base font-bold text-[#493326] dark:text-[#D7BE9D]">{formatKES(summary.totalShareCapital || 0)}</p>
            </Card>
            <Card title="Loans Outstanding">
              <p className="text-base font-bold text-[#292521] dark:text-ivory">{formatKES(summary.totalLoansOutstanding || 0)}</p>
            </Card>
          </div>

          <Card title="Itemized Statement Ledger">
            {loading ? (
              <p className="text-xs text-[#746C64] py-4">Building statement...</p>
            ) : ledger.length === 0 ? (
              <p className="text-xs text-[#746C64] py-4">No statement entries found for the selected category and date range.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b bg-[#FAF7F1] uppercase text-[#746C64]">
                      <th className="p-3">Date</th>
                      <th className="p-3">Reference</th>
                      <th className="p-3">Category</th>
                      <th className="p-3">Description</th>
                      <th className="p-3 text-right">Debit</th>
                      <th className="p-3 text-right">Credit</th>
                      <th className="p-3 text-right">Savings Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y tabular-nums">
                    {ledger.map((row, idx) => (
                      <tr key={`${row.id}-${idx}`} className="hover:bg-[#FAF7F1]">
                        <td className="p-3 whitespace-nowrap">{formatDate(row.createdAt)}</td>
                        <td className="p-3 font-mono-id font-bold">{row.reference || '—'}</td>
                        <td className="p-3"><Badge>{row.category || row.type}</Badge></td>
                        <td className="p-3 text-[#4B433C]">{row.description}</td>
                        <td className="p-3 text-right text-[#B42318]">{row.debit > 0 ? formatKES(row.debit) : '—'}</td>
                        <td className="p-3 text-right text-[#287A52] font-semibold">{row.credit > 0 ? formatKES(row.credit) : '—'}</td>
                        <td className="p-3 text-right font-bold">
                          {row.runningSavingsBalance !== null && row.runningSavingsBalance !== undefined
                            ? formatKES(row.runningSavingsBalance)
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  )
}

export default MemberStatements

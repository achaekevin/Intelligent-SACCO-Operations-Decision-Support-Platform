import { useState } from 'react'
import { FileDown } from 'lucide-react'
import { toast } from 'react-toastify'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Button from '../../components/common/Button'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { decodeBlobApiError, formatErrorMessage } from '../../utils/apiError'

const MemberStatements = () => {
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState(null)

  const handleDownloadStatement = async () => {
    if (downloading) return
    setDownloading(true)
    setDownloadError(null)
    try {
      const res = await api.get('/api/v1/reports/statement?format=pdf', {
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
      link.download = `member-statement-${new Date().toISOString().slice(0, 10)}.pdf`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
      toast.success('Statement downloaded')
    } catch (err) {
      const parsed = await decodeBlobApiError(err)
      setDownloadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Unable to generate member statement'))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Statements" subtitle="Generate and download your live account statement" />
      {downloadError && (
        <InlineErrorAlert
          error={downloadError}
          onRetry={downloadError.isRetrySafe ? handleDownloadStatement : undefined}
        />
      )}
      <div className="bg-white dark:bg-ink-800 rounded-2xl shadow-card border border-ink-50 dark:border-ink-700 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-ink-800 dark:text-ink-50">Account Statement (PDF)</p>
          <p className="text-xs text-ink-400 mt-0.5">
            Generated directly from your verified savings and loan ledger entries.
          </p>
        </div>
        <Button variant="outline" icon={FileDown} loading={downloading} onClick={handleDownloadStatement}>
          Download Statement
        </Button>
      </div>
    </div>
  )
}

export default MemberStatements

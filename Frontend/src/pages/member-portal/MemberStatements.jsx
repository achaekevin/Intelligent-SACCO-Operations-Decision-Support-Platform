import { useState } from 'react'
import axios from 'axios'
import { FileDown } from 'lucide-react'
import { toast } from 'react-hot-toast'
import PageHeader from '../../components/common/PageHeader'
import Button from '../../components/common/Button'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const MemberStatements = () => {
  const [downloading, setDownloading] = useState(false)

  const handleDownloadStatement = async () => {
    setDownloading(true)
    try {
      const token = localStorage.getItem('accessToken')
      const res = await axios.get(`${API_URL}/reports/statement?format=pdf`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob',
      })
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
    } catch {
      toast.error('No statement records available to export yet')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div>
      <PageHeader title="Statements" subtitle="Generate and download your live account statement" />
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

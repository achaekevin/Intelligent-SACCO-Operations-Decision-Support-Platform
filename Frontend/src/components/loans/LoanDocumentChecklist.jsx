import { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Upload, Download, CheckCircle2, AlertTriangle, RotateCcw, FileText, Plus } from 'lucide-react'
import Card from '../common/Card'
import Badge from '../common/Badge'
import Button from '../common/Button'
import { formatDate } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const STATUS_LABELS = {
  COMPLETE: 'Complete',
  UPLOADED: 'Uploaded (Pending Check)',
  MISSING: 'Missing',
  RETURNED_FOR_CORRECTION: 'Returned for Correction',
}

const LoanDocumentChecklist = ({ loanId, canReview = false, canUpload = true, onUpdated = null }) => {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [uploadingId, setUploadingId] = useState(null)
  const [customLabel, setCustomLabel] = useState('')
  const [customFile, setCustomFile] = useState(null)

  const loadChecklist = useCallback(async () => {
    if (!loanId) return
    setLoading(true)
    try {
      const res = await axios.get(`${API_URL}/loans/${loanId}/documents`, authHeader())
      setData(res.data?.data || null)
    } catch {
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [loanId])

  useEffect(() => {
    loadChecklist()
  }, [loadChecklist])

  const uploadForItem = async (file, { documentId = '', documentType = '', documentLabel = '' }) => {
    if (!file) return
    setUploadingId(documentId || 'custom')
    try {
      const formData = new window.FormData()
      formData.append('file', file)
      if (documentId) formData.append('documentId', documentId)
      if (documentType) formData.append('documentType', documentType)
      if (documentLabel) formData.append('documentLabel', documentLabel)

      await axios.post(`${API_URL}/loans/${loanId}/documents`, formData, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'multipart/form-data',
        },
      })
      toast.success('Document uploaded to checklist')
      setCustomLabel('')
      setCustomFile(null)
      await loadChecklist()
      if (onUpdated) onUpdated()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Document upload failed (PDF/JPG/PNG max 5MB)')
    } finally {
      setUploadingId(null)
    }
  }

  const handleReview = async (docId, status) => {
    let returnReason = ''
    if (status === 'RETURNED_FOR_CORRECTION') {
      const promptRes = window.prompt('Enter reason/instruction for applicant correction (min 5 chars):')
      if (!promptRes || promptRes.trim().length < 5) return
      returnReason = promptRes.trim()
    }
    try {
      await axios.patch(
        `${API_URL}/loans/${loanId}/documents/${docId}`,
        { status, ...(returnReason ? { returnReason } : {}) },
        authHeader()
      )
      toast.success(`Checklist item marked ${STATUS_LABELS[status] || status}`)
      await loadChecklist()
      if (onUpdated) onUpdated()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update document status')
    }
  }

  const handleDownload = async (doc) => {
    try {
      const res = await axios.get(`${API_URL}/loans/${loanId}/documents/${doc.id}/download`, {
        ...authHeader(),
        responseType: 'blob',
      })
      const url = window.URL.createObjectURL(res.data)
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', doc.fileName || 'loan-document')
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch {
      toast.error('Failed to download attachment')
    }
  }

  if (loading) return <p className="text-xs text-[#746C64] py-4">Loading document checklist...</p>
  if (!data) return <p className="text-xs text-[#746C64] py-4">Checklist unavailable.</p>

  const { summary = {}, documents = [] } = data

  return (
    <Card title={`Identity & Verification Documents (${data.productName || 'Loan'})`}>
      <p className="text-xs text-[#746C64] mb-3">
        Upload your National ID card copy or your KRA PIN certificate/form (PDF, JPG, or PNG) so the Administrator can verify and process your loan.
      </p>
      <div className="flex flex-wrap gap-2 mb-4 text-xs">
        <span className="px-2.5 py-1 rounded-full bg-[#EAF5EF] text-[#287A52] font-bold">
          Complete: {summary.complete || 0}
        </span>
        <span className="px-2.5 py-1 rounded-full bg-[#EEF2F6] text-[#355070] font-bold">
          Uploaded: {summary.uploaded || 0}
        </span>
        <span className="px-2.5 py-1 rounded-full bg-[#FEF6EB] text-[#9A5B13] font-bold">
          Missing: {summary.missing || 0}
        </span>
        {(summary.returned || 0) > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-[#FDECEC] text-[#B42318] font-bold">
            Returned: {summary.returned}
          </span>
        )}
      </div>

      <div className="space-y-3">
        {documents.map((doc) => (
          <div key={doc.id} className="p-3 rounded-xl border border-[#E8E1D8] bg-[#FAF7F1] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <FileText size={14} className="text-[#493326]" />
                <span className="font-bold text-[#292521]">{doc.documentLabel}</span>
                <span className="text-[11px] text-[#746C64]">{doc.isRequired ? '(Required)' : '(Optional)'}</span>
                <Badge>{STATUS_LABELS[doc.status] || doc.status}</Badge>
              </div>
              {doc.fileName && (
                <p className="text-[#746C64]">
                  Attached: <span className="font-mono text-[#292521]">{doc.fileName}</span>
                  {doc.uploadedAt ? ` · Uploaded ${formatDate(doc.uploadedAt)}` : ''}
                </p>
              )}
              {doc.status === 'RETURNED_FOR_CORRECTION' && doc.returnReason && (
                <p className="text-[#B42318] font-semibold flex items-center gap-1 mt-1">
                  <AlertTriangle size={13} /> Action Required: {doc.returnReason}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {doc.hasFile && (
                <Button size="sm" variant="outline" icon={Download} onClick={() => handleDownload(doc)}>
                  View
                </Button>
              )}

              {canUpload && (
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E8E1D8] hover:bg-[#F1ECE4] font-semibold text-[#493326]">
                  <Upload size={13} />
                  {uploadingId === doc.id ? 'Uploading...' : doc.hasFile ? 'Replace' : 'Upload'}
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    className="hidden"
                    disabled={uploadingId === doc.id}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) uploadForItem(f, { documentId: doc.id, documentType: doc.documentType })
                      e.target.value = ''
                    }}
                  />
                </label>
              )}

              {canReview && (
                <>
                  <Button size="sm" icon={CheckCircle2} onClick={() => handleReview(doc.id, 'COMPLETE')}>
                    Complete
                  </Button>
                  <Button size="sm" variant="outline" icon={RotateCcw} onClick={() => handleReview(doc.id, 'RETURNED_FOR_CORRECTION')}>
                    Return
                  </Button>
                  {doc.status !== 'MISSING' && (
                    <Button size="sm" variant="outline" onClick={() => handleReview(doc.id, 'MISSING')}>
                      Mark Missing
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {canUpload && (
        <div className="mt-4 pt-4 border-t border-[#E8E1D8] flex flex-col sm:flex-row gap-2 items-stretch sm:items-center text-xs">
          <input
            type="text"
            placeholder="Add extra document label (e.g. Utility Bill, Letter of Undertaking)"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            className="flex-1 px-3 py-2 border border-[#E8E1D8] rounded-xl bg-white"
          />
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={(e) => setCustomFile(e.target.files?.[0] || null)}
            className="text-xs"
          />
          <Button
            size="sm"
            icon={Plus}
            disabled={!customFile || uploadingId === 'custom'}
            onClick={() => uploadForItem(customFile, {
              documentType: 'SUPPORTING_DOC',
              documentLabel: customLabel.trim() || customFile?.name || 'Supporting Document',
            })}
          >
            {uploadingId === 'custom' ? 'Uploading...' : 'Attach Extra'}
          </Button>
        </div>
      )}
    </Card>
  )
}

export default LoanDocumentChecklist

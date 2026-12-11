import { useState, useEffect, useCallback } from 'react'
import { toast } from 'react-toastify'
import { Upload, Download, CheckCircle2, AlertTriangle, RotateCcw, FileText, Plus } from 'lucide-react'
import api from '../../services/api'
import Card from '../common/Card'
import Badge from '../common/Badge'
import Button from '../common/Button'
import InlineErrorAlert from '../errors/InlineErrorAlert'
import { formatDate } from '../../utils/format'
import { decodeBlobApiError, formatErrorMessage, parseApiError } from '../../utils/apiError'

const MAX_DOC_BYTES = 5 * 1024 * 1024
const ALLOWED_EXT_RE = /\.(pdf|jpg|jpeg|png)$/i
const ALLOWED_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'])

const STATUS_LABELS = {
  COMPLETE: 'Complete',
  UPLOADED: 'Uploaded (Pending Check)',
  MISSING: 'Missing',
  RETURNED_FOR_CORRECTION: 'Returned for Correction',
}

const IDENTITY_DOC_TYPES = ['IDENTITY_DOC', 'NATIONAL_ID', 'KRA_PIN', 'ID_CARD']

const IDENTITY_CHOICE_LABELS = {
  NATIONAL_ID: 'National ID Card Copy',
  KRA_PIN: 'KRA PIN Certificate / Form',
}

const LoanDocumentChecklist = ({ loanId, canReview = false, canUpload = true, onUpdated = null }) => {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [uploadError, setUploadError] = useState(null)
  const [uploadingId, setUploadingId] = useState(null)
  const [identityChoice, setIdentityChoice] = useState('NATIONAL_ID')
  const [customLabel, setCustomLabel] = useState('')
  const [customFile, setCustomFile] = useState(null)

  const loadChecklist = useCallback(async () => {
    if (!loanId) return
    setLoading(true)
    setLoadError(null)
    try {
      const res = await api.get(`/api/v1/loans/${loanId}/documents`)
      setData(res.data?.data || null)
    } catch (err) {
      setLoadError(parseApiError(err))
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [loanId])

  useEffect(() => {
    loadChecklist()
  }, [loadChecklist])

  const uploadForItem = async (file, { documentId = '', documentType = '', documentLabel = '' }) => {
    if (!file || uploadingId) return
    setUploadError(null)

    if (file.size <= 0) {
      const msg = 'The selected file appears empty or corrupt. Please choose a valid PDF, JPG, or PNG file.'
      setUploadError({ status: '422', code: 'INVALID_FILE', message: msg })
      toast.error(msg)
      return
    }
    if (file.size > MAX_DOC_BYTES) {
      const msg = 'Selected file exceeds the 5MB upload limit. Please compress or scan a smaller copy.'
      setUploadError({ status: '422', code: 'FILE_TOO_LARGE', message: msg })
      toast.error(msg)
      return
    }
    if (!ALLOWED_EXT_RE.test(file.name || '') || (file.type && !ALLOWED_MIMES.has(file.type.toLowerCase()))) {
      const msg = 'Unsupported file format. Only PDF, JPG, and PNG documents are accepted.'
      setUploadError({ status: '422', code: 'UNSUPPORTED_FILE_TYPE', message: msg })
      toast.error(msg)
      return
    }

    setUploadingId(documentId || 'custom')
    try {
      const formData = new window.FormData()
      formData.append('file', file)
      if (documentId) formData.append('documentId', documentId)
      if (documentType) formData.append('documentType', documentType)
      if (documentLabel) formData.append('documentLabel', documentLabel)

      await api.post(`/api/v1/loans/${loanId}/documents`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      toast.success('Document uploaded successfully')
      setCustomLabel('')
      setCustomFile(null)
      await loadChecklist()
      if (onUpdated) onUpdated()
    } catch (err) {
      const parsed = parseApiError(err)
      setUploadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Document upload failed (PDF/JPG/PNG max 5MB)'))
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
      await api.patch(`/api/v1/loans/${loanId}/documents/${docId}`, {
        status,
        ...(returnReason ? { returnReason } : {}),
      })
      toast.success(`Checklist item marked ${STATUS_LABELS[status] || status}`)
      await loadChecklist()
      if (onUpdated) onUpdated()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Could not update document status'))
    }
  }

  const handleDownload = async (doc) => {
    try {
      const res = await api.get(`/api/v1/loans/${loanId}/documents/${doc.id}/download`, {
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
    } catch (err) {
      const parsed = await decodeBlobApiError(err)
      toast.error(formatErrorMessage(parsed, 'Failed to download attachment'))
    }
  }

  if (loading) return <p className="text-xs text-[#746C64] py-4">Loading document checklist...</p>
  if (loadError) return <InlineErrorAlert error={loadError} onRetry={loadChecklist} />
  if (!data) return <p className="text-xs text-[#746C64] py-4">Checklist unavailable.</p>

  const { summary = {}, documents = [] } = data
  const identityUploaded = documents.some(
    (d) => IDENTITY_DOC_TYPES.includes(String(d.documentType || '').toUpperCase()) && d.hasFile
  )

  const displayedDocs = documents.filter((doc) => {
    const isIdentity = IDENTITY_DOC_TYPES.includes(String(doc.documentType || '').toUpperCase())
    if (!canReview && identityUploaded && isIdentity && !doc.hasFile && doc.status === 'MISSING') {
      return false
    }
    if (!canReview && !doc.isRequired && !doc.hasFile && doc.status === 'MISSING') {
      return false
    }
    return true
  })

  return (
    <Card title={`Identity Verification &amp; Attachments (${data.productName || 'Loan'})`}>
      <p className="text-xs text-[#746C64] dark:text-ink-300 mb-3">
        Choose one document to verify your identity (<strong>National ID Card</strong> or <strong>KRA PIN Form</strong>). You may also attach additional supporting documents below if you wish.
      </p>
      {uploadError && <div className="mb-3"><InlineErrorAlert error={uploadError} /></div>}

      <div className="flex flex-wrap gap-2 mb-4 text-xs">
        <span className="px-2.5 py-1 rounded-full bg-[#EAF5EF] text-[#287A52] font-bold">
          Verified: {summary.complete || 0}
        </span>
        <span className="px-2.5 py-1 rounded-full bg-[#EEF2F6] text-[#355070] font-bold">
          Uploaded: {summary.uploaded || 0}
        </span>
        <span className="px-2.5 py-1 rounded-full bg-[#FEF6EB] text-[#9A5B13] font-bold">
          Remaining Required: {summary.missing || 0}
        </span>
        {(summary.returned || 0) > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-[#FDECEC] text-[#B42318] font-bold">
            Returned: {summary.returned}
          </span>
        )}
      </div>

      <div className="space-y-3">
        {displayedDocs.map((doc) => {
          const isUnifiedIdentity = String(doc.documentType || '').toUpperCase() === 'IDENTITY_DOC'
          const uploadLabel = isUnifiedIdentity ? IDENTITY_CHOICE_LABELS[identityChoice] : doc.documentLabel

          return (
            <div
              key={doc.id}
              className="p-3.5 rounded-xl border border-[#E8E1D8] dark:border-ink-700 bg-[#FAF7F1] dark:bg-ink-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText size={14} className="text-[#493326] dark:text-[#D7BE9D]" />
                  <span className="font-bold text-[#292521] dark:text-ivory">{doc.documentLabel}</span>
                  <span className="text-[11px] text-[#746C64]">
                    {doc.isRequired ? '(Upload ID or KRA)' : '(Optional Attachment)'}
                  </span>
                  <Badge>{STATUS_LABELS[doc.status] || doc.status}</Badge>
                </div>

                {isUnifiedIdentity && canUpload && !canReview && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] font-semibold text-[#746C64]">Select which one to upload:</span>
                    {[
                      { key: 'NATIONAL_ID', label: 'National ID Card' },
                      { key: 'KRA_PIN', label: 'KRA PIN Form' },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setIdentityChoice(opt.key)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                          identityChoice === opt.key
                            ? 'bg-[#493326] text-white border-[#493326]'
                            : 'bg-white dark:bg-ink-800 text-[#493326] dark:text-ink-200 border-[#E8E1D8] dark:border-ink-600'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {doc.fileName && (
                  <p className="text-[#746C64] dark:text-ink-300">
                    Attached: <span className="font-mono text-[#292521] dark:text-ivory">{doc.fileName}</span>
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
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-600 hover:bg-[#F1ECE4] font-semibold text-[#493326] dark:text-ivory">
                    <Upload size={13} />
                    {uploadingId === doc.id
                      ? 'Uploading...'
                      : doc.hasFile
                        ? 'Replace'
                        : isUnifiedIdentity
                          ? `Upload ${identityChoice === 'KRA_PIN' ? 'KRA Form' : 'ID Card'}`
                          : 'Upload'}
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      className="hidden"
                      disabled={uploadingId === doc.id}
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) {
                          uploadForItem(f, {
                            documentId: doc.id,
                            documentType: doc.documentType,
                            documentLabel: isUnifiedIdentity ? uploadLabel : '',
                          })
                        }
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
          )
        })}
      </div>

      {canUpload && (
        <div className="mt-4 pt-4 border-t border-[#E8E1D8] dark:border-ink-700 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#493326] dark:text-[#D7BE9D]">
              Attach Additional Documents (Optional)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {['KRA PIN Form', 'National ID Card', 'Business Permit', 'M-Pesa Statement'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCustomLabel(preset)}
                  className="px-2 py-0.5 rounded-md bg-[#FAF7F1] dark:bg-ink-900 border border-[#E8E1D8] dark:border-ink-700 text-[11px] font-medium text-[#493326] dark:text-ink-200 hover:border-[#79563F]"
                >
                  + {preset}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
            <input
              type="text"
              placeholder="Document title (e.g. KRA PIN Form, M-Pesa Statement, Business Permit)"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              className="flex-1 px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl bg-white dark:bg-ink-900"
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
              {uploadingId === 'custom' ? 'Uploading...' : 'Attach Document'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}

export default LoanDocumentChecklist

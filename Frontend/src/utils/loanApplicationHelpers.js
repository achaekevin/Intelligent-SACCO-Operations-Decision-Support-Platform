import api from '../services/api'
import { formatErrorMessage } from './apiError'

export const DECLARATION_VERSION = 'SACCO-LOAN-DECL-v1'

export const DECLARATION_STATEMENTS = [
  'I confirm that the information provided in this application is accurate and complete.',
  'I authorize the SACCO to verify the information and supporting documents submitted.',
  'I understand that submitting this application does not guarantee loan approval.',
  'I agree to comply with the applicable SACCO loan terms and conditions if my application is approved.',
]

export const DOC_UPLOAD_CATEGORIES = [
  { type: 'IDENTITY_DOC', label: 'National ID Copy' },
  { type: 'KRA_PIN', label: 'KRA PIN Certificate / Form' },
  { type: 'PAYSLIP', label: 'Latest Payslip (Salaried Members — Optional)' },
  { type: 'BANK_STATEMENT', label: 'Recent Bank Statement' },
  { type: 'MPESA_STATEMENT', label: 'M-Pesa Statement' },
  { type: 'BUSINESS_EVIDENCE', label: 'Business Income Evidence (Self-Employed)' },
  { type: 'SUPPORTING_DOC', label: 'Other Supporting Document' },
]

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
export const ALLOWED_UPLOAD_EXT_RE = /\.(pdf|jpg|jpeg|png)$/i
export const ALLOWED_UPLOAD_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'])

export const EMPTY_GUARANTOR_SLOT = () => ({
  memberNumber: '',
  amountGuaranteed: '',
  verifying: false,
  verified: null,
  error: '',
})

export const formatFileSize = (bytes = 0) => {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export const getQuickLoanAmounts = (selectedProduct) => {
  const presets = [1000, 3000, 5000, 15000, 50000, 100000]
  if (!selectedProduct) return presets
  const min = Number(selectedProduct.minAmount || 0)
  const max = Number(selectedProduct.maxAmount || Number.MAX_SAFE_INTEGER)
  return presets.filter((val) => val >= min && val <= max)
}

export const validateAndBuildDocQueueItems = ({ fileList, docCategory, docCustomLabel, existingQueue = [] }) => {
  const files = Array.from(fileList || [])
  const selectedMeta = DOC_UPLOAD_CATEGORIES.find((c) => c.type === docCategory) || DOC_UPLOAD_CATEGORIES[0]
  const items = []
  let errorMessage = ''

  for (const file of files) {
    if (file.size <= 0) {
      errorMessage = `"${file.name}" appears empty or corrupt. Select a valid PDF, JPG, or PNG file.`
      continue
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      errorMessage = `"${file.name}" exceeds the 5 MB limit (${formatFileSize(file.size)}).`
      continue
    }
    if (!ALLOWED_UPLOAD_EXT_RE.test(file.name || '') || (file.type && !ALLOWED_UPLOAD_MIMES.has(file.type.toLowerCase()))) {
      errorMessage = `"${file.name}" has an unsupported format. Only PDF, JPG, and PNG documents are allowed.`
      continue
    }
    const alreadyQueued = existingQueue.some((q) => q.file.name === file.name && q.file.size === file.size)
    if (alreadyQueued) continue

    const labelToUse =
      docCategory === 'SUPPORTING_DOC' && String(docCustomLabel || '').trim()
        ? String(docCustomLabel).trim()
        : selectedMeta.label
    items.push({
      localId: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      file,
      documentType: docCategory,
      documentLabel: labelToUse,
    })
  }

  return { items, errorMessage }
}

export const uploadLoanDocumentQueue = async ({ targetAppId, queuedDocs = [], onProgress }) => {
  const failedDocs = []
  for (let i = 0; i < queuedDocs.length; i += 1) {
    const docItem = queuedDocs[i]
    if (onProgress) {
      onProgress({ current: i + 1, total: queuedDocs.length, fileName: docItem.file.name, percent: 0 })
    }
    try {
      const fd = new window.FormData()
      fd.append('file', docItem.file)
      fd.append('documentType', docItem.documentType)
      fd.append('documentLabel', docItem.documentLabel)
      await api.post(`/api/v1/loans/${targetAppId}/documents`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total && onProgress) {
            const pct = Math.min(100, Math.round((evt.loaded * 100) / evt.total))
            onProgress({ current: i + 1, total: queuedDocs.length, fileName: docItem.file.name, percent: pct })
          }
        },
      })
    } catch (docErr) {
      failedDocs.push({ ...docItem, errorMessage: formatErrorMessage(docErr, 'Upload failed') })
    }
  }
  return { failedDocs }
}

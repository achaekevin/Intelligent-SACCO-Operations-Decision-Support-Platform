import { AlertTriangle } from 'lucide-react'
import Modal from './Modal'
import Button from '../common/Button'

const ConfirmDialog = ({ open, onClose, onConfirm, title = 'Are you sure?', description, confirmLabel = 'Confirm', danger = false }) => (
  <Modal
    open={open}
    onClose={onClose}
    title={title}
    size="sm"
    footer={
      <>
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          variant={danger ? 'danger' : 'primary'}
          size="sm"
          onClick={() => {
            onConfirm?.()
            onClose?.()
          }}
        >
          {confirmLabel}
        </Button>
      </>
    }
  >
    <div className="flex gap-3">
      {danger && (
        <div className="w-10 h-10 rounded-full bg-danger-light dark:bg-[#5E1A14] flex items-center justify-center shrink-0">
          <AlertTriangle size={18} className="text-danger dark:text-[#FECACA]" />
        </div>
      )}
      <p className="text-sm text-[#5A524B] dark:text-ink-300 leading-relaxed">{description}</p>
    </div>
  </Modal>
)

export default ConfirmDialog

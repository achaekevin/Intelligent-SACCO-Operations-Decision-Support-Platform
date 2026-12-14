import { useEffect, useId } from 'react'
import { X } from 'lucide-react'

const Modal = ({ open, onClose, title, children, footer, size = 'md' }) => {
  const titleId = useId()

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.()
    if (open) document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const sizes = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#292521]/50" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={`relative bg-white dark:bg-ink-800 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card-hover w-full ${sizes[size]} max-h-[90dvh] flex flex-col`}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E8E1D8] dark:border-ink-700 shrink-0">
          <h2 id={titleId} className="font-display font-semibold text-lg text-[#292521] dark:text-ivory">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[#5A524B] dark:text-ink-300 hover:text-[#292521] dark:hover:text-white p-1.5 rounded-lg hover:bg-[#FAF7F1] dark:hover:bg-ink-700 transition-colors"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>
        <div className="px-5 py-4 overflow-y-auto">{children}</div>
        {footer && (
          <div className="px-5 py-4 border-t border-[#E8E1D8] dark:border-ink-700 flex flex-wrap justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

export default Modal

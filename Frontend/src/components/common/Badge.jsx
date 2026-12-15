import { classNames } from '../../utils/format'

const VARIANT_STYLES = {
  success: 'bg-success-light text-success dark:bg-[#1E4631] dark:text-[#A7F3D0]',
  danger: 'bg-danger-light text-danger dark:bg-[#5E1A14] dark:text-[#FECACA]',
  warning: 'bg-warning-light text-[#8A5600] dark:bg-[#4E3410] dark:text-[#FDE68A]',
  info: 'bg-info-light text-info dark:bg-[#243442] dark:text-[#BFDBFE]',
  neutral: 'bg-ink-100 text-ink-600 dark:bg-ink-700 dark:text-ink-200',
}

const STATUS_MAP = {
  active: 'success',
  approved: 'success',
  completed: 'success',
  complete: 'success',
  verified: 'success',
  paid: 'success',
  paid_off: 'success',
  success: 'success',
  'on time': 'success',
  'trial balance in balance': 'success',
  'in balance': 'success',
  disbursed: 'info',
  under_review: 'info',
  'under review': 'info',
  processing: 'info',
  uploaded: 'info',
  unread: 'info',
  pending: 'warning',
  deferred: 'warning',
  returned: 'warning',
  late: 'warning',
  reversed: 'warning',
  requires_verification: 'warning',
  'requires verification': 'warning',
  returned_for_correction: 'warning',
  'returned for correction': 'warning',
  dormant: 'neutral',
  inactive: 'neutral',
  cancelled: 'neutral',
  released: 'neutral',
  rejected: 'danger',
  declined: 'danger',
  failed: 'danger',
  defaulted: 'danger',
  overdue: 'danger',
  suspended: 'danger',
  'out of balance': 'danger',
}

const Badge = ({ children, variant }) => {
  const resolved = variant || STATUS_MAP[String(children).toLowerCase()] || 'neutral'
  return (
    <span
      className={classNames(
        'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap',
        VARIANT_STYLES[resolved] || VARIANT_STYLES.neutral
      )}
    >
      {children}
    </span>
  )
}

export default Badge

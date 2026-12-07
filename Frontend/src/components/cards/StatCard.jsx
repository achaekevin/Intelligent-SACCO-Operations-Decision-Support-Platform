import { ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { classNames } from '../../utils/format'

const StatCard = ({ label, value, icon: Icon, trend, trendValue, accent = 'bronze', onClick, href }) => {
  const navigate = useNavigate()
  const isUp = trend === 'up'
  const accents = {
    bronze: 'bg-[#FAF7F1] text-[#493326] border border-[#E8E1D8] dark:bg-bronze-900/40 dark:text-sand-300 dark:border-ink-700',
    teal: 'bg-[#FAF7F1] text-[#493326] border border-[#E8E1D8] dark:bg-bronze-900/40 dark:text-sand-300 dark:border-ink-700',
    sand: 'bg-[#F1ECE4] text-[#79563F] border border-[#E8E1D8] dark:bg-bronze-800/40 dark:text-sand-300 dark:border-ink-700',
    gold: 'bg-[#F1ECE4] text-[#79563F] border border-[#E8E1D8] dark:bg-bronze-800/40 dark:text-sand-300 dark:border-ink-700',
    success: 'bg-success-light text-success',
    warning: 'bg-warning-light text-warning',
    info: 'bg-info-light text-info',
    danger: 'bg-danger-light text-danger',
  }

  const handleClick = () => {
    if (onClick) {
      onClick()
    } else if (href) {
      navigate(href)
    }
  }

  const isClickable = onClick || href

  return (
    <div
      onClick={handleClick}
      className={classNames(
        'bg-white dark:bg-ink-800 rounded-2xl p-5 shadow-card transition-all border border-[#E8E1D8] dark:border-ink-700 relative overflow-hidden',
        isClickable && 'cursor-pointer hover:shadow-card-hover hover:border-[#D7BE9D] dark:hover:border-bronze-500'
      )}
    >
      <div className="absolute top-0 left-0 h-1 w-full bg-[#D7BE9D]" />
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-[#746C64] dark:text-ink-300 uppercase tracking-wide">{label}</p>
          <p className="text-2xl font-display font-bold text-[#292521] dark:text-ivory mt-2 tabular-nums">{value}</p>
        </div>
        {Icon && (
          <div className={classNames('w-11 h-11 rounded-xl flex items-center justify-center shrink-0', accents[accent] || accents.bronze)}>
            <Icon size={20} />
          </div>
        )}
      </div>
      {trendValue && (
        <div className="flex items-center gap-1 mt-3">
          {isUp ? <ArrowUpRight size={14} className="text-success" /> : <ArrowDownRight size={14} className="text-danger" />}
          <span className={classNames('text-xs font-semibold', isUp ? 'text-success' : 'text-danger')}>{trendValue}</span>
          <span className="text-xs text-[#746C64] dark:text-ink-300">vs last month</span>
        </div>
      )}
    </div>
  )
}

export default StatCard

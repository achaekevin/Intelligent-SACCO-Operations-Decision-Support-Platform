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
    success: 'bg-success-light text-success dark:bg-[#1E4631] dark:text-[#A7F3D0]',
    warning: 'bg-warning-light text-warning dark:bg-[#4E3410] dark:text-[#FDE68A]',
    info: 'bg-info-light text-info dark:bg-[#243442] dark:text-[#BFDBFE]',
    danger: 'bg-danger-light text-danger dark:bg-[#5E1A14] dark:text-[#FECACA]',
  }

  const handleClick = () => {
    if (onClick) {
      onClick()
    } else if (href) {
      navigate(href)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      handleClick()
    }
  }

  const isClickable = Boolean(onClick || href)

  return (
    <div
      onClick={isClickable ? handleClick : undefined}
      onKeyDown={isClickable ? handleKeyDown : undefined}
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      className={classNames(
        'bg-white dark:bg-ink-800 rounded-2xl p-5 shadow-card transition-all duration-200 border border-[#E8E1D8] dark:border-ink-700 relative overflow-hidden',
        isClickable &&
          'cursor-pointer hover:shadow-card-hover hover:border-[#D7BE9D] dark:hover:border-bronze-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#79563F] dark:focus-visible:ring-[#D7BE9D]'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#4B433C] dark:text-ink-200 uppercase tracking-wide">{label}</p>
          <p className="text-2xl font-display font-bold text-[#1F1B18] dark:text-ivory mt-2 tabular-nums">{value}</p>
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
          <span className={classNames('text-xs font-semibold tabular-nums', isUp ? 'text-success' : 'text-danger')}>{trendValue}</span>
          <span className="text-xs font-medium text-[#4B433C] dark:text-ink-200">vs last month</span>
        </div>
      )}
    </div>
  )
}

export default StatCard

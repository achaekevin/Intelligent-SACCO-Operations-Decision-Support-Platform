const Card = ({ title, subtitle, action, children, className = '' }) => {
  const hasCustomBg = /(^|\s)bg-/.test(className)
  const hasCustomPadding = /(^|\s)(?:p|px|py)-\d|(^|\s)p-\[/.test(className)
  return (
    <div
      className={`${hasCustomBg ? '' : 'bg-white dark:bg-ink-800 '}rounded-2xl ${hasCustomPadding ? '' : 'p-6 '}shadow-card border border-[#E8E1D8] dark:border-ink-700 ${className}`.trim()}
    >
      {(title || subtitle || action) && (
        <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
          <div className="min-w-0">
            {title && (
              <h3 className="font-display text-base font-semibold text-[#3A271C] dark:text-[#D7BE9D]">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-sm text-[#4B433C] dark:text-ink-200 mt-0.5 leading-snug">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </div>
  )
}

export default Card

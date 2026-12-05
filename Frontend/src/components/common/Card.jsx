const Card = ({ children, className = '' }) => {
  const hasCustomBg = /(^|\s)bg-/.test(className)
  return (
    <div
      className={`${hasCustomBg ? '' : 'bg-white dark:bg-ink-800 '}rounded-2xl p-6 shadow-card border border-[#E8E1D8] dark:border-ink-700 ${className}`}
    >
      {children}
    </div>
  )
}

export default Card

const PageHeader = ({ title, subtitle, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
    <div className="min-w-0">
      <h1 className="text-xl lg:text-2xl font-bold text-[#292521] dark:text-ivory">{title}</h1>
      {subtitle && <p className="text-sm text-[#5A524B] dark:text-ink-300 mt-1">{subtitle}</p>}
    </div>
    {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
  </div>
)

export default PageHeader

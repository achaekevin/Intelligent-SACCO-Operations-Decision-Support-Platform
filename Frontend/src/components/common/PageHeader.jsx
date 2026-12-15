const PageHeader = ({ title, subtitle, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
    <div className="min-w-0">
      <h1 className="text-xl lg:text-2xl font-bold text-[#1F1B18] dark:text-ivory">{title}</h1>
      {subtitle && <p className="text-[15px] text-[#4B433C] dark:text-ink-200 mt-1 leading-relaxed">{subtitle}</p>}
    </div>
    {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
  </div>
)

export default PageHeader

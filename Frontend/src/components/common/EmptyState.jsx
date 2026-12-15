import { Inbox } from 'lucide-react'

const EmptyState = ({ icon: Icon = Inbox, title = 'Nothing here yet', description, action }) => (
  <div className="flex flex-col items-center justify-center text-center py-16 px-6">
    <div className="w-14 h-14 rounded-2xl bg-[#FAF7F1] border border-[#E8E1D8] dark:bg-ink-700 dark:border-ink-600 flex items-center justify-center mb-4">
      <Icon size={26} className="text-[#79563F] dark:text-[#D7BE9D]" />
    </div>
    <h3 className="font-semibold text-[#1F1B18] dark:text-ivory">{title}</h3>
    {description && <p className="text-[15px] text-[#4B433C] dark:text-ink-200 mt-1 max-w-sm leading-relaxed">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
)

export default EmptyState

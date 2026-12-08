import { classNames } from '../../utils/format'

const VARIANTS = {
  primary: 'bg-[#493326] hover:bg-[#5E4232] hover:shadow-sm text-white',
  secondary: 'bg-[#79563F] hover:bg-[#614432] hover:shadow-sm text-white',
  gold: 'bg-[#D7BE9D] hover:bg-[#C9AD88] text-[#292521]',
  outline: 'border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-transparent text-[#292521] dark:text-ink-100 hover:bg-[#FAF7F1] dark:hover:bg-ink-700 hover:border-[#79563F]',
  ghost: 'text-[#746C64] dark:text-ink-200 hover:bg-[#F1ECE4] dark:hover:bg-ink-700 hover:text-[#292521] dark:hover:text-ivory',
  danger: 'bg-[#B42318] hover:bg-[#961D13] hover:shadow-sm text-white',
}

const Button = ({ children, variant = 'primary', icon: Icon, className = '', loading, ...rest }) => (
  <button
    className={classNames(
      'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer select-none transition-colors transition-shadow duration-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none',
      VARIANTS[variant],
      className
    )}
    disabled={loading || rest.disabled}
    {...rest}
  >
    {loading ? (
      <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
    ) : (
      Icon && <Icon size={16} />
    )}
    {children}
  </button>
)

export default Button

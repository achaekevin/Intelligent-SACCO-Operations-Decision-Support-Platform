import { classNames } from '../../utils/format'

const VARIANTS = {
  primary: 'bg-[#493326] hover:bg-[#5E4232] hover:shadow-sm text-white',
  secondary: 'bg-[#79563F] hover:bg-[#614432] hover:shadow-sm text-white',
  gold: 'bg-[#D7BE9D] hover:bg-[#C9AD88] text-[#292521]',
  outline:
    'border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-transparent text-[#292521] dark:text-ink-100 hover:bg-[#FAF7F1] dark:hover:bg-ink-700 hover:border-[#79563F]',
  ghost:
    'text-[#5A524B] dark:text-ink-200 hover:bg-[#F1ECE4] dark:hover:bg-ink-700 hover:text-[#292521] dark:hover:text-ivory',
  danger: 'bg-[#B42318] hover:bg-[#961D13] hover:shadow-sm text-white',
}

const SIZES = {
  sm: 'px-3 py-1.5 rounded-lg text-xs gap-1.5',
  md: 'px-4 py-2.5 rounded-lg text-sm gap-2',
  lg: 'px-5 py-3 rounded-xl text-base gap-2',
}

const Button = ({
  children,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  className = '',
  loading,
  ...rest
}) => {
  const iconSize = size === 'sm' ? 14 : size === 'lg' ? 18 : 16
  return (
    <button
      className={classNames(
        'inline-flex items-center justify-center font-semibold cursor-pointer select-none transition-all duration-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none',
        SIZES[size] || SIZES.md,
        VARIANTS[variant] || VARIANTS.primary,
        className
      )}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? (
        <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
      ) : (
        Icon && <Icon size={iconSize} />
      )}
      {children}
    </button>
  )
}

export default Button

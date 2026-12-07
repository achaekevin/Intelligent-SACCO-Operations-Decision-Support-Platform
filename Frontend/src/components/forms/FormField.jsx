export const FormField = ({ label, error, children, required }) => (
  <div className="mb-4">
    {label && (
      <label className="block text-sm font-medium text-[#292521] dark:text-ink-200 mb-1.5">
        {label} {required && <span className="text-danger">*</span>}
      </label>
    )}
    {children}
    {error && <p className="text-xs text-danger mt-1">{error.message}</p>}
  </div>
)

const baseInputClass =
  'w-full px-3.5 py-2.5 rounded-lg border bg-white dark:bg-ink-800 text-sm text-[#292521] dark:text-ink-100 placeholder:text-[#746C64] dark:placeholder:text-ink-300 outline-none transition-colors duration-200 hover:border-[#D7BE9D] dark:hover:border-ink-500 focus:border-[#79563F] focus:ring-2 focus:ring-[#D7BE9D]/40 dark:focus:ring-bronze-800'

export const TextInput = ({ register, name, error, ...rest }) => (
  <input
    {...(register ? register(name) : {})}
    className={`${baseInputClass} ${error ? 'border-danger' : 'border-[#E8E1D8] dark:border-ink-600'}`}
    {...rest}
  />
)

export const SelectInput = ({ register, name, error, options = [], placeholder = 'Select...', children, ...rest }) => (
  <select
    {...(register ? register(name) : {})}
    className={`${baseInputClass} ${error ? 'border-danger' : 'border-[#E8E1D8] dark:border-ink-600'}`}
    {...rest}
  >
    {children || (
      <>
        <option value="">{placeholder}</option>
        {options.map((opt) => (
          <option key={opt.value ?? opt} value={opt.value ?? opt}>
            {opt.label ?? opt}
          </option>
        ))}
      </>
    )}
  </select>
)

export const TextArea = ({ register, name, error, rows = 4, ...rest }) => (
  <textarea
    {...(register ? register(name) : {})}
    rows={rows}
    className={`${baseInputClass} ${error ? 'border-danger' : 'border-[#E8E1D8] dark:border-ink-600'}`}
    {...rest}
  />
)

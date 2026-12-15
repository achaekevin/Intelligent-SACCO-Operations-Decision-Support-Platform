import { cloneElement, isValidElement, useId } from 'react'

export const FormField = ({ label, htmlFor, error, hint, children, required }) => {
  const autoId = useId()
  const resolvedId =
    htmlFor ||
    (isValidElement(children) && children.props?.id) ||
    (isValidElement(children) && children.props?.name ? `${children.props.name}-${autoId}` : autoId)
  const errorId = error ? `${resolvedId}-error` : undefined

  let renderedChild = children
  if (isValidElement(children) && !htmlFor) {
    const typeName = typeof children.type === 'string' ? children.type : children.type?.name
    const isDirectControl = ['input', 'select', 'textarea', 'TextInput', 'SelectInput', 'TextArea'].includes(typeName)
    if (isDirectControl) {
      const injected = {}
      if (!children.props.id) injected.id = resolvedId
      if (error && children.props['aria-invalid'] === undefined) injected['aria-invalid'] = true
      if (errorId && !children.props['aria-describedby']) injected['aria-describedby'] = errorId
      renderedChild = cloneElement(children, injected)
    }
  }

  return (
    <div className="mb-4">
      {label && (
        <label
          htmlFor={resolvedId}
          className="block text-sm font-semibold text-[#1F1B18] dark:text-ink-100 mb-1.5"
        >
          {label} {required && <span className="text-danger">*</span>}
        </label>
      )}
      {renderedChild}
      {hint && !error && (
        <p className="text-xs font-medium text-[#4B433C] dark:text-ink-200 mt-1">{hint}</p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs text-danger mt-1">
          {error.message || error}
        </p>
      )}
    </div>
  )
}

const baseInputClass =
  'w-full px-3.5 py-2.5 rounded-lg border bg-white dark:bg-ink-800 text-[15px] text-[#1F1B18] dark:text-ink-100 placeholder:text-[#5A524B] dark:placeholder:text-ink-300 outline-none transition-colors duration-200 hover:border-[#D7BE9D] dark:hover:border-ink-500 focus:border-[#79563F] focus:ring-2 focus:ring-[#D7BE9D]/40 dark:focus:ring-bronze-800'

export const TextInput = ({ register, name, error, className = '', ...rest }) => (
  <input
    {...(register ? register(name) : {})}
    aria-invalid={error ? true : undefined}
    className={`${baseInputClass} ${error ? 'border-danger' : 'border-[#E8E1D8] dark:border-ink-600'} ${className}`.trim()}
    {...rest}
  />
)

export const SelectInput = ({
  register,
  name,
  error,
  options = [],
  placeholder = 'Select...',
  children,
  className = '',
  ...rest
}) => (
  <select
    {...(register ? register(name) : {})}
    aria-invalid={error ? true : undefined}
    className={`${baseInputClass} ${error ? 'border-danger' : 'border-[#E8E1D8] dark:border-ink-600'} ${className}`.trim()}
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

export const TextArea = ({ register, name, error, rows = 4, className = '', ...rest }) => (
  <textarea
    {...(register ? register(name) : {})}
    rows={rows}
    aria-invalid={error ? true : undefined}
    className={`${baseInputClass} ${error ? 'border-danger' : 'border-[#E8E1D8] dark:border-ink-600'} ${className}`.trim()}
    {...rest}
  />
)

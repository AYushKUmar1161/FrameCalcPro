import React, { useId } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'

export interface SelectOption {
  value: string | number
  label: string
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  error?: string
  hint?: string
  options: readonly SelectOption[] | SelectOption[]
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, hint, options, className, id, ...props }, ref) => {
    const generatedId = useId()
    const selectId = id ?? generatedId

    return (
      <div className="space-y-1.5 w-full text-left">
        {label && (
          <label
            htmlFor={selectId}
            className="block text-sm font-medium text-zinc-700"
          >
            {label}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            className={cn(
              'w-full min-h-11 sm:min-h-10 appearance-none rounded-lg border border-zinc-300 bg-white px-3 py-2 pr-9 text-base sm:text-sm text-zinc-900 transition-colors duration-150',
              'focus:border-brand-600 focus:outline-hidden focus:ring-3 focus:ring-brand-500/25',
              'disabled:bg-zinc-100 disabled:text-zinc-500 disabled:cursor-not-allowed',
              error && 'border-rose-600 focus:border-rose-600 focus:ring-rose-500/25',
              className,
            )}
            style={{ colorScheme: 'light', ...props.style }}
            aria-invalid={!!error}
            aria-describedby={error ? `${selectId}-error` : hint ? `${selectId}-hint` : undefined}
            {...props}
          >
            {options.map((opt) => (
              <option key={String(opt.value)} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-zinc-600">
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </div>
        </div>
        {hint && !error && (
          <p id={`${selectId}-hint`} className="text-sm text-zinc-600">
            {hint}
          </p>
        )}
        {error && (
          <p id={`${selectId}-error`} className="text-sm font-medium text-rose-700" role="alert">
            {error}
          </p>
        )}
      </div>
    )
  },
)

Select.displayName = 'Select'

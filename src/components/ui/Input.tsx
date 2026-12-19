import React, { useId } from 'react'
import { cn } from '../../lib/cn'

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  hint?: string
  leftIcon?: React.ReactNode
  rightElement?: React.ReactNode
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      hint,
      leftIcon,
      rightElement,
      className,
      id,
      ...props
    },
    ref,
  ) => {
    const generatedId = useId()
    const inputId = id ?? generatedId

    return (
      <div className="space-y-1.5 w-full text-left">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-sm font-medium text-zinc-700"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <div className="pointer-events-none absolute left-3 flex items-center text-zinc-500">
              {leftIcon}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            style={{ colorScheme: 'light', ...props.style }}
            className={cn(
              'w-full min-h-11 sm:min-h-10 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base sm:text-sm text-zinc-900 placeholder:text-zinc-500 transition-colors duration-150',
              'focus:border-brand-600 focus:outline-hidden focus:ring-3 focus:ring-brand-500/25',
              'disabled:bg-zinc-100 disabled:text-zinc-500 disabled:cursor-not-allowed',
              'autofill:bg-white autofill:text-zinc-900 autofill:shadow-[inset_0_0_0px_1000px_white]',
              leftIcon ? 'pl-9' : '',
              rightElement ? 'pr-12' : '',
              error ? 'border-rose-600 focus:border-rose-600 focus:ring-rose-500/25' : '',
              className,
            )}
            aria-invalid={!!error}
            aria-describedby={
              error
                ? `${inputId}-error`
                : hint
                ? `${inputId}-hint`
                : undefined
            }
            {...props}
          />
          {rightElement && (
            <div className="pointer-events-none absolute right-3 flex items-center text-sm font-medium text-zinc-600">
              {rightElement}
            </div>
          )}
        </div>
        {hint && !error && (
          <p id={`${inputId}-hint`} className="text-sm text-zinc-600">
            {hint}
          </p>
        )}
        {error && (
          <p id={`${inputId}-error`} className="text-sm font-medium text-rose-700" role="alert">
            {error}
          </p>
        )}
      </div>
    )
  },
)

Input.displayName = 'Input'

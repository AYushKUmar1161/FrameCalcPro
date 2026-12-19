import { useState } from 'react'
import { Input } from '../../../components/ui/Input'
import { cn } from '../../../lib/cn'

interface NumberFieldProps {
  id: string
  /** Visible label. Omit and pass `ariaLabel` for a field inside a labelled row. */
  label?: string
  ariaLabel?: string
  value: number
  onCommit: (value: number) => void
  min?: number
  max?: number
  step?: string
  integer?: boolean
  hint?: string
  disabled?: boolean
  className?: string
}

/** Why `text` is not an acceptable value, or null when it is. */
export function numberFieldError(
  text: string,
  { min = 0, max, integer = false }: { min?: number; max?: number; integer?: boolean },
): string | null {
  const trimmed = text.trim()
  if (trimmed === '') return 'Enter a number.'
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) return 'Enter a number.'
  if (integer && !Number.isInteger(parsed)) return 'Enter a whole number.'
  if (parsed < min) return `Must be ${min} or more.`
  if (max !== undefined && parsed > max) return `Must be ${max} or less.`
  return null
}

/**
 * Numeric input that can be cleared and retyped. Valid entries are committed as
 * they are typed; an invalid one shows why and is never applied, and the field
 * returns to the last good value when it loses focus.
 */
export function NumberField({
  id,
  label,
  ariaLabel,
  value,
  onCommit,
  min = 0,
  max,
  step,
  integer,
  hint,
  disabled,
  className,
}: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value))
  const [seen, setSeen] = useState(value)
  const [error, setError] = useState<string | null>(null)

  // The value changed from outside (reset, another control): follow it unless
  // it is just the echo of what is being typed.
  if (seen !== value) {
    setSeen(value)
    if (Number(draft) !== value) {
      setDraft(String(value))
      setError(null)
    }
  }

  return (
    <Input
      id={id}
      label={label}
      aria-label={ariaLabel}
      type="number"
      inputMode={integer ? 'numeric' : 'decimal'}
      min={min}
      max={max}
      step={step ?? (integer ? '1' : 'any')}
      disabled={disabled}
      className={cn('min-h-11 tabular-nums', className)}
      value={draft}
      error={error ?? undefined}
      hint={hint}
      onChange={(e) => {
        const text = e.target.value
        setDraft(text)
        const problem = numberFieldError(text, { min, max, integer })
        setError(problem)
        if (problem === null) onCommit(Number(text))
      }}
      onBlur={() => {
        if (error !== null) {
          setDraft(String(value))
          setError(null)
        }
      }}
    />
  )
}

import { useState } from 'react'
import type { MeasurementSystem } from '../../../types/project'
import { Input } from '../../../components/ui/Input'
import {
  formatFeetInches,
  formatMeters,
  formatMillimeters,
  parseLength,
} from '../lib/lengths'

function formatForEditing(
  inches: number,
  system: MeasurementSystem,
  small: boolean,
): string {
  if (system === 'imperial') return formatFeetInches(inches, 16)
  return small ? formatMillimeters(inches) : formatMeters(inches, 2)
}

export interface LengthFieldProps {
  id: string
  label: string
  valueIn: number
  system: MeasurementSystem
  /** Opening-sized value: bare numbers mean inches / millimetres. */
  small?: boolean
  hint?: string
  /** Return an error message to reject the value, or null to accept it. */
  onCommit: (inches: number) => string | null
}

/**
 * A text field for a real-world length. Imperial accepts feet-and-inches
 * (`8' 1 1/8"`), metric accepts metres or millimetres. The value is committed
 * on blur or Enter; Escape restores it.
 */
export function LengthField(props: LengthFieldProps) {
  const formatted = formatForEditing(props.valueIn, props.system, props.small ?? false)
  // Remount when the committed value changes so the draft follows undo/redo.
  return <LengthFieldInner key={formatted} formatted={formatted} {...props} />
}

function LengthFieldInner({
  id,
  label,
  system,
  small = false,
  hint,
  formatted,
  onCommit,
}: LengthFieldProps & { formatted: string }) {
  const [draft, setDraft] = useState(formatted)
  const [error, setError] = useState<string | null>(null)

  const commit = () => {
    if (draft.trim() === formatted) {
      setError(null)
      return
    }
    const inches = parseLength(draft, system, { small })
    if (inches === null || inches <= 0) {
      setError(
        system === 'imperial'
          ? `Enter a length such as 8' 6" or 102".`
          : 'Enter a length such as 2.44 m or 2440 mm.',
      )
      return
    }
    setError(onCommit(inches))
  }

  return (
    <Input
      id={id}
      label={label}
      value={draft}
      inputMode={system === 'imperial' ? 'text' : 'decimal'}
      autoComplete="off"
      spellCheck={false}
      hint={hint}
      error={error ?? undefined}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        } else if (event.key === 'Escape') {
          event.stopPropagation()
          setDraft(formatted)
          setError(null)
        }
      }}
    />
  )
}

export interface NameFieldProps {
  id: string
  label: string
  value: string
  onCommit: (name: string) => void
}

export function NameField(props: NameFieldProps) {
  return <NameFieldInner key={props.value} {...props} />
}

function NameFieldInner({ id, label, value, onCommit }: NameFieldProps) {
  const [draft, setDraft] = useState(value)
  const commit = () => {
    const name = draft.trim()
    if (!name) {
      setDraft(value)
      return
    }
    if (name !== value) onCommit(name)
  }
  return (
    <Input
      id={id}
      label={label}
      value={draft}
      maxLength={60}
      autoComplete="off"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        } else if (event.key === 'Escape') {
          event.stopPropagation()
          setDraft(value)
        }
      }}
    />
  )
}

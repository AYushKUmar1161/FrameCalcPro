import React from 'react'
import { cn } from '../../lib/cn'

export interface StatTileProps {
  label: string
  /** The figure, with its unit. */
  value: React.ReactNode
  detail?: React.ReactNode
  emphasis?: boolean
  className?: string
}

/** One figure with its label. Use inside a 1 → 2 → 4 column grid. */
export function StatTile({ label, value, detail, emphasis, className }: StatTileProps) {
  return (
    <div
      className={cn(
        'print-avoid-break min-w-0 rounded-xl border bg-white p-4',
        emphasis ? 'border-brand-200 bg-brand-50/40' : 'border-zinc-200',
        className,
      )}
    >
      <p className="text-sm font-medium text-zinc-600">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-zinc-900 tabular-nums break-words">
        {value}
      </p>
      {detail && <p className="mt-1 text-sm text-zinc-600">{detail}</p>}
    </div>
  )
}

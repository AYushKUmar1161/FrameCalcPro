import React from 'react'
import { cn } from '../../lib/cn'

export interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
  /** Heading element for the title. */
  titleAs?: 'h1' | 'h2' | 'h3'
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  titleAs: Heading = 'h2',
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center py-12 px-4 text-center rounded-xl border border-dashed border-zinc-300 bg-white/60',
        className,
      )}
    >
      {icon && (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 border border-brand-200/60 text-brand-700">
          {icon}
        </div>
      )}
      <Heading className="text-base font-bold text-zinc-900 tracking-tight">{title}</Heading>
      {description && (
        <p className="mt-1.5 max-w-md text-sm text-zinc-600 leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{action}</div>}
    </div>
  )
}

import React from 'react'
import { cn } from '../../lib/cn'

export interface PageHeaderProps {
  title: string
  description?: React.ReactNode
  /** Buttons for the page. Put at most one primary action here. */
  actions?: React.ReactNode
  className?: string
  /** Heading element. Use 'h2' when the page already has an h1 above it. */
  as?: 'h1' | 'h2'
}

/** The one page-title pattern used across the app: h1, summary line, actions. */
export function PageHeader({ title, description, actions, className, as: Heading = 'h1' }: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        <Heading
          className={cn(
            'font-bold tracking-tight text-zinc-900 break-words',
            Heading === 'h1' ? 'text-2xl' : 'text-xl',
          )}
        >
          {title}
        </Heading>
        {description && (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600">{description}</p>
        )}
      </div>
      {actions && (
        <div className="no-print flex shrink-0 flex-wrap items-center gap-2 [&>*]:max-sm:flex-1">
          {actions}
        </div>
      )}
    </header>
  )
}

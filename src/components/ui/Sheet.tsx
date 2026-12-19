import React, { useId, useRef } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { useDialog } from '../../hooks/useDialog'

export interface SheetProps {
  open: boolean
  onClose: () => void
  side?: 'left' | 'right' | 'bottom'
  title?: string
  /** Accessible name when no visible title is shown. */
  ariaLabel?: string
  children: React.ReactNode
  className?: string
}

export function Sheet({
  open,
  onClose,
  side = 'left',
  title,
  ariaLabel,
  children,
  className,
}: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  useDialog(open, panelRef, onClose)

  if (!open) return null

  const sidePositions = {
    left: 'left-0 inset-y-0 w-80 max-w-[85vw]',
    right: 'right-0 inset-y-0 w-96 max-w-[90vw]',
    bottom: 'bottom-0 inset-x-0 max-h-[85dvh] rounded-t-2xl',
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : ariaLabel}
        tabIndex={-1}
        className={cn(
          'fixed z-50 bg-white shadow-2xl flex flex-col border-zinc-200/80 outline-none',
          sidePositions[side],
          side === 'left' && 'border-r',
          side === 'right' && 'border-l',
          side === 'bottom' && 'border-t',
          className,
        )}
      >
        {title && (
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
            <h2 id={titleId} className="text-base font-semibold text-zinc-900">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
              aria-label="Close"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
      </div>
    </div>
  )
}

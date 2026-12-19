import { useEffect, useId, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '../../../lib/cn'

/** Height of the collapsed sheet: one 56px row that is always on screen. */
export const SHEET_PEEK_PX = 56

export interface TakeoffSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** One-line summary shown in the collapsed row. */
  summary: ReactNode
  /** Short status shown at the right of the row, e.g. "Scale not set". */
  status?: ReactNode
  children: ReactNode
}

/**
 * The side panel on phones and small tablets: a sheet anchored to the bottom
 * of the plan canvas. Collapsed, it is a single row (the peek state) so the
 * plan stays visible; opened, it covers most of the canvas and scrolls.
 */
export function TakeoffSheet({ open, onOpenChange, summary, status, children }: TakeoffSheetProps) {
  const bodyId = useId()
  const dragRef = useRef<{ y: number; handled: boolean } | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onOpenChange(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  // Swiping the handle up opens the sheet, down closes it.
  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    dragRef.current = { y: event.clientY, handled: false }
  }
  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.handled) return
    const dy = event.clientY - drag.y
    if (Math.abs(dy) < 24) return
    drag.handled = true
    onOpenChange(dy < 0)
  }

  return (
    <section
      aria-label="Scale, traced walls and apply to project"
      data-testid="takeoff-sheet"
      data-open={open}
      className={cn(
        'absolute inset-x-0 bottom-0 z-20 flex flex-col overflow-hidden rounded-t-2xl border border-b-0 border-zinc-200 bg-[#FAF9F6]',
        'shadow-[0_-6px_24px_rgba(24,24,27,0.14)] motion-safe:transition-[max-height] motion-safe:duration-200',
      )}
      style={{ maxHeight: open ? 'calc(100% - 3.5rem)' : SHEET_PEEK_PX }}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          // A swipe already toggled it; the click that follows must not undo that.
          if (dragRef.current?.handled) {
            dragRef.current = null
            return
          }
          dragRef.current = null
          onOpenChange(!open)
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        className="relative flex w-full shrink-0 cursor-pointer touch-none items-center gap-3 bg-white px-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
        style={{ minHeight: SHEET_PEEK_PX }}
      >
        <span
          className="absolute left-1/2 top-1.5 h-1 w-9 -translate-x-1/2 rounded-full bg-zinc-300"
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate pt-1.5 text-sm font-semibold text-zinc-900">
          {summary}
        </span>
        {status && <span className="shrink-0 pt-1.5 text-sm text-zinc-600">{status}</span>}
        <span className="flex shrink-0 items-center gap-1 pt-1.5 text-sm font-medium text-brand-700">
          {open ? 'Hide' : 'Details'}
          {open ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
      </button>
      <div
        id={bodyId}
        hidden={!open}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-zinc-200 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3"
      >
        {children}
      </div>
    </section>
  )
}

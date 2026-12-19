import React, { useId, useRef, useState } from 'react'
import { cn } from '../../lib/cn'

export interface TooltipProps {
  content: React.ReactNode
  children: React.ReactNode
  position?: 'top' | 'bottom' | 'left' | 'right'
  className?: string
}

type Position = NonNullable<TooltipProps['position']>

const positions: Record<Position, string> = {
  top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
  bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
  left: 'right-full top-1/2 -translate-y-1/2 mr-2',
  right: 'left-full top-1/2 -translate-y-1/2 ml-2',
}

/** Hover/keyboard-focus hint. Do not put essential information only in a tooltip. */
export function Tooltip({
  content,
  children,
  position: initialPosition = 'top',
  className,
}: TooltipProps) {
  const [shown, setShown] = useState<Position | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const id = useId()

  const show = () => {
    const rect = containerRef.current?.getBoundingClientRect()
    let next: Position = initialPosition
    // Flip when there is no room on the preferred side.
    if (rect && initialPosition === 'top' && rect.top < 50) next = 'bottom'
    else if (rect && initialPosition === 'bottom' && rect.bottom > window.innerHeight - 50) {
      next = 'top'
    }
    setShown(next)
  }
  const hide = () => setShown(null)

  return (
    <div
      ref={containerRef}
      className="relative inline-flex"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={(e) => {
        // Keyboard focus only; a pointer click should not leave a tooltip stuck open.
        const target = e.target as HTMLElement
        if (target?.matches?.(':focus-visible')) show()
      }}
      onBlur={hide}
      onClick={hide}
      onKeyDown={(e) => {
        if (e.key === 'Escape') hide()
      }}
    >
      {children}
      {shown && (
        <div
          id={id}
          role="tooltip"
          className={cn(
            'absolute z-50 whitespace-nowrap rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs text-white shadow-xl pointer-events-none max-w-xs animate-fade-in font-normal leading-relaxed',
            positions[shown],
            className,
          )}
        >
          {content}
        </div>
      )}
    </div>
  )
}

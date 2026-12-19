import React, { useEffect, useId, useRef, useState } from 'react'
import { cn } from '../../lib/cn'

export interface DropdownItem {
  label: string
  icon?: React.ReactNode
  onClick: () => void
  danger?: boolean
  disabled?: boolean
}

export interface DropdownProps {
  /** A single button element; menu ARIA attributes are added to it. */
  trigger: React.ReactNode
  items: DropdownItem[]
  align?: 'left' | 'right'
  className?: string
}

type TriggerProps = {
  'aria-haspopup'?: 'menu'
  'aria-expanded'?: boolean
  'aria-controls'?: string
}

export function Dropdown({
  trigger,
  items,
  align = 'right',
  className,
}: DropdownProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  const focusTrigger = () => {
    ref.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus()
  }

  const menuItems = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [],
    )

  useEffect(() => {
    if (!open) return
    function handlePointerDown(event: PointerEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    // Move focus into the menu so arrow keys work immediately.
    menuRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')
      ?.focus()
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  const handleMenuKeyDown = (event: React.KeyboardEvent) => {
    const list = menuItems()
    const index = list.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      focusTrigger()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      list[(index + 1) % list.length]?.focus()
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      list[(index - 1 + list.length) % list.length]?.focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      list[0]?.focus()
    } else if (event.key === 'End') {
      event.preventDefault()
      list[list.length - 1]?.focus()
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  const triggerNode = React.isValidElement<TriggerProps>(trigger)
    ? React.cloneElement(trigger, {
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': open ? menuId : undefined,
      })
    : trigger

  return (
    <div className={cn('relative inline-block text-left', className)} ref={ref}>
      <div onClick={() => setOpen((prev) => !prev)} className="inline-flex">
        {triggerNode}
      </div>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          className={cn(
            'absolute z-50 mt-1.5 min-w-48 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 bg-white py-1.5 shadow-lg shadow-zinc-950/10 animate-fade-in',
            align === 'right' ? 'right-0' : 'left-0',
          )}
          role="menu"
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false)
                focusTrigger()
                item.onClick()
              }}
              className={cn(
                'flex w-full min-h-11 items-center gap-2.5 px-3.5 py-2 text-sm font-medium text-left cursor-pointer whitespace-nowrap',
                'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600',
                item.danger
                  ? 'text-rose-700 hover:bg-rose-50'
                  : 'text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900',
                item.disabled && 'opacity-40 cursor-not-allowed',
              )}
            >
              {item.icon && (
                <span
                  className="flex h-4 w-4 shrink-0 items-center justify-center text-current"
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

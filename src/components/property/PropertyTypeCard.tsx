import { Building, Building2, Check, Hammer, Home, Warehouse } from 'lucide-react'
import type { PropertyTypeConfig, PropertyTypeId } from '../../types/propertyType'
import { cn } from '../../lib/cn'

export interface PropertyTypeCardProps {
  config: PropertyTypeConfig
  isSelected: boolean
  onSelect: (id: PropertyTypeId) => void
  /** Roving tabindex and arrow-key handling come from the radio group. */
  tabIndex?: number
  onKeyDown?: (event: React.KeyboardEvent<HTMLButtonElement>) => void
  /** One line describing the defaults this type applies. */
  defaultsLabel?: string
}

function PropertyIcon({ id }: { id: PropertyTypeId }) {
  const props = { className: 'h-5 w-5', 'aria-hidden': true } as const
  switch (id) {
    case 'residential':
      return <Home {...props} />
    case 'multi-family':
      return <Building2 {...props} />
    case 'commercial':
      return <Building {...props} />
    case 'garage-adu':
      return <Warehouse {...props} />
    case 'addition-remodel':
      return <Hammer {...props} />
  }
}

/** One option in the project-type radio group. */
export function PropertyTypeCard({
  config,
  isSelected,
  onSelect,
  tabIndex,
  onKeyDown,
  defaultsLabel,
}: PropertyTypeCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isSelected}
      tabIndex={tabIndex}
      data-property-type={config.id}
      onClick={() => onSelect(config.id)}
      onKeyDown={onKeyDown}
      className={cn(
        'flex min-h-[4.5rem] w-full items-start gap-3 rounded-xl border bg-white p-3.5 text-left transition-colors',
        isSelected
          ? 'border-zinc-900 ring-1 ring-zinc-900'
          : 'border-zinc-200 hover:border-zinc-400',
      )}
    >
      <span
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
          isSelected ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-700',
        )}
      >
        <PropertyIcon id={config.id} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-zinc-900">{config.name}</span>
        <span className="block text-sm text-zinc-600">{config.subtitle}</span>
        {defaultsLabel && (
          <span className="mt-1 block text-sm text-zinc-600 tabular-nums">{defaultsLabel}</span>
        )}
      </span>
      <span
        className={cn(
          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
          isSelected ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 bg-white text-transparent',
        )}
        aria-hidden="true"
      >
        <Check className="h-3 w-3" strokeWidth={3} />
      </span>
    </button>
  )
}

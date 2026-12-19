import { useId, useRef } from 'react'
import type { MeasurementSystem } from '../../types/project'
import type { PropertyConfig, PropertyTypeId } from '../../types/propertyType'
import { PROPERTY_TYPES_LIST } from '../../data/propertyTypes'
import { formatStudSpacing } from '../../utils/units'
import { cn } from '../../lib/cn'
import { PropertyTypeCard } from './PropertyTypeCard'

export interface PropertyTypeSelectorProps {
  selectedType: PropertyTypeId
  onSelectType: (id: PropertyTypeId) => void
  /** Units used to describe each type's default stud spacing. */
  measurementSystem?: MeasurementSystem
  /** Visible label for the group. */
  label?: string
  description?: string
  className?: string
  /**
   * Kept so existing callers compile. The estimate does not use these extra
   * per-type options, so the selector no longer asks for them.
   */
  config?: PropertyConfig
  propertyConfig?: PropertyConfig
  onConfigChange?: (config: PropertyConfig) => void
  onChangeConfig?: (config: PropertyConfig) => void
}

/** Radio group for the kind of building. Choosing one applies framing defaults. */
export function PropertyTypeSelector({
  selectedType,
  onSelectType,
  measurementSystem = 'imperial',
  label = 'What are you building?',
  description = 'This sets starting values for wall thickness, stud spacing and top plate. You can change any of them afterwards.',
  className,
}: PropertyTypeSelectorProps) {
  const labelId = useId()
  const descriptionId = useId()
  const groupRef = useRef<HTMLDivElement>(null)
  const ids = PROPERTY_TYPES_LIST.map((p) => p.id)

  // Arrow keys move the selection, as in a native radio group.
  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const current = ids.indexOf(selectedType)
    let next = -1
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % ids.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (current - 1 + ids.length) % ids.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = ids.length - 1
    if (next < 0) return
    event.preventDefault()
    onSelectType(ids[next])
    groupRef.current
      ?.querySelector<HTMLButtonElement>(`[data-property-type="${ids[next]}"]`)
      ?.focus()
  }

  return (
    <div className={cn('space-y-3', className)}>
      <div>
        <h2 id={labelId} className="text-base font-semibold text-zinc-900">
          {label}
        </h2>
        {description && (
          <p id={descriptionId} className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600">
            {description}
          </p>
        )}
      </div>
      <div
        ref={groupRef}
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={description ? descriptionId : undefined}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
      >
        {PROPERTY_TYPES_LIST.map((type) => (
          <PropertyTypeCard
            key={type.id}
            config={type}
            isSelected={selectedType === type.id}
            onSelect={onSelectType}
            tabIndex={selectedType === type.id ? 0 : -1}
            onKeyDown={handleKeyDown}
            defaultsLabel={`${type.defaultWallThickness.replace('x', '×')} walls, studs at ${formatStudSpacing(Number(type.defaultStudSpacing), measurementSystem)}`}
          />
        ))}
      </div>
    </div>
  )
}

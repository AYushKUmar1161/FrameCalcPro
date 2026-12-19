import { useEffect, useId, useState } from 'react'
import type { FramingSettings, MeasurementSystem } from '../../types/project'
import {
  BLOCKING_TYPE_OPTIONS,
  CORNER_TYPE_OPTIONS,
  DEFAULT_FRAMING_SETTINGS,
  MM_PER_INCH,
  WASTE_OPTIONS,
} from '../../data/constants'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { formatBoardLength, formatStudSpacing } from '../../utils/units'
import {
  MAX_STUD_SPACING_IN,
  MIN_STUD_SPACING_IN,
  parseDecimalInput,
  validateStudSpacing,
  validateWastePercent,
} from '../../utils/validation'

const BOARD_LENGTHS_FT = [8, 10, 12, 14, 16]
const MAX_EXTRA_STUDS = 10000

type DraftKey = 'spacing' | 'waste' | 'extraStuds'

export interface FramingSettingsFieldsProps {
  settings: FramingSettings
  /** Called only with complete, valid settings. */
  onChange: (settings: FramingSettings) => void
  measurementSystem: MeasurementSystem
  /** Called when a typed value becomes invalid or valid again. */
  onInvalidChange?: (invalid: boolean) => void
  /** Hide the less common options (corners, blocking, extra studs, board length). */
  compact?: boolean
}

/**
 * The framing options of a project. Typed values that are not valid are kept
 * on screen with a message and never passed to `onChange`.
 */
export function FramingSettingsFields({
  settings,
  onChange,
  measurementSystem: system,
  onInvalidChange,
  compact = false,
}: FramingSettingsFieldsProps) {
  const sheathingId = useId()
  const metric = system === 'metric'
  const [drafts, setDrafts] = useState<Partial<Record<DraftKey, string>>>({})
  const [customWaste, setCustomWaste] = useState(
    () => !WASTE_OPTIONS.some((o) => o.value === settings.wastePercent),
  )

  // Custom spacing is typed in the project's small unit and stored in inches.
  const spacingToText = (inches: number) =>
    metric ? String(Math.round(inches * MM_PER_INCH)) : String(inches)
  const minSpacing = metric ? Math.round(MIN_STUD_SPACING_IN * MM_PER_INCH) : MIN_STUD_SPACING_IN
  const maxSpacing = metric ? Math.round(MAX_STUD_SPACING_IN * MM_PER_INCH) : MAX_STUD_SPACING_IN
  const spacingUnit = metric ? 'mm' : 'in'

  const check = (key: DraftKey, text: string): { value: number; error?: string } => {
    const value = parseDecimalInput(text)
    if (key === 'spacing') {
      if (Number.isNaN(value)) return { value, error: 'Spacing must be a number.' }
      const inches = metric ? value / MM_PER_INCH : value
      // Compare in the typed unit so the limits in the message are the ones enforced.
      if (value < minSpacing || value > maxSpacing) {
        return { value: inches, error: `Spacing must be between ${minSpacing} and ${maxSpacing} ${spacingUnit}.` }
      }
      return { value: Math.min(Math.max(inches, MIN_STUD_SPACING_IN), MAX_STUD_SPACING_IN) }
    }
    if (key === 'waste') {
      const result = validateWastePercent(value)
      return result.valid ? { value } : { value, error: result.message }
    }
    if (Number.isNaN(value) || !Number.isInteger(value) || value < 0) {
      return { value, error: 'Enter a whole number, 0 or more.' }
    }
    if (value > MAX_EXTRA_STUDS) return { value, error: `Enter ${MAX_EXTRA_STUDS} or fewer.` }
    return { value }
  }

  const errorOf = (key: DraftKey) => (drafts[key] === undefined ? undefined : check(key, drafts[key]).error)
  const spacingError = settings.studSpacing === 'custom' ? errorOf('spacing') : undefined
  const wasteError = customWaste ? errorOf('waste') : undefined
  const extraError = compact ? undefined : errorOf('extraStuds')
  const invalid = Boolean(spacingError || wasteError || extraError)

  useEffect(() => {
    onInvalidChange?.(invalid)
  }, [invalid, onInvalidChange])

  const type = (key: DraftKey, text: string, apply: (value: number) => FramingSettings) => {
    setDrafts((d) => ({ ...d, [key]: text }))
    const result = check(key, text)
    if (!result.error) onChange(apply(result.value))
  }

  const settle = (key: DraftKey) => {
    const draft = drafts[key]
    if (draft === undefined || check(key, draft).error) return
    setDrafts((d) => {
      const next = { ...d }
      delete next[key]
      return next
    })
  }

  const spacingOptions = [
    ...[12, 16, 24].map((inches) => ({
      value: String(inches),
      label: metric
        ? `${formatStudSpacing(inches, system)} (${inches} in)`
        : `${inches} in on centre`,
    })),
    { value: 'custom', label: 'Custom spacing' },
  ]

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Stud spacing"
          value={settings.studSpacing}
          onChange={(e) => {
            const studSpacing = e.target.value as FramingSettings['studSpacing']
            setDrafts((d) => ({ ...d, spacing: undefined }))
            onChange({
              ...settings,
              studSpacing,
              customStudSpacing:
                studSpacing === 'custom' && !validateStudSpacing(settings.customStudSpacing).valid
                  ? DEFAULT_FRAMING_SETTINGS.customStudSpacing
                  : settings.customStudSpacing,
            })
          }}
          options={spacingOptions}
          hint="Measured centre to centre."
        />
        {settings.studSpacing === 'custom' && (
          <Input
            label={`Custom spacing (${spacingUnit})`}
            name="custom-stud-spacing"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            value={drafts.spacing ?? spacingToText(settings.customStudSpacing)}
            onChange={(e) => type('spacing', e.target.value, (v) => ({ ...settings, customStudSpacing: v }))}
            onBlur={() => settle('spacing')}
            error={spacingError}
            hint={`Between ${minSpacing} and ${maxSpacing} ${spacingUnit}.`}
            rightElement={spacingUnit}
          />
        )}
        <Select
          label="Wall thickness"
          value={settings.wallThickness}
          onChange={(e) => onChange({ ...settings, wallThickness: e.target.value as FramingSettings['wallThickness'] })}
          options={[
            { value: '2x4', label: '2×4 studs and plates' },
            { value: '2x6', label: '2×6 studs and plates' },
            // Offered only for projects that already use it; it is priced as 2×4.
            ...(settings.wallThickness === 'custom' ? [{ value: 'custom', label: 'Custom (priced as 2×4)' }] : []),
          ]}
          hint="Decides which stud and plate prices are used."
        />
        <Select
          label="Top plate"
          value={settings.topPlate}
          onChange={(e) => onChange({ ...settings, topPlate: e.target.value as FramingSettings['topPlate'] })}
          options={[
            { value: 'double', label: 'Double top plate' },
            { value: 'single', label: 'Single top plate' },
          ]}
        />
        <Select
          label="Waste allowance"
          value={customWaste ? 'custom' : String(settings.wastePercent)}
          onChange={(e) => {
            setDrafts((d) => ({ ...d, waste: undefined }))
            if (e.target.value === 'custom') {
              setCustomWaste(true)
            } else {
              setCustomWaste(false)
              onChange({ ...settings, wastePercent: Number(e.target.value) })
            }
          }}
          options={[
            ...WASTE_OPTIONS.map((o) => ({ value: String(o.value), label: o.label })),
            { value: 'custom', label: 'Custom percentage' },
          ]}
          hint="Added to every quantity to cover offcuts and damage."
        />
        {customWaste && (
          <Input
            label="Custom waste (%)"
            name="custom-waste"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            value={drafts.waste ?? String(settings.wastePercent)}
            onChange={(e) => type('waste', e.target.value, (v) => ({ ...settings, wastePercent: v }))}
            onBlur={() => settle('waste')}
            error={wasteError}
            hint="Between 0 and 100."
            rightElement="%"
          />
        )}
        {!compact && (
          <>
            <Select
              label="Plate and blocking board length"
              value={String(settings.boardLength)}
              onChange={(e) => onChange({ ...settings, boardLength: Number(e.target.value) })}
              options={[
                ...BOARD_LENGTHS_FT.map((feet) => ({
                  value: String(feet),
                  label: metric ? `${formatBoardLength(feet, system)} (${feet} ft)` : `${feet} ft`,
                })),
                ...(BOARD_LENGTHS_FT.includes(settings.boardLength)
                  ? []
                  : [{ value: String(settings.boardLength), label: formatBoardLength(settings.boardLength, system) }]),
              ]}
              hint="The stock length you buy plates and blocking in."
            />
            <Select
              label="Corners"
              value={settings.cornerType ?? '3-stud'}
              onChange={(e) => onChange({ ...settings, cornerType: e.target.value as FramingSettings['cornerType'] })}
              options={CORNER_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
            <Select
              label="Blocking"
              value={settings.blockingType ?? 'mid-height'}
              onChange={(e) => onChange({ ...settings, blockingType: e.target.value as FramingSettings['blockingType'] })}
              options={BLOCKING_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
            <Input
              label="Extra studs"
              name="extra-studs"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="done"
              value={drafts.extraStuds ?? String(settings.additionalStuds ?? 0)}
              onChange={(e) => type('extraStuds', e.target.value, (v) => ({ ...settings, additionalStuds: v }))}
              onBlur={() => settle('extraStuds')}
              error={extraError}
              hint="Added on top of the calculated count, for partition intersections and backing."
            />
          </>
        )}
      </div>

      <div className="space-y-3 border-t border-zinc-100 pt-4">
        <label htmlFor={sheathingId} className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            id={sheathingId}
            type="checkbox"
            checked={settings.includeSheathing}
            onChange={(e) => onChange({ ...settings, includeSheathing: e.target.checked })}
            className="h-5 w-5 shrink-0 rounded border-zinc-400 accent-zinc-900"
          />
          <span className="text-sm font-medium text-zinc-900">
            Include wall sheathing (4×8 sheets) in the estimate
          </span>
        </label>
        {settings.includeSheathing && (
          <div className="sm:max-w-xs">
            <Select
              label="Sheathing material"
              value={settings.sheathingType ?? 'osb'}
              onChange={(e) => onChange({ ...settings, sheathingType: e.target.value as FramingSettings['sheathingType'] })}
              options={[
                { value: 'osb', label: 'OSB' },
                { value: 'plywood', label: 'Plywood' },
              ]}
            />
          </div>
        )}
      </div>
    </div>
  )
}

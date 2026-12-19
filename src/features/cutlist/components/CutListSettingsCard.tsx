import { useState } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { INCHES_PER_FOOT, MM_PER_INCH } from '../../../data/constants'
import type { MeasurementSystem } from '../../../types/project'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Input } from '../../../components/ui/Input'
import { Select } from '../../../components/ui/Select'
import {
  formatCutLength,
  formatStockLength,
  inchesToSmallUnit,
  smallUnitLabel,
  smallUnitToInches,
} from '../lib/format'
import { currencySymbol } from '../lib/money'
import type { Objective } from '../lib/optimize'
import type { LumberSize } from '../lib/pieces'
import {
  MAX_BOARD_PRICE,
  MAX_INVENTORY_QUANTITY,
  MAX_INVENTORY_ROWS,
  MAX_KERF_IN,
  MAX_REUSABLE_OFFCUT_IN,
  MAX_TRIM_IN,
  addInventoryRow,
  addStockRow,
  inventoryRowError,
  stockLengthError,
  type CutListSettings,
  type StockRow,
} from '../lib/plan'
import { NumberField } from './NumberField'

interface CutListSettingsCardProps {
  settings: CutListSettings
  /** Sizes this project actually uses, with their display labels. */
  sizes: { size: LumberSize; label: string }[]
  system: MeasurementSystem
  uncountedPieces: number
  isCustomised: boolean
  /** Starting price for a new stock length of this size. */
  suggestPrice: (size: LumberSize, lengthIn: number) => number
  onChange: (next: CutListSettings) => void
  onReset: () => void
}

const OBJECTIVES: { value: Objective; label: string; hint: string }[] = [
  { value: 'waste', label: 'Least waste', hint: 'Buy the least total length.' },
  { value: 'cost', label: 'Lowest cost', hint: 'Buy the cheapest mix of boards at the prices below.' },
]

function smallMax(inches: number, system: MeasurementSystem): number {
  return system === 'metric' ? Math.round(inches * MM_PER_INCH) : inches
}

/** Stock lengths are entered in feet or metres, the way a yard quotes them. */
function stockUnitToInches(value: number, system: MeasurementSystem): number {
  return system === 'metric' ? (value * 1000) / MM_PER_INCH : value * INCHES_PER_FOOT
}

interface AddStockFormProps {
  size: LumberSize
  label: string
  rows: StockRow[]
  system: MeasurementSystem
  onAdd: (lengthIn: number) => void
}

function AddStockForm({ size, label, rows, system, onAdd }: AddStockFormProps) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const unit = system === 'metric' ? 'm' : 'ft'
  const inputId = `cutlist-add-stock-${size}`

  const submit = () => {
    const value = Number(text.trim())
    const lengthIn = text.trim() === '' ? Number.NaN : stockUnitToInches(value, system)
    const problem = stockLengthError(rows, lengthIn)
    if (problem !== null) {
      setError(problem)
      return
    }
    onAdd(lengthIn)
    setText('')
    setError(null)
  }

  return (
    <form
      className="border-t border-zinc-200/80 bg-zinc-50/60 p-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <div className="flex items-start gap-2">
        <Input
          id={inputId}
          aria-label={`Add a ${label} stock length in ${unit === 'm' ? 'metres' : 'feet'}`}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          placeholder={`Other length (${unit})`}
          className="min-h-11 tabular-nums"
          value={text}
          error={error ?? undefined}
          onChange={(e) => {
            setText(e.target.value)
            setError(null)
          }}
        />
        <Button type="submit" variant="secondary" className="h-11 shrink-0">
          <Plus className="h-4 w-4" aria-hidden="true" /> Add
        </Button>
      </div>
    </form>
  )
}

interface AddInventoryFormProps {
  sizes: { size: LumberSize; label: string }[]
  system: MeasurementSystem
  full: boolean
  onAdd: (size: LumberSize, lengthIn: number, quantity: number) => void
}

function AddInventoryForm({ sizes, system, full, onAdd }: AddInventoryFormProps) {
  const [size, setSize] = useState<LumberSize>(sizes[0]?.size ?? '2x4')
  const [length, setLength] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [error, setError] = useState<string | null>(null)
  const unit = smallUnitLabel(system)
  const activeSize = sizes.some((s) => s.size === size) ? size : (sizes[0]?.size ?? size)

  const submit = () => {
    const lengthIn = length.trim() === '' ? Number.NaN : smallUnitToInches(Number(length), system)
    const qty = quantity.trim() === '' ? Number.NaN : Number(quantity)
    const problem = full
      ? `Up to ${MAX_INVENTORY_ROWS} different offcuts can be listed.`
      : inventoryRowError(lengthIn, qty)
    if (problem !== null) {
      setError(problem)
      return
    }
    onAdd(activeSize, lengthIn, qty)
    setLength('')
    setQuantity('1')
    setError(null)
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_auto]">
        <div className="col-span-2 sm:col-span-1">
          <Select
            id="cutlist-inventory-size"
            label="Lumber size"
            className="min-h-11"
            options={sizes.map((s) => ({ value: s.size, label: s.label }))}
            value={activeSize}
            onChange={(e) => setSize(e.target.value as LumberSize)}
          />
        </div>
        <Input
          id="cutlist-inventory-length"
          label={`Length (${unit})`}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          className="min-h-11 tabular-nums"
          value={length}
          aria-invalid={error !== null}
          aria-describedby={error !== null ? 'cutlist-inventory-error' : undefined}
          onChange={(e) => {
            setLength(e.target.value)
            setError(null)
          }}
        />
        <Input
          id="cutlist-inventory-quantity"
          label="Quantity"
          type="number"
          inputMode="numeric"
          min="1"
          max={MAX_INVENTORY_QUANTITY}
          step="1"
          className="min-h-11 tabular-nums"
          value={quantity}
          onChange={(e) => {
            setQuantity(e.target.value)
            setError(null)
          }}
        />
        <Button type="submit" variant="secondary" className="col-span-2 h-11 sm:col-span-1">
          <Plus className="h-4 w-4" aria-hidden="true" /> Add offcut
        </Button>
      </div>
      {error !== null && (
        <p id="cutlist-inventory-error" role="alert" className="mt-2 text-sm font-medium text-rose-700">
          {error}
        </p>
      )}
    </form>
  )
}

export function CutListSettingsCard({
  settings,
  sizes,
  system,
  uncountedPieces,
  isCustomised,
  suggestPrice,
  onChange,
  onReset,
}: CutListSettingsCardProps) {
  const unit = smallUnitLabel(system)
  const smallStep = system === 'metric' ? '0.5' : '0.0625'
  const symbol = currencySymbol()
  const labelOf = (size: LumberSize): string => sizes.find((s) => s.size === size)?.label ?? size

  const setSmall = (key: 'kerfIn' | 'trimIn' | 'minReusableOffcutIn', value: number) => {
    onChange({ ...settings, [key]: smallUnitToInches(value, system) })
  }

  const setRows = (size: LumberSize, rows: StockRow[]) => {
    onChange({ ...settings, stock: { ...settings.stock, [size]: rows } })
  }

  const setRow = (size: LumberSize, index: number, patch: Partial<StockRow>) => {
    setRows(
      size,
      settings.stock[size].map((row, i) => (i === index ? { ...row, ...patch } : row)),
    )
  }

  const activeObjective = OBJECTIVES.find((o) => o.value === settings.objective) ?? OBJECTIVES[0]

  return (
    <Card
      title="Optimizer settings"
      description="Changes recompute the plan immediately and are remembered for this project on this device."
      action={
        <Button
          variant="secondary"
          className="h-11 sm:h-9"
          onClick={onReset}
          disabled={!isCustomised}
          aria-label="Reset optimizer settings to the project defaults"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset
        </Button>
      }
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <fieldset className="sm:col-span-2 lg:col-span-1">
            <legend className="block text-xs font-medium uppercase tracking-wider text-zinc-600">
              Objective
            </legend>
            <div className="mt-1.5 inline-flex items-center gap-1 rounded-xl bg-zinc-100/90 p-1">
              {OBJECTIVES.map((option) => (
                <label key={option.value} className="relative cursor-pointer">
                  <input
                    type="radio"
                    name="cutlist-objective"
                    className="peer sr-only"
                    checked={settings.objective === option.value}
                    onChange={() => onChange({ ...settings, objective: option.value })}
                  />
                  <span className="flex min-h-9 items-center rounded-lg px-3 text-sm font-medium text-zinc-600 transition-colors select-none hover:text-zinc-900 peer-checked:bg-white peer-checked:font-semibold peer-checked:text-zinc-900 peer-checked:shadow-2xs peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500">
                    {option.label}
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-zinc-500">{activeObjective.hint}</p>
          </fieldset>
          <NumberField
            id="cutlist-kerf"
            label={`Saw kerf (${unit})`}
            step={smallStep}
            max={smallMax(MAX_KERF_IN, system)}
            value={inchesToSmallUnit(settings.kerfIn, system)}
            onCommit={(value) => setSmall('kerfIn', value)}
            hint="Lost at every cut."
          />
          <NumberField
            id="cutlist-trim"
            label={`End trim per board (${unit})`}
            step={smallStep}
            max={smallMax(MAX_TRIM_IN, system)}
            value={inchesToSmallUnit(settings.trimIn, system)}
            onCommit={(value) => setSmall('trimIn', value)}
            hint="Squaring cut taken off each board."
          />
          <NumberField
            id="cutlist-min-offcut"
            label={`Reusable offcut from (${unit})`}
            step={system === 'metric' ? '10' : '1'}
            max={smallMax(MAX_REUSABLE_OFFCUT_IN, system)}
            value={inchesToSmallUnit(settings.minReusableOffcutIn, system)}
            onCommit={(value) => setSmall('minReusableOffcutIn', value)}
            hint="Shorter offcuts count as scrap."
          />
        </div>

        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-zinc-200/80 bg-zinc-50/60 p-3">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-zinc-300 accent-brand-600"
            checked={settings.includeUncounted}
            onChange={(e) => onChange({ ...settings, includeUncounted: e.target.checked })}
          />
          <span className="text-sm text-zinc-700">
            <span className="font-medium text-zinc-900">Include framing pieces the estimate does not count</span>
            <span className="mt-0.5 block text-xs text-zinc-600">
              Window sills, cripples under sills and cripples over door headers.
              {settings.includeUncounted
                ? ` Currently ${uncountedPieces} piece${uncountedPieces !== 1 ? 's' : ''}.`
                : ' Currently left out, so the cut list covers exactly what the estimate counts.'}
            </span>
          </span>
        </label>

        <section aria-labelledby="cutlist-stock-heading">
          <h4 id="cutlist-stock-heading" className="text-xs font-medium uppercase tracking-wider text-zinc-600">
            Stock lengths and prices
          </h4>
          <p className="mt-1 text-sm text-zinc-600">
            Untick lengths your yard does not carry and add any it sells that are not listed. Prices start
            from this project&apos;s material prices, scaled by board length; edit them to match the yard.
          </p>
          <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sizes.map(({ size, label }) => (
              <div key={size} className="overflow-hidden rounded-lg border border-zinc-200/80">
                <h5 className="border-b border-zinc-200/80 bg-zinc-50/80 px-3 py-2 text-sm font-semibold text-zinc-900">
                  {label}
                </h5>
                <ul className="divide-y divide-zinc-100" aria-label={`${label} stock lengths`}>
                  {settings.stock[size].map((row, index) => {
                    const lengthLabel = formatStockLength(row.lengthIn, system)
                    const checkboxId = `cutlist-stock-${size}-${index}`
                    return (
                      <li key={row.lengthIn} className="flex items-start gap-2 py-1.5 pr-2 pl-3">
                        <label
                          htmlFor={checkboxId}
                          className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3"
                        >
                          <input
                            id={checkboxId}
                            type="checkbox"
                            className="h-5 w-5 shrink-0 cursor-pointer rounded border-zinc-300 accent-brand-600"
                            checked={row.enabled}
                            onChange={(e) => setRow(size, index, { enabled: e.target.checked })}
                            aria-label={`Use ${lengthLabel} ${label} boards`}
                          />
                          <span className="text-sm font-medium text-zinc-800 tabular-nums">{lengthLabel}</span>
                          {row.custom && (
                            <span className="rounded border border-zinc-300 px-1.5 text-xs text-zinc-600">added</span>
                          )}
                        </label>
                        <div className="relative w-32 shrink-0">
                          <span
                            className="pointer-events-none absolute top-[1.375rem] left-2.5 z-10 -translate-y-1/2 text-xs text-zinc-500"
                            aria-hidden="true"
                          >
                            {symbol}
                          </span>
                          <NumberField
                            id={`cutlist-price-${size}-${index}`}
                            ariaLabel={`Price of one ${lengthLabel} ${label} board`}
                            step="0.01"
                            max={MAX_BOARD_PRICE}
                            className="pl-7 text-right"
                            value={row.price}
                            disabled={!row.enabled}
                            onCommit={(price) => setRow(size, index, { price })}
                          />
                        </div>
                        {row.custom ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-11 w-11 shrink-0 text-zinc-500 hover:text-rose-700"
                            aria-label={`Remove the ${lengthLabel} ${label} stock length`}
                            onClick={() =>
                              setRows(
                                size,
                                settings.stock[size].filter((_, i) => i !== index),
                              )
                            }
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        ) : (
                          <span className="w-11 shrink-0" aria-hidden="true" />
                        )}
                      </li>
                    )
                  })}
                </ul>
                <AddStockForm
                  size={size}
                  label={label}
                  rows={settings.stock[size]}
                  system={system}
                  onAdd={(lengthIn) =>
                    setRows(size, addStockRow(settings.stock[size], lengthIn, suggestPrice(size, lengthIn)))
                  }
                />
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="cutlist-inventory-heading">
          <h4 id="cutlist-inventory-heading" className="text-xs font-medium uppercase tracking-wider text-zinc-600">
            Offcuts on hand
          </h4>
          <p className="mt-1 text-sm text-zinc-600">
            Leftover boards you already have. The plan cuts from these first, at no cost, and only then
            buys stock. The end trim applies to them too.
          </p>
          {settings.inventory.length > 0 && (
            <ul className="mt-3 divide-y divide-zinc-100 rounded-lg border border-zinc-200/80" aria-label="Offcuts on hand">
              {settings.inventory.map((row, index) => {
                const name = `${labelOf(row.size)} ${formatCutLength(row.lengthIn, system)}`
                return (
                  <li key={`${row.size}-${row.lengthIn}`} className="flex items-start gap-3 py-1.5 pr-2 pl-3">
                    <span className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-2 text-sm text-zinc-800">
                      <span className="font-mono text-xs font-semibold text-zinc-900">{labelOf(row.size)}</span>
                      <span className="font-medium tabular-nums">{formatCutLength(row.lengthIn, system)}</span>
                    </span>
                    <div className="w-24 shrink-0">
                      <NumberField
                        id={`cutlist-inventory-qty-${index}`}
                        ariaLabel={`Quantity of ${name} offcuts`}
                        integer
                        min={1}
                        max={MAX_INVENTORY_QUANTITY}
                        className="text-right"
                        value={row.quantity}
                        onCommit={(quantity) =>
                          onChange({
                            ...settings,
                            inventory: settings.inventory.map((r, i) => (i === index ? { ...r, quantity } : r)),
                          })
                        }
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11 shrink-0 text-zinc-500 hover:text-rose-700"
                      aria-label={`Remove ${name} offcuts`}
                      onClick={() =>
                        onChange({ ...settings, inventory: settings.inventory.filter((_, i) => i !== index) })
                      }
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="mt-3">
            <AddInventoryForm
              sizes={sizes}
              system={system}
              full={settings.inventory.length >= MAX_INVENTORY_ROWS}
              onAdd={(size, lengthIn, quantity) =>
                onChange({ ...settings, inventory: addInventoryRow(settings.inventory, { size, lengthIn, quantity }) })
              }
            />
          </div>
        </section>
      </div>
    </Card>
  )
}

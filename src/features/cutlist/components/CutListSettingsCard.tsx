import { RotateCcw } from 'lucide-react'
import type { MeasurementSystem } from '../../../types/project'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Input } from '../../../components/ui/Input'
import {
  formatStockLength,
  inchesToSmallUnit,
  smallUnitLabel,
  smallUnitToInches,
} from '../lib/format'
import type { Objective } from '../lib/optimize'
import type { LumberSize } from '../lib/pieces'
import type { CutListSettings, StockRow } from '../lib/plan'

interface CutListSettingsCardProps {
  settings: CutListSettings
  /** Sizes this project actually uses, with their display labels. */
  sizes: { size: LumberSize; label: string }[]
  system: MeasurementSystem
  uncountedPieces: number
  isCustomised: boolean
  onChange: (next: CutListSettings) => void
  onReset: () => void
}

const OBJECTIVES: { value: Objective; label: string; hint: string }[] = [
  { value: 'waste', label: 'Least waste', hint: 'Buy the least total length.' },
  { value: 'cost', label: 'Lowest cost', hint: 'Buy the cheapest mix of boards at the prices below.' },
]

function parseNonNegative(value: string): number | null {
  const parsed = parseFloat(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

export function CutListSettingsCard({
  settings,
  sizes,
  system,
  uncountedPieces,
  isCustomised,
  onChange,
  onReset,
}: CutListSettingsCardProps) {
  const unit = smallUnitLabel(system)
  const smallStep = system === 'metric' ? '0.5' : '0.0625'

  const setSmall = (key: 'kerfIn' | 'trimIn' | 'minReusableOffcutIn', value: string) => {
    const parsed = parseNonNegative(value)
    if (parsed === null) return
    onChange({ ...settings, [key]: smallUnitToInches(parsed, system) })
  }

  const setRow = (size: LumberSize, index: number, patch: Partial<StockRow>) => {
    const rows = settings.stock[size].map((row, i) => (i === index ? { ...row, ...patch } : row))
    onChange({ ...settings, stock: { ...settings.stock, [size]: rows } })
  }

  const activeObjective = OBJECTIVES.find((o) => o.value === settings.objective) ?? OBJECTIVES[0]

  return (
    <Card
      title="Optimizer settings"
      description="Changes recompute the plan immediately and are remembered for this project."
      action={
        <Button variant="secondary" size="sm" onClick={onReset} disabled={!isCustomised}>
          <RotateCcw className="h-3.5 w-3.5" /> Reset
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
                  <span className="block rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors select-none hover:text-zinc-900 peer-checked:bg-white peer-checked:font-semibold peer-checked:text-zinc-900 peer-checked:shadow-2xs peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500">
                    {option.label}
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-zinc-500">{activeObjective.hint}</p>
          </fieldset>
          <Input
            id="cutlist-kerf"
            label={`Saw kerf (${unit})`}
            type="number"
            min="0"
            step={smallStep}
            inputMode="decimal"
            value={String(inchesToSmallUnit(settings.kerfIn, system))}
            onChange={(e) => setSmall('kerfIn', e.target.value)}
            hint="Lost at every cut."
          />
          <Input
            id="cutlist-trim"
            label={`End trim per board (${unit})`}
            type="number"
            min="0"
            step={smallStep}
            inputMode="decimal"
            value={String(inchesToSmallUnit(settings.trimIn, system))}
            onChange={(e) => setSmall('trimIn', e.target.value)}
            hint="Squaring cut taken off each board."
          />
          <Input
            id="cutlist-min-offcut"
            label={`Reusable offcut from (${unit})`}
            type="number"
            min="0"
            step={system === 'metric' ? '10' : '1'}
            inputMode="decimal"
            value={String(inchesToSmallUnit(settings.minReusableOffcutIn, system))}
            onChange={(e) => setSmall('minReusableOffcutIn', e.target.value)}
            hint="Shorter offcuts count as scrap."
          />
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-zinc-200/80 bg-zinc-50/60 p-3">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-zinc-300 accent-brand-600"
            checked={settings.includeUncounted}
            onChange={(e) => onChange({ ...settings, includeUncounted: e.target.checked })}
          />
          <span className="text-sm text-zinc-700">
            <span className="font-medium text-zinc-900">Include framing pieces the estimate does not count</span>
            <span className="mt-0.5 block text-xs text-zinc-500">
              Window sills, cripples under sills and cripples over door headers.
              {settings.includeUncounted
                ? ` Currently ${uncountedPieces} piece${uncountedPieces !== 1 ? 's' : ''}.`
                : ' Currently left out, so the cut list covers exactly what the estimate counts.'}
            </span>
          </span>
        </label>

        <div>
          <h4 className="text-xs font-medium uppercase tracking-wider text-zinc-600">
            Stock lengths and prices
          </h4>
          <p className="mt-1 text-xs text-zinc-500">
            Untick lengths your yard does not carry. Prices start from this project&apos;s material prices,
            scaled per foot of board; edit them to match the yard&apos;s price for each length.
          </p>
          <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sizes.map(({ size, label }) => (
              <div key={size} className="overflow-hidden rounded-lg border border-zinc-200/80">
                <table className="w-full text-sm">
                  <caption className="border-b border-zinc-200/80 bg-zinc-50/80 px-3 py-2 text-left text-xs font-semibold text-zinc-900">
                    {label}
                  </caption>
                  <thead className="sr-only">
                    <tr>
                      <th scope="col">Use</th>
                      <th scope="col">Stock length</th>
                      <th scope="col">Price per board</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {settings.stock[size].map((row, index) => {
                      const lengthLabel = formatStockLength(row.lengthIn, system)
                      const checkboxId = `cutlist-stock-${size}-${index}`
                      return (
                        <tr key={row.lengthIn}>
                          <td className="w-9 py-1.5 pl-3">
                            <input
                              id={checkboxId}
                              type="checkbox"
                              className="h-4 w-4 cursor-pointer rounded border-zinc-300 align-middle accent-brand-600"
                              checked={row.enabled}
                              onChange={(e) => setRow(size, index, { enabled: e.target.checked })}
                              aria-label={`Use ${lengthLabel} ${label} boards`}
                            />
                          </td>
                          <th scope="row" className="py-1.5 pr-2 text-left font-medium text-zinc-800">
                            <label htmlFor={checkboxId} className="cursor-pointer tabular-nums">
                              {lengthLabel}
                            </label>
                          </th>
                          <td className="w-32 py-1.5 pr-3">
                            <div className="relative">
                              <span className="pointer-events-none absolute left-2.5 top-1/2 z-10 -translate-y-1/2 text-xs text-zinc-400">
                                ₹
                              </span>
                              <Input
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                className="py-1.5 pl-6 text-right tabular-nums"
                                value={String(row.price)}
                                disabled={!row.enabled}
                                onChange={(e) => {
                                  const parsed = parseNonNegative(e.target.value)
                                  if (parsed !== null) setRow(size, index, { price: parsed })
                                }}
                                aria-label={`Price of one ${lengthLabel} ${label} board`}
                              />
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Card>
  )
}

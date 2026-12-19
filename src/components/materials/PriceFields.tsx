import { useState } from 'react'
import type { MaterialPrices, MeasurementSystem } from '../../types/project'
import { DEFAULT_STUD_LENGTH_FT } from '../../data/constants'
import { Card } from '../ui/Card'
import { Input } from '../ui/Input'
import { getCurrencySymbol } from '../../utils/currency'
import { formatBoardLength } from '../../utils/units'
import { validateMoneyInput } from '../../utils/validation'

type PriceKey = keyof MaterialPrices

interface PriceField {
  key: PriceKey
  label: string
  /** What one unit of this price buys. */
  per: string
}

export interface PriceFieldsProps {
  prices: MaterialPrices
  /** Called only with a complete set of valid prices. */
  onChange: (prices: MaterialPrices) => void
  measurementSystem: MeasurementSystem
  /** Plate and blocking stock length, in feet. */
  boardLength: number
  /** Heading level for the group titles. */
  titleAs?: 'h2' | 'h3'
}

/**
 * Every material price of a project, grouped. A value that is not a valid
 * price stays on screen with a message; the last valid price stays in use.
 */
export function PriceFields({
  prices,
  onChange,
  measurementSystem: system,
  boardLength,
  titleAs = 'h2',
}: PriceFieldsProps) {
  // Text being typed, per field. A field leaves this map once its value is saved.
  const [drafts, setDrafts] = useState<Partial<Record<PriceKey, string>>>({})
  const symbol = getCurrencySymbol()
  const stud = `per ${formatBoardLength(DEFAULT_STUD_LENGTH_FT, system)} stud`
  const board = `per ${formatBoardLength(boardLength, system)} board`
  const headerBoard = `per ${formatBoardLength(DEFAULT_STUD_LENGTH_FT, system)} board`

  const groups: { title: string; description?: string; fields: PriceField[] }[] = [
    {
      title: 'Studs',
      fields: [
        { key: 'stud2x4', label: '2×4 stud', per: stud },
        { key: 'stud2x6', label: '2×6 stud', per: stud },
      ],
    },
    {
      title: 'Plates',
      description: 'Plate stock is bought at the board length set in the framing settings.',
      fields: [
        { key: 'plate2x4', label: '2×4 plate', per: board },
        { key: 'plate2x6', label: '2×6 plate', per: board },
      ],
    },
    {
      title: 'Headers',
      description: 'Header lumber is counted in boards, two pieces per opening.',
      fields: [
        { key: 'header2x4', label: '2×4 header lumber', per: headerBoard },
        { key: 'header2x6', label: '2×6 header lumber', per: headerBoard },
        { key: 'header2x8', label: '2×8 header lumber', per: headerBoard },
        { key: 'header2x10', label: '2×10 header lumber', per: headerBoard },
        { key: 'header2x12', label: '2×12 header lumber', per: headerBoard },
        { key: 'headerLvl', label: 'LVL header', per: headerBoard },
      ],
    },
    {
      title: 'Sheathing',
      fields: [
        { key: 'osb4x8', label: 'OSB sheet, 4×8', per: 'per sheet' },
        { key: 'plywood4x8', label: 'Plywood sheet, 4×8', per: 'per sheet' },
      ],
    },
    {
      title: 'Blocking, fasteners and hardware',
      fields: [
        { key: 'blocking', label: 'Blocking lumber', per: board },
        { key: 'fasteners', label: 'Nails and screws', per: 'per lb (about 0.45 kg)' },
        { key: 'miscHardware', label: 'Misc hardware allowance', per: 'one flat amount per project' },
      ],
    },
  ]

  const errorOf = (key: PriceKey): string | undefined => {
    const draft = drafts[key]
    if (draft === undefined) return undefined
    const result = validateMoneyInput(draft)
    return result.valid ? undefined : `${result.message} The last valid price is still in use.`
  }

  const handleChange = (key: PriceKey, text: string) => {
    setDrafts((d) => ({ ...d, [key]: text }))
    const result = validateMoneyInput(text)
    if (result.valid && result.value !== prices[key]) onChange({ ...prices, [key]: result.value })
  }

  const handleBlur = (key: PriceKey) => {
    const draft = drafts[key]
    if (draft === undefined || !validateMoneyInput(draft).valid) return
    setDrafts((d) => {
      const next = { ...d }
      delete next[key]
      return next
    })
  }

  return (
    <form onSubmit={(e) => e.preventDefault()} noValidate className="space-y-4 sm:space-y-6">
      {groups.map((group) => (
        <Card key={group.title} title={group.title} titleAs={titleAs} description={group.description}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {group.fields.map(({ key, label, per }) => (
              <Input
                key={key}
                label={label}
                name={`price-${key}`}
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="done"
                value={drafts[key] ?? String(prices[key])}
                onChange={(e) => handleChange(key, e.target.value)}
                onBlur={() => handleBlur(key)}
                error={errorOf(key)}
                hint={`${symbol} ${per}`}
                leftIcon={
                  <span className="text-sm font-medium text-zinc-600" aria-hidden="true">
                    {symbol}
                  </span>
                }
              />
            ))}
          </div>
        </Card>
      ))}
    </form>
  )
}

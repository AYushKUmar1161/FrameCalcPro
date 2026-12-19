import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { getDefaultMaterialPrices } from '../data/defaultPrices'
import { DEFAULT_STUD_LENGTH_FT } from '../data/constants'
import { getCurrency, getCurrencySymbol } from '../utils/currency'
import { formatBoardLength } from '../utils/units'
import { validateMoneyInput } from '../utils/validation'
import type { MaterialPrices } from '../types/project'

type PriceKey = keyof MaterialPrices

interface PriceField {
  key: PriceKey
  label: string
  /** What one unit of this price buys. */
  per: string
}

export function MaterialsPage() {
  const { activeProject, saveProject } = useProjectContext()
  const { showToast } = useToast()
  // Text being typed, per field. A field leaves this map once its value is saved.
  const [drafts, setDrafts] = useState<Partial<Record<PriceKey, string>>>({})
  const [confirmReset, setConfirmReset] = useState(false)

  // ProjectLayout only renders this page once the project is loaded.
  if (!activeProject) return null

  const system = activeProject.measurementSystem
  const currency = getCurrency()
  const symbol = getCurrencySymbol()
  const stud = `per ${formatBoardLength(DEFAULT_STUD_LENGTH_FT, system)} stud`
  const board = `per ${formatBoardLength(activeProject.settings.boardLength, system)} board`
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
      description: 'Plate stock is bought at the board length set in Settings.',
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
    if (result.valid && result.value !== activeProject.materialPrices[key]) {
      saveProject({
        ...activeProject,
        materialPrices: { ...activeProject.materialPrices, [key]: result.value },
      })
    }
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

  const handleReset = () => {
    saveProject({ ...activeProject, materialPrices: getDefaultMaterialPrices() })
    setDrafts({})
    setConfirmReset(false)
    showToast('Prices reset to the starting values.', 'success')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Prices"
        description={`Enter what your supplier charges, in ${currency}. Prices are saved with this project as you type and the estimate updates straight away.`}
        actions={
          <Button variant="secondary" onClick={() => setConfirmReset(true)}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset prices
          </Button>
        }
      />

      <form onSubmit={(e) => e.preventDefault()} noValidate className="space-y-4 sm:space-y-6">
        {groups.map((group) => (
          <Card key={group.title} title={group.title} description={group.description}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {group.fields.map(({ key, label, per }) => (
                <Input
                  key={key}
                  label={label}
                  name={`price-${key}`}
                  inputMode="decimal"
                  autoComplete="off"
                  enterKeyHint="done"
                  value={drafts[key] ?? String(activeProject.materialPrices[key])}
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

      <p className="text-sm leading-relaxed text-zinc-600">
        The starting prices are placeholders, not quotes. The workspace currency only changes the
        symbol shown; amounts are never converted.
      </p>

      <ConfirmDialog
        open={confirmReset}
        title="Reset all prices?"
        confirmLabel="Reset prices"
        onCancel={() => setConfirmReset(false)}
        onConfirm={handleReset}
      >
        <p>
          Every price in{' '}
          <strong className="font-semibold text-zinc-900 break-words">{activeProject.name}</strong>{' '}
          will go back to its starting value. Prices you edited on individual estimate lines are
          not affected. This cannot be undone.
        </p>
      </ConfirmDialog>
    </div>
  )
}

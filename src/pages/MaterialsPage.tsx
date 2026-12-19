import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { Button } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { PageHeader } from '../components/ui/PageHeader'
import { PriceFields } from '../components/materials/PriceFields'
import { getDefaultMaterialPrices } from '../data/defaultPrices'
import { getCurrency } from '../utils/currency'

export function MaterialsPage() {
  const { activeProject, saveProject } = useProjectContext()
  const { showToast } = useToast()
  const [confirmReset, setConfirmReset] = useState(false)
  // Bumped on reset so half-typed values are thrown away with the old prices.
  const [resetCount, setResetCount] = useState(0)

  // ProjectLayout only renders this page once the project is loaded.
  if (!activeProject) return null

  const handleReset = () => {
    saveProject({ ...activeProject, materialPrices: getDefaultMaterialPrices() })
    setResetCount((n) => n + 1)
    setConfirmReset(false)
    showToast('Prices reset to the starting values.', 'success')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Prices"
        description={`Enter what your supplier charges, in ${getCurrency()}. Prices are saved with this project as you type and the estimate updates straight away.`}
        actions={
          <Button variant="secondary" onClick={() => setConfirmReset(true)}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset prices
          </Button>
        }
      />

      <PriceFields
        key={`${activeProject.id}-${resetCount}`}
        prices={activeProject.materialPrices}
        onChange={(materialPrices) => saveProject({ ...activeProject, materialPrices })}
        measurementSystem={activeProject.measurementSystem}
        boardLength={activeProject.settings.boardLength}
      />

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

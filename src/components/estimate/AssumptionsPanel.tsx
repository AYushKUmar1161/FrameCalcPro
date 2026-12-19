import type { CalculationAssumptions } from '../../types/estimate'
import { DISCLAIMER } from '../../data/constants'
import { Card } from '../ui/Card'

interface AssumptionsPanelProps {
  assumptions: CalculationAssumptions
}

export function AssumptionsPanel({ assumptions }: AssumptionsPanelProps) {
  const items = [
    { label: 'Stud spacing', value: assumptions.studSpacing },
    { label: 'Wall thickness', value: assumptions.wallThickness },
    { label: 'Top plate', value: assumptions.topPlate },
    { label: 'Waste allowance', value: assumptions.wastePercent },
    { label: 'Stud length', value: assumptions.standardStudLength },
    { label: 'Board length', value: assumptions.standardBoardLength },
    { label: 'Sheathing sheet size', value: assumptions.sheathingSheetSize },
    { label: 'Headers', value: assumptions.headerConstruction },
    { label: 'Rough opening allowance', value: assumptions.roughOpeningAllowance },
    { label: 'Corners', value: assumptions.cornerFraming },
    { label: 'Blocking', value: assumptions.blocking },
    { label: 'Fasteners', value: assumptions.fastenerEstimation },
    { label: 'Stud count formula', value: assumptions.baseStudFormula },
  ]

  return (
    <Card
      title="Assumptions"
      description="How the quantities above were calculated. Change them in the project's Settings."
    >
      <dl className="grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
        {items.map(({ label, value }) => (
          <div key={label} className="print-avoid-break min-w-0">
            <dt className="text-sm font-medium text-zinc-600">{label}</dt>
            <dd className="mt-0.5 text-sm text-zinc-900 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 border-t border-zinc-100 pt-4 text-sm leading-relaxed text-zinc-600">
        {DISCLAIMER}
      </p>
    </Card>
  )
}

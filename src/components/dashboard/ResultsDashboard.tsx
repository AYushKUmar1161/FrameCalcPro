import type { FramingEstimate } from '../../types/estimate'
import type { Project } from '../../types/project'
import { formatCurrency, formatNumber } from '../../utils/calculations'
import { formatLinear, getAreaUnitLabel, getLinearUnitLabel, sqFeetToDisplayArea } from '../../utils/units'
import { countLabel, studSpacingLabel } from '../../utils/projectDisplay'
import { StatTile } from '../ui/StatTile'
import { cn } from '../../lib/cn'

interface ResultsDashboardProps {
  project: Project
  estimate: FramingEstimate
  className?: string
}

/** The headline quantities of an estimate, each with its unit. */
export function ResultsDashboard({ project, estimate, className }: ResultsDashboardProps) {
  const { geometry, studBreakdown, plateBreakdown, headerBreakdowns, sheathing, blocking } = estimate
  const system = project.measurementSystem
  const lengthUnit = getLinearUnitLabel(system)
  const areaUnit = getAreaUnitLabel(system)
  const waste = project.settings.wastePercent

  const headerCount = headerBreakdowns.reduce((sum, h) => sum + h.quantity, 0)
  const headerFeet = headerBreakdowns.reduce((sum, h) => sum + h.linearFeet, 0)

  return (
    <section aria-label="Estimate summary" className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4', className)}>
      <StatTile
        emphasis
        label="Estimated material cost"
        value={formatCurrency(estimate.estimatedTotal)}
        detail={`${formatCurrency(estimate.subtotal)} materials + ${formatCurrency(estimate.miscHardware)} misc hardware`}
      />
      <StatTile
        label="Studs to order"
        value={`${formatNumber(studBreakdown.totalWithWaste)} studs`}
        detail={`${formatNumber(studBreakdown.totalRequired)} needed + ${waste}% waste, at ${studSpacingLabel(project)}`}
      />
      <StatTile
        label="Plates to order"
        value={`${formatNumber(plateBreakdown.totalWithWaste)} boards`}
        detail={`${formatNumber(plateBreakdown.totalLinearFeet, 1)} ${lengthUnit} of plate, ${project.settings.topPlate === 'double' ? 'double' : 'single'} top plate`}
      />
      <StatTile
        label="Headers"
        value={headerCount > 0 ? countLabel(headerCount, 'header') : 'None'}
        detail={headerCount > 0 ? `${formatLinear(headerFeet, system)} of header lumber` : 'No doors or windows'}
      />
      <StatTile
        label="Sheathing to order"
        value={sheathing ? `${formatNumber(sheathing.sheetsWithWaste)} sheets` : 'Not included'}
        detail={
          sheathing
            ? `${sheathing.sheathingType.toUpperCase()} 4×8, ${formatNumber(sqFeetToDisplayArea(sheathing.netArea, system), 1)} ${areaUnit} net of openings`
            : 'Turned off in project settings'
        }
      />
      <StatTile
        label="Blocking"
        value={blocking.boardsRequired > 0 ? `${formatNumber(blocking.boardsRequired)} boards` : 'None'}
        detail={blocking.boardsRequired > 0 ? `${formatLinear(blocking.linearFeet, system)} before waste` : 'Turned off in project settings'}
      />
      <StatTile
        label="Total wall length"
        value={`${formatNumber(geometry.totalWallLength, 1)} ${system === 'imperial' ? 'ft' : 'm'}`}
        detail={`${countLabel(geometry.wallCount, 'wall')}, ${countLabel(geometry.openingCount, 'opening')}`}
      />
      <StatTile
        label="Gross wall area"
        value={`${formatNumber(geometry.totalWallAreaDisplay, 1)} ${areaUnit}`}
        detail="Before subtracting openings"
      />
    </section>
  )
}

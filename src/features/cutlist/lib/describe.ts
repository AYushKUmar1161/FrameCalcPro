import type { MeasurementSystem } from '../../../types/project'
import { formatCutLength, formatStockLength } from './format'
import { ROLE_LABELS } from './pieces'
import { summarizeGroupCuts, type BoardGroup } from './plan'

/** Plain-language description of a board layout; also the diagram's text alternative. */
export function describeBoardGroup(group: BoardGroup, system: MeasurementSystem): string {
  const parts = summarizeGroupCuts(group.cuts).map(
    (run) => `${run.count} × ${ROLE_LABELS[run.role]} ${formatCutLength(run.lengthIn, system)}`,
  )
  const offcut =
    group.offcutIn > 0
      ? `offcut ${formatCutLength(group.offcutIn, system)}${group.offcutReusable ? ' (reusable)' : ''}`
      : 'no offcut'
  return `${formatStockLength(group.stockLengthIn, system)} board: ${parts.join(', ')}; ${offcut}.`
}

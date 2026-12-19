import { createDemoProjectWithWallIds } from '../../data/demoProject'
import { calculateFramingEstimate } from '../../services/framingCalculator'
import {
  buildCutListPlan,
  defaultCutListSettings,
  groupBoards,
  layoutBoard,
  type BarLayout,
  type BoardGroup,
  type ShoppingLine,
} from '../../features/cutlist/lib/plan'
import type { MaterialLine } from '../../types/estimate'
import type { Project } from '../../types/project'

/**
 * Figures shown on the landing page are not written by hand: they are computed
 * here from the built-in demo project with the same estimator and cut-list
 * optimizer the app uses, so the page cannot drift from what the product does.
 */
export interface DemoBoard {
  group: BoardGroup
  layout: BarLayout
}

export interface DemoFigures {
  project: Project
  lines: MaterialLine[]
  lineCount: number
  subtotal: number
  miscHardware: number
  estimatedTotal: number
  wastePercent: number
  cut: {
    sizeLabel: string
    boards: DemoBoard[]
    shopping: ShoppingLine[]
    totalBoards: number
    totalPieces: number
    wastePercent: number
    kerfIn: number
  } | null
}

let cached: DemoFigures | null | undefined

export function getDemoFigures(): DemoFigures | null {
  if (cached !== undefined) return cached
  try {
    const project = createDemoProjectWithWallIds()
    const estimate = calculateFramingEstimate(project)
    const settings = defaultCutListSettings(project)
    const plan = buildCutListPlan(project, estimate, settings)

    // The lumber size with the most boards is the wall framing size.
    const mainSize = plan.sizes.slice().sort((a, b) => b.boards.length - a.boards.length)[0]
    const boards = mainSize
      ? groupBoards(mainSize.boards)
          .sort((a, b) => b.count - a.count)
          .slice(0, 4)
          .map((group) => ({ group, layout: layoutBoard(group, settings.kerfIn) }))
      : []

    cached = {
      project,
      lines: estimate.materialLines,
      lineCount: estimate.materialLines.length,
      subtotal: estimate.subtotal,
      miscHardware: estimate.miscHardware,
      estimatedTotal: estimate.estimatedTotal,
      wastePercent: project.settings.wastePercent,
      cut:
        mainSize && boards.length > 0 && !plan.hasErrors
          ? {
              sizeLabel: mainSize.label,
              boards,
              shopping: plan.shopping.filter((line) => line.size === mainSize.size),
              totalBoards: plan.totals.boards,
              totalPieces: plan.totals.pieces,
              wastePercent: plan.totals.wastePercent,
              kerfIn: settings.kerfIn,
            }
          : null,
    }
  } catch {
    // The page still reads correctly without the live figures.
    cached = null
  }
  return cached
}

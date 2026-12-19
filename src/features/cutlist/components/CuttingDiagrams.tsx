import { useMemo, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import type { MeasurementSystem, Wall } from '../../../types/project'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Select } from '../../../components/ui/Select'
import { formatCutLength, formatPercent, formatRunLength } from '../lib/format'
import { PROJECT_WIDE_WALL_NAME, ROLE_LABELS, type CutPiece } from '../lib/pieces'
import { groupBoards, type CutListPlan, type SizePlan } from '../lib/plan'
import { ROLE_FILL, ROLE_LEGEND } from '../lib/roleStyles'
import { BoardBar, HatchDefs } from './BoardBar'

const PAGE_SIZE = 30
const PROJECT_WIDE = '__project-wide__'
const HATCH_ID = 'cutlist-hatch'

/** Explicit, per-size problems: over-length pieces and sizes with no stock. */
export function SizeErrors({ plan, system }: { plan: SizePlan; system: MeasurementSystem }) {
  if (plan.result.errors.length === 0) return null
  return (
    <div className="space-y-2">
      {plan.result.errors.map((error, index) => {
        if (error.kind === 'no-stock') {
          return (
            <Alert key={index} variant="destructive" title={`${plan.label}: no stock length enabled`}>
              {plan.unplacedPieces} piece{plan.unplacedPieces !== 1 ? 's' : ''} of {plan.label} cannot be
              planned. Enable at least one stock length for this size in the settings.
            </Alert>
          )
        }
        const byLength = new Map<string, { piece: CutPiece | undefined; lengthIn: number; count: number }>()
        const lookup = new Map(plan.pieces.map((piece) => [piece.id, piece]))
        for (const piece of error.pieces) {
          const source = lookup.get(piece.id)
          const key = `${piece.lengthIn.toFixed(4)}|${source?.role ?? ''}|${source?.wallName ?? ''}`
          const entry = byLength.get(key)
          if (entry) entry.count++
          else byLength.set(key, { piece: source, lengthIn: piece.lengthIn, count: 1 })
        }
        return (
          <Alert
            key={index}
            variant="destructive"
            title={`${plan.label}: ${error.pieces.length} piece${error.pieces.length !== 1 ? 's are' : ' is'} longer than every enabled stock length`}
          >
            <p>
              The longest usable board is {formatCutLength(error.maxUsableIn, system)}. These pieces are
              not in the order below. Enable or add a longer stock length, reduce the end trim, or change
              the wall or opening.
            </p>
            <ul className="mt-1.5 list-disc pl-4">
              {Array.from(byLength.values()).map((entry, i) => (
                <li key={i}>
                  {entry.count} × {entry.piece ? ROLE_LABELS[entry.piece.role] : 'Piece'}{' '}
                  {formatCutLength(entry.lengthIn, system)}
                  {entry.piece ? ` (${entry.piece.openingName ?? entry.piece.wallName})` : ''}
                </li>
              ))}
            </ul>
          </Alert>
        )
      })}
    </div>
  )
}

interface SizeSectionProps {
  plan: SizePlan
  wallFilter: string
  kerfIn: number
  system: MeasurementSystem
}

function SizeSection({ plan, wallFilter, kerfIn, system }: SizeSectionProps) {
  const [limit, setLimit] = useState(PAGE_SIZE)

  const { groups, boardCount } = useMemo(() => {
    if (wallFilter === 'all') return { groups: groupBoards(plan.boards), boardCount: plan.boards.length }
    const wallId = wallFilter === PROJECT_WIDE ? null : wallFilter
    const matches = (piece: CutPiece): boolean => piece.wallId === wallId
    const boards = plan.boards.filter((board) => board.cuts.some(matches))
    return { groups: groupBoards(boards, matches), boardCount: boards.length }
  }, [plan.boards, wallFilter])

  const scaleMaxIn = useMemo(
    () => plan.boards.reduce((max, board) => Math.max(max, board.stockLengthIn), 0),
    [plan.boards],
  )
  const totals = plan.result.totals
  const shown = groups.slice(0, limit)

  return (
    <Card
      title={`${plan.label} lumber`}
      description={`${totals.boards} board${totals.boards !== 1 ? 's' : ''} to buy · ${formatRunLength(totals.purchasedIn, system)}${
        totals.inventoryBoards > 0
          ? ` · ${totals.inventoryBoards} offcut${totals.inventoryBoards !== 1 ? 's' : ''} on hand used`
          : ''
      } · ${formatPercent(totals.wastePercent)} waste`}
      action={
        plan.result.errors.length > 0 ? (
          <Badge variant="destructive">
            <AlertCircle className="h-3 w-3" /> Incomplete
          </Badge>
        ) : plan.result.provenOptimal ? (
          <Badge variant="success">Proven optimal</Badge>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <SizeErrors plan={plan} system={system} />
        {groups.length === 0 ? (
          <p className="text-sm text-zinc-500">
            {plan.boards.length === 0 ? 'No boards planned for this size.' : 'No boards for this wall in this size.'}
          </p>
        ) : (
          <>
            {wallFilter !== 'all' && (
              <p className="text-sm text-zinc-600">
                {boardCount} of {plan.boards.length} boards carry pieces for this wall. Cuts for other
                walls are shown faded.
              </p>
            )}
            <ul className="space-y-5">
              {shown.map((group) => (
                <li key={group.key}>
                  <BoardBar group={group} scaleMaxIn={scaleMaxIn} kerfIn={kerfIn} system={system} hatchId={HATCH_ID} />
                </li>
              ))}
            </ul>
            {groups.length > limit && (
              <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4">
                <Button variant="secondary" className="h-11 sm:h-9" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
                  Show {Math.min(PAGE_SIZE, groups.length - limit)} more layouts
                </Button>
                <Button variant="ghost" className="h-11 sm:h-9" onClick={() => setLimit(groups.length)}>
                  Show all {groups.length}
                </Button>
                <span className="text-xs text-zinc-500">
                  Showing {shown.length} of {groups.length} layouts
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  )
}

interface CuttingDiagramsProps {
  plan: CutListPlan
  walls: Wall[]
  kerfIn: number
  system: MeasurementSystem
}

export function CuttingDiagrams({ plan, walls, kerfIn, system }: CuttingDiagramsProps) {
  const [sizeFilter, setSizeFilter] = useState('all')
  const [wallFilter, setWallFilter] = useState('all')

  const hasProjectWide = plan.pieces.some((piece) => piece.wallId === null)
  const sizeOptions = [
    { value: 'all', label: 'All sizes' },
    ...plan.sizes.map((size) => ({ value: size.size, label: size.label })),
  ]
  const wallOptions = [
    { value: 'all', label: 'All walls' },
    ...walls.map((wall) => ({ value: wall.id, label: wall.name })),
    ...(hasProjectWide ? [{ value: PROJECT_WIDE, label: PROJECT_WIDE_WALL_NAME }] : []),
  ]
  // A filter can outlive the size or wall it pointed at.
  const activeSize = sizeOptions.some((o) => o.value === sizeFilter) ? sizeFilter : 'all'
  const activeWall = wallOptions.some((o) => o.value === wallFilter) ? wallFilter : 'all'
  const visible = plan.sizes.filter((size) => activeSize === 'all' || size.size === activeSize)

  return (
    <div className="space-y-4">
      <HatchDefs id={HATCH_ID} />
      <div className="rounded-xl border border-zinc-200/80 bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
          <Select
            id="cutlist-filter-size"
            label="Lumber size"
            className="min-h-11"
            options={sizeOptions}
            value={activeSize}
            onChange={(e) => setSizeFilter(e.target.value)}
          />
          <Select
            id="cutlist-filter-wall"
            label="Wall"
            className="min-h-11"
            options={wallOptions}
            value={activeWall}
            onChange={(e) => setWallFilter(e.target.value)}
          />
        </div>
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-zinc-700" aria-label="Diagram legend">
          {ROLE_LEGEND.map((entry) => (
            <li key={entry.role} className="flex items-center gap-1.5">
              <svg width="14" height="10" aria-hidden="true">
                <rect width="14" height="10" fill={ROLE_FILL[entry.role]} stroke="#27272a" strokeWidth="1" />
              </svg>
              {entry.label}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <svg width="14" height="10" aria-hidden="true">
              <rect width="14" height="10" fill={`url(#${HATCH_ID})`} stroke="#27272a" strokeWidth="1" />
            </svg>
            Offcut
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="14" height="10" aria-hidden="true">
              <line x1="7" y1="0" x2="7" y2="10" stroke="#18181b" strokeWidth="2.5" />
            </svg>
            Saw cut ({formatCutLength(kerfIn, system)} kerf, not to scale)
          </li>
        </ul>
        <p className="mt-2 text-sm text-zinc-600">
          Boards are drawn to one scale per lumber size. Identical layouts are grouped and marked × N.
          Select a cut for its details; on a narrow screen, swipe a board sideways to see all of it.
        </p>
      </div>

      {visible.map((size) => (
        <SizeSection
          key={`${size.size}|${activeWall}`}
          plan={size}
          wallFilter={activeWall}
          kerfIn={kerfIn}
          system={system}
        />
      ))}
    </div>
  )
}

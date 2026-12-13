import type { MeasurementSystem } from '../../../types/project'
import { formatCutLength, formatStockLength } from '../lib/format'
import { ROLE_LABELS, ROLE_SHORT_LABELS } from '../lib/pieces'
import { formatBoardNumbers, layoutBoard, summarizeGroupCuts, type BoardGroup } from '../lib/plan'
import { describeBoardGroup } from '../lib/describe'
import { ROLE_FILL } from '../lib/roleStyles'

/** SVG hatch used for offcuts. Render once per document region that draws bars. */
export function HatchDefs({ id }: { id: string }) {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: 'absolute' }}>
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
          <rect width="7" height="7" fill="#ffffff" />
          <line x1="0" y1="0" x2="0" y2="7" stroke="#3f3f46" strokeWidth="1.6" />
        </pattern>
      </defs>
    </svg>
  )
}

interface BoardBarProps {
  group: BoardGroup
  /** Longest board in view; every bar is drawn to this common scale. */
  scaleMaxIn: number
  kerfIn: number
  system: MeasurementSystem
  hatchId: string
}

/**
 * One stock board drawn to scale: a coloured, outlined segment per cut, a heavy
 * line at each saw cut, and a hatched offcut. Geometry is SVG (so it prints
 * without "background graphics"), labels are HTML laid over it.
 */
export function BoardBar({ group, scaleMaxIn, kerfIn, system, hatchId }: BoardBarProps) {
  const bar = layoutBoard(group, kerfIn)
  const stock = group.stockLengthIn
  const pct = (inches: number): string => `${(inches / stock) * 100}%`
  const widthPct = scaleMaxIn > 0 ? Math.min(100, (stock / scaleMaxIn) * 100) : 100
  const runs = summarizeGroupCuts(group.cuts)

  return (
    <div className="cutlist-avoid-break">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
        <span className="font-semibold text-zinc-900 tabular-nums">{formatStockLength(stock, system)}</span>
        <span className="rounded-md border border-zinc-900 bg-zinc-900 px-1.5 py-px font-semibold text-white tabular-nums">
          × {group.count}
        </span>
        <span className="text-zinc-500">
          Board{group.count > 1 ? 's' : ''} {formatBoardNumbers(group.boardNumbers)}
        </span>
      </div>

      <div className="relative mt-1.5 h-11" style={{ width: `${widthPct}%`, minWidth: '6rem' }}>
        <svg
          className="absolute inset-0 h-full w-full overflow-visible"
          role="img"
          aria-label={describeBoardGroup(group, system)}
        >
          {bar.segments.map((segment, index) => (
            <rect
              key={index}
              x={pct(segment.startIn)}
              y="0"
              width={pct(segment.lengthIn)}
              height="100%"
              fill={ROLE_FILL[segment.role]}
              fillOpacity={segment.dim ? 0.3 : 1}
              stroke="#27272a"
              strokeWidth="1"
            />
          ))}
          {bar.offcutIn > 0 && (
            <rect
              x={pct(bar.offcutStartIn)}
              y="0"
              width={pct(bar.offcutIn)}
              height="100%"
              fill={`url(#${hatchId})`}
              stroke="#27272a"
              strokeWidth="1"
            />
          )}
          {bar.trimIn > 0 && (
            <rect x={pct(bar.trimStartIn)} y="0" width={pct(bar.trimIn)} height="100%" fill="#3f3f46" />
          )}
          {bar.cutLinesIn.map((cutIn, index) => (
            <line
              key={index}
              x1={pct(cutIn)}
              x2={pct(cutIn)}
              y1="-3"
              y2="47"
              stroke="#18181b"
              strokeWidth="2.5"
            />
          ))}
          <rect x="0" y="0" width="100%" height="100%" fill="none" stroke="#18181b" strokeWidth="1.5" />
        </svg>

        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {bar.segments.map((segment, index) => (
            <div
              key={index}
              className={`cutlist-seg absolute inset-y-0 flex flex-col items-center justify-center overflow-hidden px-0.5 text-center leading-tight ${
                segment.dim ? 'text-zinc-400' : 'text-zinc-900'
              }`}
              style={{ left: pct(segment.startIn), width: pct(segment.lengthIn) }}
            >
              <span className="cutlist-seg-length w-full truncate text-[11px] font-semibold tabular-nums">
                {formatCutLength(segment.lengthIn, system)}
              </span>
              <span className="cutlist-seg-role w-full truncate text-[10px]">
                {ROLE_SHORT_LABELS[segment.role]}
              </span>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-600">
        {runs.map((run, index) => (
          <span key={index} className={run.dim ? 'text-zinc-400' : undefined}>
            {index > 0 && <span className="text-zinc-300"> · </span>}
            <span className="font-semibold tabular-nums">{run.count} ×</span> {ROLE_LABELS[run.role]}{' '}
            <span className="tabular-nums">{formatCutLength(run.lengthIn, system)}</span>
          </span>
        ))}
        <span className="text-zinc-300"> · </span>
        {group.offcutIn > 0 ? (
          <span>
            offcut <span className="tabular-nums">{formatCutLength(group.offcutIn, system)}</span>
            {group.offcutReusable && <span className="font-medium text-emerald-700"> (reusable)</span>}
          </span>
        ) : (
          <span>no offcut</span>
        )}
      </p>
    </div>
  )
}

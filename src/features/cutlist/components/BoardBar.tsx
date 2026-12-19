import { useState } from 'react'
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
  /**
   * On screen (default) each cut is a button that shows its details, and the
   * bar keeps a readable minimum width and scrolls sideways on narrow screens.
   * Print passes false: a plain, full-width drawing.
   */
  interactive?: boolean
}

/** Width a full-length board never shrinks below on screen, in rem. */
const MIN_FULL_BAR_REM = 38

/**
 * One stock board drawn to scale: a coloured, outlined segment per cut, a heavy
 * line at each saw cut, and a hatched offcut. Geometry is SVG (so it prints
 * without "background graphics"), labels are HTML laid over it.
 */
export function BoardBar({ group, scaleMaxIn, kerfIn, system, hatchId, interactive = true }: BoardBarProps) {
  const [active, setActive] = useState<number | 'offcut' | null>(null)
  const bar = layoutBoard(group, kerfIn)
  const stock = group.stockLengthIn
  const pct = (inches: number): string => `${(inches / stock) * 100}%`
  const widthPct = scaleMaxIn > 0 ? Math.min(100, (stock / scaleMaxIn) * 100) : 100
  const runs = summarizeGroupCuts(group.cuts)
  const onHand = group.source === 'inventory'
  const activeSegment = typeof active === 'number' ? bar.segments[active] : undefined

  const labels = (lengthIn: number, role: string) => (
    <>
      <span className="cutlist-seg-length w-full truncate text-xs font-semibold tabular-nums" aria-hidden="true">
        {formatCutLength(lengthIn, system)}
      </span>
      <span className="cutlist-seg-role w-full truncate text-[11px]" aria-hidden="true">
        {role}
      </span>
    </>
  )
  const segClass =
    'cutlist-seg absolute inset-y-0 flex flex-col items-center justify-center overflow-hidden px-0.5 text-center leading-tight'

  const drawing = (
    <div
      className="relative h-11"
      style={{
        width: `${widthPct}%`,
        minWidth: interactive ? `${Math.max(6, (widthPct / 100) * MIN_FULL_BAR_REM)}rem` : '6rem',
      }}
    >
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

      {interactive ? (
        <div className="absolute inset-0">
          {bar.segments.map((segment, index) => (
            <button
              key={index}
              type="button"
              className={`${segClass} cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-zinc-900 ${
                segment.dim ? 'text-zinc-500' : 'text-zinc-900'
              } ${active === index ? 'shadow-[inset_0_0_0_3px_#18181b]' : ''}`}
              style={{ left: pct(segment.startIn), width: pct(segment.lengthIn) }}
              aria-pressed={active === index}
              aria-label={`Cut ${index + 1} of ${bar.segments.length}: ${ROLE_LABELS[segment.role]} ${formatCutLength(segment.lengthIn, system)}. Show details`}
              onClick={() => setActive(active === index ? null : index)}
            >
              {labels(segment.lengthIn, ROLE_SHORT_LABELS[segment.role])}
            </button>
          ))}
          {bar.offcutIn > 0 && (
            <button
              type="button"
              className={`absolute inset-y-0 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-zinc-900 ${
                active === 'offcut' ? 'shadow-[inset_0_0_0_3px_#18181b]' : ''
              }`}
              style={{ left: pct(bar.offcutStartIn), width: pct(bar.offcutIn) }}
              aria-pressed={active === 'offcut'}
              aria-label={`Offcut ${formatCutLength(bar.offcutIn, system)}. Show details`}
              onClick={() => setActive(active === 'offcut' ? null : 'offcut')}
            />
          )}
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {bar.segments.map((segment, index) => (
            <div
              key={index}
              className={`${segClass} ${segment.dim ? 'text-zinc-500' : 'text-zinc-900'}`}
              style={{ left: pct(segment.startIn), width: pct(segment.lengthIn) }}
            >
              {labels(segment.lengthIn, ROLE_SHORT_LABELS[segment.role])}
            </div>
          ))}
        </div>
      )}
    </div>
  )

  return (
    <div className="cutlist-avoid-break">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
        <span className="font-semibold text-zinc-900 tabular-nums">
          {onHand ? formatCutLength(stock, system) : formatStockLength(stock, system)}
        </span>
        <span className="rounded-md border border-zinc-900 bg-zinc-900 px-1.5 py-px text-xs font-semibold text-white tabular-nums">
          × {group.count}
        </span>
        {onHand && (
          <span className="rounded-md border border-zinc-900 px-1.5 py-px text-xs font-semibold text-zinc-900">
            Offcut on hand, not bought
          </span>
        )}
        <span className="text-xs text-zinc-600">
          Board{group.count > 1 ? 's' : ''} {formatBoardNumbers(group.boardNumbers)}
        </span>
      </div>

      {interactive ? (
        <div className="cutlist-bar-scroll mt-1 overflow-x-auto overscroll-x-contain py-1">{drawing}</div>
      ) : (
        <div className="mt-1.5">{drawing}</div>
      )}

      {interactive && (
        <p className="min-h-5 text-sm text-zinc-900" aria-live="polite">
          {activeSegment && typeof active === 'number' && (
            <>
              <span className="font-semibold">
                Cut {active + 1} of {bar.segments.length}: {ROLE_LABELS[activeSegment.role]}{' '}
                <span className="tabular-nums">{formatCutLength(activeSegment.lengthIn, system)}</span>
              </span>
              <span className="text-zinc-600">
                {' '}
                · mark at <span className="tabular-nums">{formatCutLength(activeSegment.startIn + activeSegment.lengthIn, system)}</span>{' '}
                from the left end
                {activeSegment.dim ? ' · for another wall' : ''}
              </span>
            </>
          )}
          {active === 'offcut' && (
            <>
              <span className="font-semibold">
                Offcut <span className="tabular-nums">{formatCutLength(bar.offcutIn, system)}</span>
              </span>
              <span className="text-zinc-600">
                {group.offcutReusable ? ' · long enough to keep' : ' · scrap (shorter than the reusable length)'}
              </span>
            </>
          )}
        </p>
      )}

      <p className={`${interactive ? 'mt-0.5 text-sm' : 'mt-1.5 text-xs'} leading-relaxed text-zinc-600`}>
        {runs.map((run, index) => (
          <span key={index} className={run.dim ? 'text-zinc-500' : undefined}>
            {index > 0 && <span className="text-zinc-400"> · </span>}
            <span className="font-semibold tabular-nums">{run.count} ×</span> {ROLE_LABELS[run.role]}{' '}
            <span className="tabular-nums">{formatCutLength(run.lengthIn, system)}</span>
          </span>
        ))}
        <span className="text-zinc-400"> · </span>
        {group.offcutIn > 0 ? (
          <span>
            offcut <span className="tabular-nums">{formatCutLength(group.offcutIn, system)}</span>
            {group.offcutReusable && <span className="font-medium text-emerald-800"> (reusable)</span>}
          </span>
        ) : (
          <span>no offcut</span>
        )}
      </p>
    </div>
  )
}

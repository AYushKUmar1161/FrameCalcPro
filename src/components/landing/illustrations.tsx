import { TOOLS } from '../../features/planTakeoff/tools'
import { formatCutLength, formatPercent, formatStockLength } from '../../features/cutlist/lib/format'
import { summarizeGroupCuts } from '../../features/cutlist/lib/plan'
import { ROLE_SHORT_LABELS } from '../../features/cutlist/lib/pieces'
import { ROLE_FILL } from '../../features/cutlist/lib/roleStyles'
import { formatCurrency, formatNumber } from '../../utils/calculations'
import { Depiction } from './ui'
import type { DemoFigures } from './demoData'

const MONO = 'font-mono tabular-nums'

/* ────────────────────────────────────────────────────────────────────────────
 * Plan Takeoff: schematic of tracing walls over an uploaded drawing.
 * ──────────────────────────────────────────────────────────────────────────── */

export function PlanTakeoffDepiction() {
  // The plan drawn here is the demo project's footprint: 40 ft x 30 ft.
  const x0 = 70
  const y0 = 50
  const w = 340
  const h = 255
  return (
    <Depiction
      title="Plan Takeoff"
      caption="Illustration of the Plan Takeoff workspace. The tools and keyboard shortcuts listed are the ones in the app."
    >
      <ul className="mb-4 flex flex-wrap gap-2" aria-label="Plan Takeoff tools">
        {TOOLS.map((tool) => (
          <li
            key={tool.id}
            className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${
              tool.id === 'wall'
                ? 'border-brand-500/60 bg-brand-500/10 text-white'
                : 'border-white/10 bg-white/[0.03] text-zinc-300'
            }`}
          >
            <span>{tool.label}</span>
            <kbd className="rounded border border-white/15 bg-black/30 px-1.5 font-mono text-xs text-zinc-300">
              {tool.shortcut}
            </kbd>
          </li>
        ))}
      </ul>

      <svg
        viewBox="0 0 480 350"
        className="block h-auto w-full rounded-xl border border-white/10 bg-[#0A0F18]/55"
        role="img"
        aria-label="A floor plan with three exterior walls traced in colour, a door and a window placed on the top wall, and a calibration line marking a known 40 foot dimension."
      >
        <defs>
          <pattern id="fcp-plan-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M20 0H0V20" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="480" height="350" fill="url(#fcp-plan-grid)" />

        {/* The uploaded drawing: pale double-line walls and partitions */}
        <g fill="none" stroke="rgba(203,213,225,0.38)" strokeWidth="1.5">
          <rect x={x0 - 5} y={y0 - 5} width={w + 10} height={h + 10} />
          <rect x={x0 + 5} y={y0 + 5} width={w - 10} height={h - 10} />
          <path d={`M${x0 + 150} ${y0 + 5}V${y0 + 120}H${x0 + 5}`} />
          <path d={`M${x0 + 150} ${y0 + 120}H${x0 + 215}`} />
          <path d={`M${x0 + 215} ${y0 + h - 5}V${y0 + 165}H${x0 + w - 5}`} />
          <path d={`M${x0 + 96} ${y0 + 120}a34 34 0 0 1 34 34`} strokeDasharray="3 3" />
        </g>

        {/* Calibration: two clicks on a known dimension */}
        <g stroke="#FFC371" strokeWidth="1.5" fill="none">
          <path d={`M${x0} 24H${x0 + w}`} strokeDasharray="5 4" />
          <path d={`M${x0} 17v14M${x0 + w} 17v14`} />
        </g>
        <rect x={x0 + w / 2 - 62} y="11" width="124" height="26" rx="6" fill="#0A0F18" stroke="rgba(255,195,113,0.6)" />
        <text x={x0 + w / 2} y="29" textAnchor="middle" fontSize="14" fontFamily="ui-monospace, monospace" fill="#FFC371">
          Scale: 40' 0"
        </text>

        {/* Traced walls */}
        <g fill="none" stroke="#FF5F6D" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
          <path d={`M${x0} ${y0 + h}V${y0}H${x0 + w}V${y0 + h}`} />
        </g>
        {/* Wall being drawn */}
        <path
          d={`M${x0 + w} ${y0 + h}H${x0 + 150}`}
          fill="none"
          stroke="#FF8591"
          strokeWidth="3"
          strokeDasharray="8 6"
          strokeLinecap="round"
        />
        {/* Door and window on the top wall */}
        <rect x={x0 + 60} y={y0 - 6} width="34" height="12" rx="2" fill="#0A0F18" stroke="#FFC371" strokeWidth="2" />
        <rect x={x0 + 215} y={y0 - 6} width="46" height="12" rx="2" fill="#0A0F18" stroke="#7DD3FC" strokeWidth="2" />
        <path d={`M${x0 + 215} ${y0}h46`} stroke="#7DD3FC" strokeWidth="2" />

        {/* Vertices */}
        <g fill="#0A0F18" stroke="#FFFFFF" strokeWidth="2">
          <circle cx={x0} cy={y0 + h} r="5" />
          <circle cx={x0} cy={y0} r="5" />
          <circle cx={x0 + w} cy={y0} r="5" />
          <circle cx={x0 + w} cy={y0 + h} r="5" />
        </g>
        {/* Cursor at the free end of the wall being drawn */}
        <g stroke="#FFFFFF" strokeWidth="1.5">
          <path d={`M${x0 + 150} ${y0 + h - 12}v24M${x0 + 138} ${y0 + h}h24`} />
        </g>

        <text
          x={x0 + w + 22}
          y={y0 + h / 2}
          textAnchor="middle"
          fontSize="14"
          fontFamily="ui-monospace, monospace"
          fill="#E4E4E7"
          transform={`rotate(90 ${x0 + w + 22} ${y0 + h / 2})`}
        >
          30' 0"
        </text>
        <text x={x0 + 262} y={y0 + h + 30} textAnchor="middle" fontSize="14" fontFamily="ui-monospace, monospace" fill="#FF8591">
          19' 0"
        </text>
      </svg>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-zinc-300">
        <li className="flex items-center gap-2">
          <span className="h-1 w-5 rounded bg-brand-500" aria-hidden="true" />
          Traced wall
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-sm border-2 border-marigold-400" aria-hidden="true" />
          Door
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-sm border-2 border-sky-300" aria-hidden="true" />
          Window
        </li>
        <li className="flex items-center gap-2">
          <span className="h-0 w-5 border-t-2 border-dashed border-marigold-400" aria-hidden="true" />
          Calibrated dimension
        </li>
      </ul>
    </Depiction>
  )
}

/* ────────────────────────────────────────────────────────────────────────────
 * Material takeoff: the demo project's real material lines.
 * ──────────────────────────────────────────────────────────────────────────── */

const TAKEOFF_ROWS = 6

export function TakeoffDepiction({ figures }: { figures: DemoFigures | null }) {
  if (!figures) {
    return (
      <Depiction title="Material takeoff" caption="Open the demo project to see a full takeoff.">
        <p className="text-base text-zinc-300">
          Each material line shows the quantity, the quantity including waste, your unit price and the line total.
        </p>
      </Depiction>
    )
  }
  const rows = figures.lines.slice(0, TAKEOFF_ROWS)
  const more = figures.lineCount - rows.length
  return (
    <Depiction
      title="Material takeoff: Demo House"
      caption={`Computed by the estimator from the built-in demo project (40 ft by 30 ft, 8 ft walls, two doors, two windows) at the default sample prices and ${formatNumber(figures.wastePercent)}% waste. Every price is editable in the app.`}
    >
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full min-w-0 border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-zinc-200">
              <th scope="col" className="py-2 pr-3 font-semibold">Material</th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                Qty<span className="hidden sm:inline"> with waste</span>
              </th>
              <th scope="col" className="hidden py-2 pr-3 text-right font-semibold sm:table-cell">Unit price</th>
              <th scope="col" className="py-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((line) => (
              <tr key={line.id} className="border-b border-white/[0.06]">
                <th scope="row" className="py-2.5 pr-3 font-medium text-zinc-100">
                  {line.material}
                  {line.size && <span className="block text-sm font-normal text-zinc-200">{line.size}</span>}
                </th>
                <td className={`py-2.5 pr-3 text-right text-zinc-200 ${MONO}`}>{formatNumber(line.quantityWithWaste)}</td>
                <td className={`hidden py-2.5 pr-3 text-right sm:table-cell ${MONO}`}>
                  <span className="inline-block rounded-md border border-white/15 bg-white/[0.04] px-2 py-0.5 text-zinc-200">
                    {formatCurrency(line.unitCost)}
                  </span>
                </td>
                <td className={`py-2.5 text-right text-zinc-100 ${MONO}`}>{formatCurrency(line.totalCost)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {more > 0 && (
              <tr>
                <td colSpan={4} className="pt-2.5 text-sm text-zinc-200">
                  and {more} more {more === 1 ? 'line' : 'lines'}
                </td>
              </tr>
            )}
            <tr>
              <th scope="row" className="pt-3 text-base font-semibold text-white">
                Estimated total
              </th>
              <td className="hidden sm:table-cell" />
              <td colSpan={2} className={`pt-3 text-right text-base font-semibold text-marigold-400 ${MONO}`}>
                {formatCurrency(figures.estimatedTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Depiction>
  )
}

/* ────────────────────────────────────────────────────────────────────────────
 * Cut list: real cutting diagrams from the optimizer for the demo project.
 * ──────────────────────────────────────────────────────────────────────────── */

export function CutListDepiction({ figures }: { figures: DemoFigures | null }) {
  const cut = figures?.cut
  if (!figures || !cut) {
    return (
      <Depiction title="Cut list" caption="Open the demo project to see its cut list.">
        <p className="text-base text-zinc-300">
          A shopping list of stock boards per lumber size, and a cutting diagram for every board.
        </p>
      </Depiction>
    )
  }
  const system = figures.project.measurementSystem
  return (
    <Depiction
      title={`Cut list: ${cut.sizeLabel}`}
      caption={`Produced by the optimizer for the built-in demo project with default settings (${formatCutLength(cut.kerfIn, system)} saw kerf). Showing the ${cut.boards.length} most common board layouts of ${cut.sizeLabel}; the whole plan is ${formatNumber(cut.totalPieces)} pieces from ${formatNumber(cut.totalBoards)} boards at ${formatPercent(cut.wastePercent)} waste.`}
    >
      <ol className="space-y-4">
        {cut.boards.map(({ group, layout }) => {
          const runs = summarizeGroupCuts(group.cuts)
          return (
            <li key={group.key}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold text-white">
                  {formatStockLength(group.stockLengthIn, system)} board
                </span>
                <span className={`text-zinc-300 ${MONO}`}>
                  {group.count} {group.count === 1 ? 'board' : 'boards'}
                </span>
              </div>
              <div
                className="relative h-9 w-full overflow-hidden rounded-md [text-shadow:none] border border-white/25 bg-[#0A0F18]"
                aria-hidden="true"
              >
                {layout.segments.map((segment, i) => (
                  <span
                    key={i}
                    className="absolute inset-y-0 flex items-center justify-center overflow-hidden border-r-2 border-[#0A0F18] px-1 text-xs font-semibold text-zinc-900"
                    style={{
                      left: `${(segment.startIn / group.stockLengthIn) * 100}%`,
                      width: `${(segment.lengthIn / group.stockLengthIn) * 100}%`,
                      background: ROLE_FILL[segment.role],
                    }}
                  >
                    <span className="truncate">{ROLE_SHORT_LABELS[segment.role]}</span>
                  </span>
                ))}
                {layout.offcutIn > 0 && (
                  <span
                    className="absolute inset-y-0"
                    style={{
                      left: `${(layout.offcutStartIn / group.stockLengthIn) * 100}%`,
                      width: `${(layout.offcutIn / group.stockLengthIn) * 100}%`,
                      backgroundImage:
                        'repeating-linear-gradient(135deg, rgba(255,255,255,0.22) 0 2px, transparent 2px 7px)',
                    }}
                  />
                )}
              </div>
              <p className="mt-1.5 text-sm leading-snug text-zinc-300">
                {runs
                  .map((run) => `${run.count} x ${ROLE_SHORT_LABELS[run.role]} ${formatCutLength(run.lengthIn, system)}`)
                  .join(', ')}
                {group.offcutIn > 0.01 ? `; offcut ${formatCutLength(group.offcutIn, system)}` : '; no offcut'}
              </p>
            </li>
          )
        })}
      </ol>

      {cut.shopping.length > 0 && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-200">Boards to buy, {cut.sizeLabel}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {cut.shopping.map((line) => (
              <li
                key={`${line.size}-${line.stockLengthIn}`}
                className={`rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm text-zinc-100 ${MONO}`}
              >
                {line.quantity} x {formatStockLength(line.stockLengthIn, system)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Depiction>
  )
}

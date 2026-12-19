import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import type { MeasurementSystem } from '../../../types/project'
import { Badge } from '../../../components/ui/Badge'
import { Card } from '../../../components/ui/Card'
import { formatCurrency, formatNumber } from '../../../utils/calculations'
import { getLengthUnitLabel } from '../../../utils/units'
import { formatPercent, formatRunLength, formatStockLength } from '../lib/format'
import type { Objective } from '../lib/optimize'
import type { CutListPlan } from '../lib/plan'

interface CutListSummaryProps {
  plan: CutListPlan
  system: MeasurementSystem
  objective: Objective
  boardLengthFt: number
}

function signed(value: number, format: (n: number) => string): string {
  if (Math.abs(value) < 1e-9) return 'same'
  return `${value < 0 ? '−' : '+'}${format(Math.abs(value))}`
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-zinc-200/80 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="mt-1 text-xl font-bold tracking-tight break-words text-zinc-900 tabular-nums sm:text-2xl">{value}</p>
      <p className="mt-1 text-xs text-zinc-500">{sub}</p>
    </div>
  )
}

/** "Matches estimate" indicator: the cut list reconciled against the takeoff. */
export function ReconciliationBadge({ plan, system }: { plan: CutListPlan; system: MeasurementSystem }) {
  const rec = plan.reconciliation
  const unit = getLengthUnitLabel(system)
  if (rec.matches) {
    return (
      <Badge variant="success" title="Stud count, plate length and header length equal the material estimate">
        <CheckCircle2 className="h-3 w-3" />
        Matches estimate: {rec.studPieces} studs, {formatNumber(rec.plateLength, 1)} {unit} plate
      </Badge>
    )
  }
  const parts: string[] = []
  if (!rec.studsMatch) parts.push(`${rec.studPieces} studs here vs ${rec.estimateStuds} in the estimate`)
  if (!rec.platesMatch) {
    parts.push(
      `${formatNumber(rec.plateLength, 1)} ${unit} plate vs ${formatNumber(rec.estimatePlateLength, 1)} ${unit}`,
    )
  }
  if (!rec.headersMatch) {
    parts.push(
      `${formatNumber(rec.headerFeet, 1)} ft header vs ${formatNumber(rec.estimateHeaderFeet, 1)} ft`,
    )
  }
  return (
    <Badge variant="warning">
      <AlertTriangle className="h-3 w-3" />
      Differs from estimate: {parts.join('; ')}
    </Badge>
  )
}

export function CutListSummary({ plan, system, objective, boardLengthFt }: CutListSummaryProps) {
  const { totals, naive } = plan
  const boardDelta = totals.boards - naive.boards
  const costDelta = totals.cost - naive.cost
  const lengthDelta = totals.purchasedIn - naive.purchasedIn

  const bySize = plan.sizes
    .filter((size) => size.result.totals.boards > 0)
    .map((size) => ({
      label: size.label,
      entries: size.result.totals.boardsByLength.slice().sort((a, b) => b.lengthIn - a.lengthIn),
    }))

  const optimality = totals.provenOptimal
    ? 'Proven optimal for the chosen objective.'
    : plan.hasErrors
      ? 'Incomplete: see the errors below.'
      : `At most ${formatPercent(totals.gapPercent)} above the theoretical minimum ${objective === 'cost' ? 'cost' : 'length'}.`

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Boards to buy"
          value={formatNumber(totals.boards)}
          sub={
            totals.inventoryBoards > 0
              ? `${formatNumber(totals.pieces)} pieces to cut · plus ${formatNumber(totals.inventoryBoards)} offcut${totals.inventoryBoards !== 1 ? 's' : ''} on hand`
              : `${formatNumber(totals.pieces)} pieces to cut`
          }
        />
        <Tile
          label="Lumber cost"
          value={formatCurrency(totals.cost)}
          sub={`${formatRunLength(totals.purchasedIn, system)} of lumber`}
        />
        <Tile
          label="Waste"
          value={formatPercent(totals.wastePercent)}
          sub={`${formatRunLength(totals.wasteIn, system)} incl. saw kerf${totals.inventoryBoards > 0 ? ', of bought and on-hand length' : ''}`}
        />
        <Tile
          label="Reusable offcuts"
          value={formatNumber(totals.reusableOffcuts)}
          sub={totals.reusableOffcuts > 0 ? `${formatRunLength(totals.reusableOffcutIn, system)} left over` : 'None long enough to keep'}
        />
      </div>

      <Card
        title="Boards to buy"
        description={optimality}
        action={<ReconciliationBadge plan={plan} system={system} />}
      >
        {bySize.length === 0 ? (
          <p className="text-sm text-zinc-600">
            {totals.inventoryBoards > 0
              ? 'Nothing to buy: every piece comes out of the offcuts on hand.'
              : 'Nothing could be planned.'}
          </p>
        ) : (
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
            {bySize.map((size) => (
              <div key={size.label} className="contents">
                <dt className="font-mono text-sm font-semibold text-zinc-900">{size.label}</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {size.entries.map((entry) => (
                    <span
                      key={entry.lengthIn}
                      className="inline-flex items-baseline gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-sm text-zinc-700 tabular-nums"
                    >
                      <span className="font-bold text-zinc-900">{entry.count}</span>
                      <span className="text-zinc-400">×</span>
                      {formatStockLength(entry.lengthIn, system)}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Card>

      <Card
        title="Compared with the estimate's plan"
        description={`What the material takeoff implies you would buy: one 8 ft board per stud, plates and blocking as linear footage in ${boardLengthFt} ft boards, headers from 8 ft boards. Before its waste allowance, at the same board prices.`}
      >
        <div className="overflow-x-auto">
          <table className="cutlist-sticky-first w-full min-w-[30rem] text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs font-semibold uppercase tracking-wider text-zinc-600">
                <th scope="col" className="bg-white py-2 pr-3">Measure</th>
                <th scope="col" className="px-3 py-2 text-right">Cut list</th>
                <th scope="col" className="px-3 py-2 text-right">Estimate&apos;s plan</th>
                <th scope="col" className="py-2 pl-3 text-right">Difference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 tabular-nums">
              <tr>
                <th scope="row" className="bg-white py-2 pr-3 text-left font-medium text-zinc-700">Boards</th>
                <td className="px-3 py-2 text-right font-semibold text-zinc-900">{formatNumber(totals.boards)}</td>
                <td className="px-3 py-2 text-right">{formatNumber(naive.boards)}</td>
                <td className="py-2 pl-3 text-right">{signed(boardDelta, (n) => formatNumber(n))}</td>
              </tr>
              <tr>
                <th scope="row" className="bg-white py-2 pr-3 text-left font-medium text-zinc-700">Lumber bought</th>
                <td className="px-3 py-2 text-right font-semibold text-zinc-900">{formatRunLength(totals.purchasedIn, system)}</td>
                <td className="px-3 py-2 text-right">{formatRunLength(naive.purchasedIn, system)}</td>
                <td className="py-2 pl-3 text-right">{signed(lengthDelta, (n) => formatRunLength(n, system))}</td>
              </tr>
              <tr>
                <th scope="row" className="bg-white py-2 pr-3 text-left font-medium text-zinc-700">Lumber cost</th>
                <td className="px-3 py-2 text-right font-semibold text-zinc-900">{formatCurrency(totals.cost)}</td>
                <td className="px-3 py-2 text-right">{formatCurrency(naive.cost)}</td>
                <td className="py-2 pl-3 text-right">{signed(costDelta, formatCurrency)}</td>
              </tr>
              <tr>
                <th scope="row" className="bg-white py-2 pr-3 text-left font-medium text-zinc-700">Waste</th>
                <td className="px-3 py-2 text-right font-semibold text-zinc-900">{formatPercent(totals.wastePercent)}</td>
                <td className="px-3 py-2 text-right">{formatPercent(naive.wastePercent)}</td>
                <td className="py-2 pl-3 text-right">
                  {signed(totals.wastePercent - naive.wastePercent, (n) => `${n.toFixed(1)} pts`)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-4 text-sm text-zinc-600">
          <li>
            The estimate&apos;s plan is a footage count, not a cutting plan: it does not check that its
            boards can actually be cut into the pieces needed.
          </li>
          {plan.reconciliation.uncountedPieces > 0 && (
            <li>
              The cut list also covers {plan.reconciliation.uncountedPieces} piece
              {plan.reconciliation.uncountedPieces !== 1 ? 's' : ''} the estimate does not count (sills
              and extra cripples). Switch them off in the settings for a like-for-like comparison.
            </li>
          )}
          {totals.inventoryBoards > 0 && (
            <li>
              The cut list uses {totals.inventoryBoards} offcut{totals.inventoryBoards !== 1 ? 's' : ''} you
              already have ({formatRunLength(totals.inventoryIn, system)}), so it buys less than the
              estimate assumes.
            </li>
          )}
          {naive.unitCaveat && (
            <li>
              Metric project: the estimator adds wall lengths in metres but divides by a board length in
              feet, so its board counts for plates and blocking are not directly comparable.
            </li>
          )}
        </ul>
      </Card>
    </div>
  )
}

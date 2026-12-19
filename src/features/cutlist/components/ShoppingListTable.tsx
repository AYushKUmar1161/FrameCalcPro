import type { MeasurementSystem } from '../../../types/project'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../components/ui/Table'
import { formatCurrency } from '../../../utils/calculations'
import { formatCutLength, formatRunLength, formatStockLength } from '../lib/format'
import type { CutListPlan } from '../lib/plan'

interface ShoppingListTableProps {
  plan: CutListPlan
  system: MeasurementSystem
}

const NOTE =
  'Boards to buy, exactly as planned. No waste allowance is added on top; add spare boards for culls if your yard does not let you pick.'

/** Offcuts on hand the plan uses, grouped by size and length. */
function onHandLines(plan: CutListPlan): { label: string; lengthIn: number; count: number }[] {
  const lines = new Map<string, { label: string; lengthIn: number; count: number }>()
  for (const size of plan.sizes) {
    for (const board of size.boards) {
      if (board.source !== 'inventory') continue
      const key = `${size.size}|${board.stockLengthIn.toFixed(3)}`
      const line = lines.get(key)
      if (line) line.count++
      else lines.set(key, { label: size.label, lengthIn: board.stockLengthIn, count: 1 })
    }
  }
  return Array.from(lines.values())
}

export function ShoppingListTable({ plan, system }: ShoppingListTableProps) {
  const onHand = onHandLines(plan)
  const onHandNote =
    onHand.length > 0 ? (
      <div className="rounded-xl border border-zinc-200/80 bg-white p-4">
        <h3 className="text-sm font-semibold text-zinc-900">From your offcuts on hand (not on the order)</h3>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {onHand.map((line) => (
            <li
              key={`${line.label}-${line.lengthIn}`}
              className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-sm text-zinc-700 tabular-nums"
            >
              <span className="font-bold text-zinc-900">{line.count}</span> × <span className="font-mono text-xs">{line.label}</span>{' '}
              {formatCutLength(line.lengthIn, system)}
            </li>
          ))}
        </ul>
      </div>
    ) : null

  if (plan.shopping.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-zinc-600">
          {onHand.length > 0 ? 'Nothing to buy: every piece comes out of the offcuts on hand.' : 'Nothing to buy yet.'}
        </p>
        {onHandNote}
      </div>
    )
  }
  return (
    <div className="space-y-4">
      {/* Phones: one card per line, nothing to scroll sideways. */}
      <div className="sm:hidden">
        <p className="mb-3 text-sm text-zinc-600">{NOTE}</p>
        <ul className="space-y-2" aria-label="Shopping list">
          {plan.shopping.map((line) => (
            <li
              key={`${line.size}-${line.stockLengthIn}`}
              className="flex items-center gap-3 rounded-xl border border-zinc-200/80 bg-white p-3"
            >
              <span className="w-12 shrink-0 text-right text-xl font-bold text-zinc-900 tabular-nums">
                {line.quantity}
              </span>
              <span className="min-w-0 flex-1 text-sm text-zinc-800">
                <span className="font-mono font-semibold text-zinc-900">{line.label}</span>{' '}
                <span className="tabular-nums">× {formatStockLength(line.stockLengthIn, system)}</span>
                <span className="block text-xs text-zinc-600 tabular-nums">{formatCurrency(line.unitPrice)} each</span>
              </span>
              <span className="shrink-0 text-sm font-semibold text-zinc-900 tabular-nums">
                {formatCurrency(line.total)}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center gap-3 rounded-xl border border-zinc-300 bg-zinc-50 p-3">
          <span className="w-12 shrink-0 text-right text-xl font-bold text-zinc-900 tabular-nums">
            {plan.totals.boards}
          </span>
          <span className="min-w-0 flex-1 text-sm font-semibold text-zinc-900">
            Total · {formatRunLength(plan.totals.purchasedIn, system)}
          </span>
          <span className="shrink-0 text-sm font-bold text-zinc-900 tabular-nums">
            {formatCurrency(plan.totals.cost)}
          </span>
        </div>
      </div>

      <div className="hidden sm:block">
        <Table>
          <TableCaption className="mb-3 px-4 text-left text-sm text-zinc-600">{NOTE}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Size</TableHead>
              <TableHead scope="col">Stock length</TableHead>
              <TableHead scope="col" className="text-right">Qty</TableHead>
              <TableHead scope="col" className="text-right">Unit price</TableHead>
              <TableHead scope="col" className="text-right">Line total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {plan.shopping.map((line) => (
              <TableRow key={`${line.size}-${line.stockLengthIn}`}>
                <TableCell className="px-4 py-2.5 font-mono text-sm font-medium text-zinc-900">{line.label}</TableCell>
                <TableCell className="px-4 py-2.5 tabular-nums">
                  {formatStockLength(line.stockLengthIn, system)}
                </TableCell>
                <TableCell className="px-4 py-2.5 text-right font-semibold text-zinc-900 tabular-nums">
                  {line.quantity}
                </TableCell>
                <TableCell className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(line.unitPrice)}</TableCell>
                <TableCell className="px-4 py-2.5 text-right font-semibold text-zinc-900 tabular-nums">
                  {formatCurrency(line.total)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableHead scope="row" colSpan={2} className="px-4 py-2.5">
                Total · {formatRunLength(plan.totals.purchasedIn, system)}
              </TableHead>
              <TableCell className="px-4 py-2.5 text-right font-bold text-zinc-900 tabular-nums">
                {plan.totals.boards}
              </TableCell>
              <TableCell className="px-4 py-2.5" />
              <TableCell className="px-4 py-2.5 text-right font-bold text-zinc-900 tabular-nums">
                {formatCurrency(plan.totals.cost)}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
      {onHandNote}
    </div>
  )
}

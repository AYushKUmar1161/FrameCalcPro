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
import { formatRunLength, formatStockLength } from '../lib/format'
import type { CutListPlan } from '../lib/plan'

interface ShoppingListTableProps {
  plan: CutListPlan
  system: MeasurementSystem
}

export function ShoppingListTable({ plan, system }: ShoppingListTableProps) {
  if (plan.shopping.length === 0) {
    return <p className="text-sm text-zinc-500">Nothing to buy yet.</p>
  }
  return (
    <Table>
      <TableCaption className="mb-3 px-4 text-left">
        Boards to buy, exactly as planned. No waste allowance is added on top; add spare boards for
        culls if your yard does not let you pick.
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col" className="px-3 sm:px-4">Size</TableHead>
          <TableHead scope="col" className="px-3 sm:px-4">Stock length</TableHead>
          <TableHead scope="col" className="px-3 text-right sm:px-4">Qty</TableHead>
          <TableHead scope="col" className="px-3 text-right sm:px-4">Unit price</TableHead>
          <TableHead scope="col" className="px-3 text-right sm:px-4">Line total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {plan.shopping.map((line) => (
          <TableRow key={`${line.size}-${line.stockLengthIn}`}>
            <TableCell className="px-3 py-2.5 font-mono text-xs font-medium text-zinc-900 sm:px-4">
              {line.label}
            </TableCell>
            <TableCell className="px-3 py-2.5 tabular-nums sm:px-4">
              {formatStockLength(line.stockLengthIn, system)}
            </TableCell>
            <TableCell className="px-3 py-2.5 text-right font-semibold text-zinc-900 tabular-nums sm:px-4">
              {line.quantity}
            </TableCell>
            <TableCell className="px-3 py-2.5 text-right tabular-nums sm:px-4">
              {formatCurrency(line.unitPrice)}
            </TableCell>
            <TableCell className="px-3 py-2.5 text-right font-semibold text-zinc-900 tabular-nums sm:px-4">
              {formatCurrency(line.total)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableHead scope="row" colSpan={2} className="px-3 py-2.5 sm:px-4">
            Total · {formatRunLength(plan.totals.purchasedIn, system)}
          </TableHead>
          <TableCell className="px-3 py-2.5 text-right font-bold text-zinc-900 tabular-nums sm:px-4">
            {plan.totals.boards}
          </TableCell>
          <TableCell className="px-3 py-2.5 sm:px-4" />
          <TableCell className="px-3 py-2.5 text-right font-bold text-zinc-900 tabular-nums sm:px-4">
            {formatCurrency(plan.totals.cost)}
          </TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  )
}

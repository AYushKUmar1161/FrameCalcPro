import type { MeasurementSystem } from '../../../types/project'
import { Card } from '../../../components/ui/Card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../components/ui/Table'
import { formatCutLength } from '../lib/format'
import { ROLE_LABELS } from '../lib/pieces'
import type { WallTicket } from '../lib/plan'

interface WallTicketsProps {
  tickets: WallTicket[]
  system: MeasurementSystem
}

/** One ticket per wall: every piece to cut for it, so a crew can frame wall by wall. */
export function WallTickets({ tickets, system }: WallTicketsProps) {
  if (tickets.length === 0) {
    return <p className="text-sm text-zinc-500">No pieces to cut yet.</p>
  }
  const anyUncounted = tickets.some((ticket) => ticket.lines.some((line) => !line.inEstimate))
  return (
    <div className="space-y-4">
      {tickets.map((ticket) => (
        <Card
          key={ticket.wallId ?? 'project-wide'}
          title={ticket.wallName}
          description={`${ticket.pieces} piece${ticket.pieces !== 1 ? 's' : ''} to cut`}
        >
          <Table aria-label={`Cut ticket for ${ticket.wallName}`}>
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="px-3 sm:px-4">Size</TableHead>
                <TableHead scope="col" className="px-3 sm:px-4">Piece</TableHead>
                <TableHead scope="col" className="hidden px-3 sm:table-cell sm:px-4">Opening</TableHead>
                <TableHead scope="col" className="px-3 text-right sm:px-4">Cut length</TableHead>
                <TableHead scope="col" className="px-3 text-right sm:px-4">Qty</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ticket.lines.map((line, index) => (
                <TableRow key={index}>
                  <TableCell className="px-3 py-2 font-mono text-xs text-zinc-900 sm:px-4">
                    {line.sizeLabel}
                  </TableCell>
                  <TableCell className="px-3 py-2 sm:px-4">
                    {ROLE_LABELS[line.role]}
                    {!line.inEstimate && (
                      <span className="text-zinc-400" title="Not counted in the material estimate">
                        {' '}
                        *<span className="sr-only"> (not counted in the material estimate)</span>
                      </span>
                    )}
                    {line.openingName && (
                      <span className="block text-xs text-zinc-500 sm:hidden">{line.openingName}</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden px-3 py-2 text-zinc-500 sm:table-cell sm:px-4">
                    {line.openingName ?? '—'}
                  </TableCell>
                  <TableCell className="px-3 py-2 text-right font-semibold text-zinc-900 tabular-nums whitespace-nowrap sm:px-4">
                    {formatCutLength(line.lengthIn, system)}
                  </TableCell>
                  <TableCell className="px-3 py-2 text-right font-semibold text-zinc-900 tabular-nums sm:px-4">
                    {line.quantity}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ))}
      {anyUncounted && (
        <p className="text-xs text-zinc-500">* Piece is not counted in the material estimate.</p>
      )}
    </div>
  )
}

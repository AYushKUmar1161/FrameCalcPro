import { Printer, RotateCcw } from 'lucide-react'
import type { MeasurementSystem } from '../../../types/project'
import { Button } from '../../../components/ui/Button'
import { useTicketChecks } from '../hooks/useTicketChecks'
import { formatCutLength } from '../lib/format'
import { ROLE_LABELS } from '../lib/pieces'
import type { WallTicket } from '../lib/plan'

interface WallTicketsProps {
  projectId: string
  tickets: WallTicket[]
  system: MeasurementSystem
  onPrint: () => void
}

/**
 * One checklist per wall: every piece to cut for it, so a crew can frame wall
 * by wall and tick lines off as they go. Ticks are remembered on this device.
 */
export function WallTickets({ projectId, tickets, system, onPrint }: WallTicketsProps) {
  const { checked, toggle, clear } = useTicketChecks(projectId)
  if (tickets.length === 0) {
    return <p className="text-sm text-zinc-600">No pieces to cut yet.</p>
  }
  const anyUncounted = tickets.some((ticket) => ticket.lines.some((line) => !line.inEstimate))
  const allKeys = tickets.flatMap((ticket) => ticket.lines.map((line) => line.key))
  const doneTotal = allKeys.filter((key) => checked[key]).length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-white p-4">
        <p className="text-sm text-zinc-700" aria-live="polite">
          <span className="font-semibold text-zinc-900 tabular-nums">
            {doneTotal} of {allKeys.length}
          </span>{' '}
          lines ticked off. Ticks stay on this device.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" className="h-11 sm:h-9" onClick={() => clear(allKeys)} disabled={doneTotal === 0}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" /> Clear ticks
          </Button>
          <Button variant="secondary" className="h-11 sm:h-9" onClick={onPrint}>
            <Printer className="h-4 w-4" aria-hidden="true" /> Print tickets
          </Button>
        </div>
      </div>

      {tickets.map((ticket) => {
        const done = ticket.lines.filter((line) => checked[line.key]).length
        const headingId = `cutlist-ticket-${ticket.wallId ?? 'project-wide'}`
        return (
          <section
            key={ticket.wallId ?? 'project-wide'}
            aria-labelledby={headingId}
            className="overflow-hidden rounded-xl border border-zinc-200/80 bg-white"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-zinc-100 px-4 py-3">
              <h3 id={headingId} className="text-base font-semibold text-zinc-900">
                {ticket.wallName}
              </h3>
              <p className="text-sm text-zinc-600 tabular-nums">
                {ticket.pieces} piece{ticket.pieces !== 1 ? 's' : ''} · {done} of {ticket.lines.length} lines done
              </p>
            </div>
            <ul className="divide-y divide-zinc-100">
              {ticket.lines.map((line) => {
                const isDone = Boolean(checked[line.key])
                return (
                  <li key={line.key}>
                    <label
                      className={`flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 ${isDone ? 'bg-zinc-50' : ''}`}
                    >
                      <input
                        type="checkbox"
                        className="h-6 w-6 shrink-0 cursor-pointer rounded border-zinc-400 accent-zinc-900"
                        checked={isDone}
                        onChange={() => toggle(line.key)}
                      />
                      <span className="w-12 shrink-0 text-right text-base font-bold text-zinc-900 tabular-nums">
                        {line.quantity} ×
                      </span>
                      <span className={`min-w-0 flex-1 text-sm ${isDone ? 'text-zinc-500 line-through' : 'text-zinc-800'}`}>
                        <span className="font-medium">{ROLE_LABELS[line.role]}</span>
                        {!line.inEstimate && (
                          <span title="Not counted in the material estimate">
                            {' '}
                            *<span className="sr-only"> (not counted in the material estimate)</span>
                          </span>
                        )}
                        <span className="block text-xs text-zinc-600">
                          <span className="font-mono">{line.sizeLabel}</span>
                          {line.openingName ? ` · ${line.openingName}` : ''}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 text-right text-base font-bold whitespace-nowrap tabular-nums ${
                          isDone ? 'text-zinc-500 line-through' : 'text-zinc-900'
                        }`}
                      >
                        {formatCutLength(line.lengthIn, system)}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
      {anyUncounted && (
        <p className="text-sm text-zinc-600">* Piece is not counted in the material estimate.</p>
      )}
    </div>
  )
}

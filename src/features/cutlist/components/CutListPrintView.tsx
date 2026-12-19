import { createPortal } from 'react-dom'
import type { MeasurementSystem, Project } from '../../../types/project'
import { DISCLAIMER } from '../../../data/constants'
import { formatCurrency } from '../../../utils/calculations'
import { CUT_LIST_LIMITS } from '../lib/exportCutList'
import {
  formatCutLength,
  formatPercent,
  formatRunLength,
  formatStockLength,
} from '../lib/format'
import { CUT_LIST_ASSUMPTIONS, ROLE_LABELS } from '../lib/pieces'
import { groupBoards, type CutListPlan, type CutListSettings, type WallTicket } from '../lib/plan'
import { BoardBar, HatchDefs } from './BoardBar'
import { SizeErrors } from './CuttingDiagrams'

const PRINT_HATCH_ID = 'cutlist-hatch-print'

export type CutListPrintMode = 'full' | 'tickets'

interface CutListPrintViewProps {
  project: Project
  plan: CutListPlan
  settings: CutListSettings
  /** 'tickets' prints only the crew checklists, one wall per page. */
  mode: CutListPrintMode
}

/** A wall's cut ticket as a tick-off checklist: an empty box per line for a pen. */
function TicketChecklist({ ticket, system }: { ticket: WallTicket; system: MeasurementSystem }) {
  return (
    <table className="cutlist-ticket-table">
      <thead>
        <tr>
          <th scope="col" style={{ width: '9mm' }}>Done</th>
          <th scope="col" style={{ width: '12mm' }}>Qty</th>
          <th scope="col">Cut length</th>
          <th scope="col">Piece</th>
          <th scope="col">Size</th>
          <th scope="col">Opening</th>
        </tr>
      </thead>
      <tbody>
        {ticket.lines.map((line) => (
          <tr key={line.key}>
            <td>
              <span className="cutlist-print-box" />
            </td>
            <td style={{ fontWeight: 700, fontSize: '11pt' }}>{line.quantity}</td>
            <td style={{ fontWeight: 700, fontSize: '11pt', whiteSpace: 'nowrap' }}>
              {formatCutLength(line.lengthIn, system)}
            </td>
            <td>
              {ROLE_LABELS[line.role]}
              {line.inEstimate ? '' : ' *'}
            </td>
            <td>{line.sizeLabel}</td>
            <td>{line.openingName ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * The printable sheet. It is portalled onto <body> and only shown by the
 * print stylesheet (cutlist.css), which also hides the app shell. One lumber
 * size per page; outlines, labels and hatching carry the meaning, so it reads
 * the same on a black-and-white printer.
 */
export function CutListPrintView({ project, plan, settings, mode }: CutListPrintViewProps) {
  const system = project.measurementSystem
  const { totals } = plan
  const date = new Date().toLocaleDateString()
  const anyUncounted = plan.tickets.some((ticket) => ticket.lines.some((line) => !line.inEstimate))

  if (mode === 'tickets') {
    return createPortal(
      <div className="cutlist-print-root" data-print-mode="tickets">
        {plan.tickets.map((ticket, index) => (
          <section key={ticket.wallId ?? 'project-wide'} className={index > 0 ? 'cutlist-print-page' : undefined}>
            <header style={{ borderBottom: '2px solid #000', paddingBottom: 6, marginBottom: 10 }}>
              <p style={{ fontSize: '9pt', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                FrameCalcPro · Wall cut ticket {index + 1} of {plan.tickets.length}
              </p>
              <h1 style={{ fontSize: '20pt', fontWeight: 800, margin: '2px 0' }}>{ticket.wallName}</h1>
              <p style={{ fontSize: '10pt' }}>
                {project.name} · {date} · {ticket.pieces} pieces · kerf {formatCutLength(settings.kerfIn, system)}
              </p>
            </header>
            <TicketChecklist ticket={ticket} system={system} />
            {anyUncounted && <p style={{ fontSize: '8pt', marginTop: 6 }}>* Piece is not counted in the material estimate.</p>}
            <p className="cutlist-avoid-break" style={{ fontSize: '10pt', marginTop: 18 }}>
              Cut by: ______________________ &nbsp; Checked by: ______________________ &nbsp; Date: ______________
            </p>
            <p style={{ fontSize: '7pt', marginTop: 10 }}>{DISCLAIMER}</p>
          </section>
        ))}
      </div>,
      document.body,
    )
  }

  return createPortal(
    <div className="cutlist-print-root" data-print-mode="full">
      <HatchDefs id={PRINT_HATCH_ID} />
      <header style={{ borderBottom: '2px solid #000', paddingBottom: 8, marginBottom: 12 }}>
        <p style={{ fontSize: '9pt', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
          FrameCalcPro · Cut List &amp; Lumber Order
        </p>
        <h1 style={{ fontSize: '18pt', fontWeight: 800, margin: '2px 0' }}>{project.name}</h1>
        <p style={{ fontSize: '9pt' }}>
          {date} · objective: {settings.objective === 'cost' ? 'lowest cost' : 'least waste'} · kerf{' '}
          {formatCutLength(settings.kerfIn, system)} · end trim {formatCutLength(settings.trimIn, system)}
        </p>
        <p style={{ fontSize: '10pt', fontWeight: 700, marginTop: 4 }}>
          {totals.boards} {totals.boards === 1 ? 'board' : 'boards'} to buy · {formatRunLength(totals.purchasedIn, system)} ·{' '}
          {formatCurrency(totals.cost)} · {formatPercent(totals.wastePercent)} waste
          {totals.inventoryBoards > 0 ? ` · plus ${totals.inventoryBoards} offcuts on hand` : ''}
        </p>
      </header>

      <section>
        <h2 style={{ fontSize: '12pt', fontWeight: 700, marginBottom: 4 }}>Shopping list</h2>
        {plan.shopping.length === 0 ? (
          <p style={{ fontSize: '10pt' }}>Nothing to buy.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Size</th>
                <th scope="col">Stock length</th>
                <th scope="col">Qty</th>
                <th scope="col">Unit price</th>
                <th scope="col">Line total</th>
                <th scope="col">Loaded</th>
              </tr>
            </thead>
            <tbody>
              {plan.shopping.map((line) => (
                <tr key={`${line.size}-${line.stockLengthIn}`}>
                  <td>{line.label}</td>
                  <td>{formatStockLength(line.stockLengthIn, system)}</td>
                  <td style={{ fontWeight: 700 }}>{line.quantity}</td>
                  <td>{formatCurrency(line.unitPrice)}</td>
                  <td>{formatCurrency(line.total)}</td>
                  <td style={{ width: 48 }}>
                    <span className="cutlist-print-box" />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2}>Total</th>
                <td style={{ fontWeight: 700 }}>{totals.boards}</td>
                <td />
                <td style={{ fontWeight: 700 }}>{formatCurrency(totals.cost)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        )}
      </section>

      {plan.sizes.map((size) => {
        const scaleMaxIn = size.boards.reduce((max, board) => Math.max(max, board.stockLengthIn), 0)
        const sizeTotals = size.result.totals
        return (
          <section key={size.size} className="cutlist-print-page" data-print-size={size.label}>
            <h2 style={{ fontSize: '14pt', fontWeight: 800 }}>{size.label} cutting diagrams</h2>
            <p style={{ fontSize: '9pt', marginBottom: 10 }}>
              {sizeTotals.boards} {sizeTotals.boards === 1 ? 'board' : 'boards'} to buy · {formatRunLength(sizeTotals.purchasedIn, system)} ·{' '}
              {formatPercent(sizeTotals.wastePercent)} waste
              {sizeTotals.inventoryBoards > 0 ? ` · ${sizeTotals.inventoryBoards} offcuts on hand used` : ''}. Heavy
              vertical lines are saw cuts (kerf not to scale); hatching is offcut. Longest cut first from
              one end.
            </p>
            <SizeErrors plan={size} system={system} />
            <div style={{ display: 'grid', gap: 14 }}>
              {groupBoards(size.boards).map((group) => (
                <BoardBar
                  key={group.key}
                  group={group}
                  scaleMaxIn={scaleMaxIn}
                  kerfIn={settings.kerfIn}
                  system={system}
                  hatchId={PRINT_HATCH_ID}
                  interactive={false}
                />
              ))}
            </div>
          </section>
        )
      })}

      <section className="cutlist-print-page">
        <h2 style={{ fontSize: '14pt', fontWeight: 800, marginBottom: 6 }}>Wall cut tickets</h2>
        {plan.tickets.map((ticket) => (
          <div key={ticket.wallId ?? 'project-wide'} className="cutlist-avoid-break" style={{ marginBottom: 14 }}>
            <h3 style={{ fontSize: '11pt', fontWeight: 700, marginBottom: 3 }}>
              {ticket.wallName} · {ticket.pieces} pieces
            </h3>
            <TicketChecklist ticket={ticket} system={system} />
          </div>
        ))}
        {anyUncounted && <p style={{ fontSize: '8pt' }}>* Piece is not counted in the material estimate.</p>}

        <div className="cutlist-avoid-break" style={{ marginTop: 14 }}>
          <h3 style={{ fontSize: '10pt', fontWeight: 700 }}>Assumptions and limits</h3>
          <ul style={{ fontSize: '8pt', paddingLeft: 16, listStyle: 'disc' }}>
            {[...CUT_LIST_ASSUMPTIONS, ...plan.notes, ...CUT_LIST_LIMITS].map((text, index) => (
              <li key={index}>{text}</li>
            ))}
          </ul>
          <p style={{ fontSize: '7pt', marginTop: 6 }}>{DISCLAIMER}</p>
        </div>
      </section>
    </div>,
    document.body,
  )
}

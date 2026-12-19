import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { DISCLAIMER } from '../../../data/constants'
import type { Project } from '../../../types/project'
import { formatNumber } from '../../../utils/calculations'
import { formatCutLength, formatPercent, formatRunLength, formatStockLength } from './format'
import { currencyCode, formatMoneyAscii } from './money'
import { CUT_LIST_ASSUMPTIONS, ROLE_LABELS, ROLE_SHORT_LABELS, type PieceRole } from './pieces'
import {
  formatBoardNumbers,
  groupBoards,
  layoutBoard,
  summarizeGroupCuts,
  type BoardGroup,
  type CutListPlan,
  type CutListSettings,
} from './plan'

export const CUT_LIST_LIMITS: string[] = [
  'The optimizer works on lengths only. It does not account for lumber defects, crown, warp or grade; buy and select boards accordingly.',
  'Framing assumptions follow the estimator. The plan is not a structural design and does not replace local code or engineering.',
]

function csvRow(cells: (string | number)[]): string {
  return cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
}

function fileStem(project: Project): string {
  return project.name.trim().replace(/\s+/g, '_') || 'project'
}

/** One row per cut, preceded by the shopping list. */
export function generateCutListCsv(project: Project, plan: CutListPlan, settings: CutListSettings): string {
  const system = project.measurementSystem
  const rows: string[] = [
    csvRow(['Project Name', project.name]),
    csvRow(['Measurement System', system]),
    csvRow(['Objective', settings.objective === 'cost' ? 'Minimise cost' : 'Minimise waste']),
    csvRow(['Saw Kerf (in)', formatNumber(settings.kerfIn, 4)]),
    csvRow(['End Trim per Board (in)', formatNumber(settings.trimIn, 4)]),
    csvRow(['Boards', plan.totals.boards]),
    csvRow(['Waste %', plan.totals.wastePercent.toFixed(2)]),
    csvRow(['Offcuts On Hand Used', plan.totals.inventoryBoards]),
    csvRow(['Lumber Cost', plan.totals.cost.toFixed(2)]),
    csvRow(['Currency', currencyCode()]),
    csvRow(['Generated On', new Date().toLocaleDateString()]),
    '',
    csvRow(['SHOPPING LIST']),
    csvRow(['Lumber Size', 'Stock Length', 'Stock Length (in)', 'Quantity', 'Unit Price', 'Line Total']),
  ]
  for (const line of plan.shopping) {
    rows.push(
      csvRow([
        line.label,
        formatStockLength(line.stockLengthIn, system),
        formatNumber(line.stockLengthIn, 3),
        line.quantity,
        line.unitPrice.toFixed(2),
        line.total.toFixed(2),
      ]),
    )
  }
  rows.push(
    '',
    csvRow(['CUT LIST']),
    csvRow([
      'Lumber Size',
      'Source',
      'Stock Length',
      'Stock Length (in)',
      'Board #',
      'Cut #',
      'Piece',
      'Cut Length',
      'Cut Length (in)',
      'Wall',
      'Opening',
      'Counted in Estimate',
      'Board Offcut (in)',
      'Offcut Reusable',
    ]),
  )
  for (const size of plan.sizes) {
    for (const board of size.boards) {
      board.cuts.forEach((cut, index) => {
        rows.push(
          csvRow([
            size.label,
            board.source === 'inventory' ? 'on hand' : 'buy',
            formatStockLength(board.stockLengthIn, system),
            formatNumber(board.stockLengthIn, 3),
            board.number,
            index + 1,
            ROLE_LABELS[cut.role],
            formatCutLength(cut.lengthIn, system),
            formatNumber(cut.lengthIn, 4),
            cut.wallName,
            cut.openingName ?? '',
            cut.inEstimate ? 'yes' : 'no',
            formatNumber(board.offcutIn, 4),
            board.offcutReusable ? 'yes' : 'no',
          ]),
        )
      })
    }
  }
  return rows.join('\n')
}

export function exportCutListCsv(project: Project, plan: CutListPlan, settings: CutListSettings): void {
  const blob = new Blob([generateCutListCsv(project, plan, settings)], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${fileStem(project)}_cut_list.csv`
  link.click()
  URL.revokeObjectURL(url)
}

/**
 * jsPDF's built-in fonts have no glyph for most currency symbols, so the PDF
 * prints the ISO code of whatever currency the app is formatting in.
 */
function pdfMoney(value: number): string {
  return formatMoneyAscii(value)
}

/** The built-in PDF fonts are Latin-1 only; anything else would print as garbage. */
function pdfText(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u00d7/g, 'x')
    .replace(/[^\x20-\x7e\u00a1-\u00ff]/g, '?')
}

type Rgb = [number, number, number]

/** Light tints that stay readable with black text, on screen and in grey. */
const ROLE_PDF_FILL: Record<PieceRole, Rgb> = {
  'common-stud': [250, 212, 162],
  'end-stud': [250, 212, 162],
  'corner-stud': [250, 212, 162],
  'additional-stud': [250, 212, 162],
  'king-stud': [252, 213, 121],
  'jack-stud': [255, 213, 217],
  'cripple-above': [233, 213, 255],
  'cripple-below': [233, 213, 255],
  'bottom-plate': [186, 230, 253],
  'top-plate': [199, 210, 254],
  header: [187, 247, 208],
  sill: [153, 246, 228],
  blocking: [228, 228, 231],
}

const PAGE_LEFT = 14
const PAGE_WIDTH = 182
const PAGE_BOTTOM = 280

/** 45-degree hatch clipped to a rectangle, drawn with plain line primitives. */
function hatchRect(doc: jsPDF, x: number, y: number, w: number, h: number, step = 1.6): void {
  for (let c = -h; c < w; c += step) {
    const from = Math.max(0, -c)
    const to = Math.min(h, w - c)
    if (to - from <= 0.05) continue
    doc.line(x + c + from, y + h - from, x + c + to, y + h - to)
  }
}

function describeRuns(group: BoardGroup, project: Project): string {
  const system = project.measurementSystem
  const parts = summarizeGroupCuts(group.cuts).map(
    (run) => `${run.count} x ${ROLE_SHORT_LABELS[run.role]} ${formatCutLength(run.lengthIn, system)}`,
  )
  if (group.offcutIn > 0) {
    parts.push(
      `offcut ${formatCutLength(group.offcutIn, system)}${group.offcutReusable ? ' (reusable)' : ''}`,
    )
  }
  return parts.join('  |  ')
}

function drawBoardGroup(
  doc: jsPDF,
  group: BoardGroup,
  y: number,
  scaleMaxIn: number,
  project: Project,
  settings: CutListSettings,
): number {
  const system = project.measurementSystem
  const barHeight = 7
  const scale = PAGE_WIDTH / scaleMaxIn
  const bar = layoutBoard(group, settings.kerfIn)

  doc.setFontSize(8)
  doc.setTextColor(24, 24, 27)
  doc.setFont('helvetica', 'bold')
  const onHand = group.source === 'inventory'
  const title = `${onHand ? formatCutLength(group.stockLengthIn, system) : formatStockLength(group.stockLengthIn, system)}  x ${group.count}`
  doc.text(title, PAGE_LEFT, y)
  const titleWidth = doc.getTextWidth(title)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(82, 82, 91)
  doc.text(
    `${onHand ? 'OFFCUT ON HAND, not bought  |  ' : ''}Board${group.count > 1 ? 's' : ''} ${formatBoardNumbers(group.boardNumbers)}`,
    PAGE_LEFT + Math.max(30, titleWidth + 4),
    y,
  )
  const top = y + 1.5

  doc.setLineWidth(0.2)
  doc.setDrawColor(39, 39, 42)
  for (const segment of bar.segments) {
    const x = PAGE_LEFT + segment.startIn * scale
    const w = segment.lengthIn * scale
    const fill = ROLE_PDF_FILL[segment.role]
    doc.setFillColor(fill[0], fill[1], fill[2])
    doc.rect(x, top, w, barHeight, 'FD')
    const label = formatCutLength(segment.lengthIn, system)
    doc.setFontSize(6.5)
    doc.setTextColor(24, 24, 27)
    if (doc.getTextWidth(label) + 1.5 <= w) {
      doc.text(label, x + w / 2, top + 3, { align: 'center' })
      const role = ROLE_SHORT_LABELS[segment.role]
      doc.setFontSize(5.5)
      if (doc.getTextWidth(role) + 1.5 <= w) doc.text(role, x + w / 2, top + 5.8, { align: 'center' })
    }
  }
  if (bar.offcutIn > 0) {
    const x = PAGE_LEFT + bar.offcutStartIn * scale
    const w = bar.offcutIn * scale
    doc.setFillColor(255, 255, 255)
    doc.rect(x, top, w, barHeight, 'FD')
    doc.setLineWidth(0.1)
    doc.setDrawColor(82, 82, 91)
    hatchRect(doc, x, top, w, barHeight)
  }
  if (bar.trimIn > 0) {
    doc.setFillColor(63, 63, 70)
    doc.rect(PAGE_LEFT + bar.trimStartIn * scale, top, bar.trimIn * scale, barHeight, 'F')
  }
  // Cut lines: the kerf is drawn as a heavier line, it is too thin to scale.
  doc.setLineWidth(0.45)
  doc.setDrawColor(24, 24, 27)
  for (const cutIn of bar.cutLinesIn) {
    const x = PAGE_LEFT + cutIn * scale
    doc.line(x, top - 0.4, x, top + barHeight + 0.4)
  }
  doc.setLineWidth(0.3)
  doc.rect(PAGE_LEFT, top, group.stockLengthIn * scale, barHeight, 'S')

  doc.setFontSize(6.5)
  doc.setTextColor(82, 82, 91)
  const lines = doc.splitTextToSize(describeRuns(group, project), PAGE_WIDTH) as string[]
  doc.text(lines, PAGE_LEFT, top + barHeight + 3)
  return top + barHeight + 3 + lines.length * 2.8 + 2.5
}

function lastTableY(doc: jsPDF, fallback: number): number {
  return (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback
}

/** Builds the cut list PDF: shopping list, cutting diagrams, per-wall tickets. */
export function buildCutListPdf(project: Project, plan: CutListPlan, settings: CutListSettings): jsPDF {
  const doc = new jsPDF()
  const system = project.measurementSystem
  let y = 18

  // Header branding, matching the estimate PDF.
  doc.setFontSize(22)
  doc.setTextColor(255, 95, 109)
  doc.text('FrameCalcPro', 14, y)
  doc.setFontSize(9)
  doc.setTextColor(161, 98, 7)
  doc.text('Cut List & Lumber Order', 66, y)

  y += 8
  doc.setFontSize(14)
  doc.setTextColor(24, 24, 27)
  doc.text(pdfText(project.name), 14, y)

  y += 6
  doc.setFontSize(8.5)
  doc.setTextColor(113, 113, 122)
  doc.text(
    `Objective: ${settings.objective === 'cost' ? 'minimise cost' : 'minimise waste'} | Kerf: ${formatCutLength(settings.kerfIn, system)} | End trim: ${formatCutLength(settings.trimIn, system)} | Date: ${new Date().toLocaleDateString()}`,
    14,
    y,
  )

  // Summary box.
  y += 6
  doc.setFillColor(255, 247, 240)
  doc.setDrawColor(254, 215, 170)
  doc.roundedRect(14, y, 182, 28, 2, 2, 'FD')
  doc.setFontSize(10)
  doc.setTextColor(225, 29, 72)
  doc.text('Order Summary', 18, y + 6)
  doc.setFontSize(8)
  doc.setTextColor(39, 39, 42)
  const t = plan.totals
  doc.text(
    `Boards to buy: ${t.boards}${t.inventoryBoards > 0 ? ` (+ ${t.inventoryBoards} on hand)` : ''}`,
    18,
    y + 13,
  )
  doc.text(`Lumber bought: ${formatRunLength(t.purchasedIn, system)}`, 18, y + 19)
  doc.text(`Lumber cost: ${pdfMoney(t.cost)}`, 18, y + 25)
  doc.text(`Waste: ${formatPercent(t.wastePercent)} (${formatRunLength(t.wasteIn, system)})`, 80, y + 13)
  doc.text(`Pieces to cut: ${t.pieces}`, 80, y + 19)
  doc.text(
    t.provenOptimal ? 'Plan is proven optimal' : `Within ${formatPercent(t.gapPercent)} of the lower bound`,
    80,
    y + 25,
  )
  doc.text(`Estimate's plan: ${plan.naive.boards} boards`, 140, y + 13)
  doc.text(`${formatRunLength(plan.naive.purchasedIn, system)}, ${pdfMoney(plan.naive.cost)}`, 140, y + 19)
  doc.text(`Waste ${formatPercent(plan.naive.wastePercent)}`, 140, y + 25)
  y += 34

  doc.setFontSize(10)
  doc.setTextColor(24, 24, 27)
  doc.text('Shopping List', 14, y)
  autoTable(doc, {
    startY: y + 2,
    head: [['Lumber Size', 'Stock Length', 'Qty', 'Unit Price', 'Line Total']],
    body: plan.shopping.map((line) => [
      line.label,
      formatStockLength(line.stockLengthIn, system),
      String(line.quantity),
      pdfMoney(line.unitPrice),
      pdfMoney(line.total),
    ]),
    foot: [['', '', String(t.boards), 'Total', pdfMoney(t.cost)]],
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255] },
    footStyles: { fillColor: [255, 247, 240], textColor: [24, 24, 27], fontStyle: 'bold' },
    columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
  })

  // Problems the crew must know about before buying.
  y = lastTableY(doc, y + 30) + 6
  for (const size of plan.sizes) {
    for (const error of size.result.errors) {
      const message =
        error.kind === 'no-stock'
          ? `${size.label}: no stock length is enabled, so nothing was planned for this size.`
          : `${size.label}: ${error.pieces.length} piece(s) are longer than the longest enabled stock (${formatCutLength(error.maxUsableIn, system)} usable) and are NOT in this order.`
      doc.setFontSize(8)
      doc.setTextColor(190, 18, 60)
      const lines = doc.splitTextToSize(message, PAGE_WIDTH) as string[]
      if (y + lines.length * 4 > PAGE_BOTTOM) {
        doc.addPage()
        y = 18
      }
      doc.text(lines, 14, y)
      y += lines.length * 4
    }
  }

  // Cutting diagrams, one lumber size per page.
  for (const size of plan.sizes) {
    if (size.boards.length === 0) continue
    doc.addPage()
    y = 18
    doc.setFontSize(12)
    doc.setTextColor(24, 24, 27)
    doc.text(`${size.label} Cutting Diagrams`, 14, y)
    doc.setFontSize(8)
    doc.setTextColor(113, 113, 122)
    const st = size.result.totals
    doc.text(
      `${st.boards} boards | ${formatRunLength(st.purchasedIn, system)} bought | waste ${formatPercent(st.wastePercent)} | heavy lines are saw cuts, hatching is offcut`,
      14,
      y + 5,
    )
    y += 12
    const scaleMaxIn = size.boards.reduce((max, board) => Math.max(max, board.stockLengthIn), 0)
    for (const group of groupBoards(size.boards)) {
      if (y + 22 > PAGE_BOTTOM) {
        doc.addPage()
        y = 18
      }
      y = drawBoardGroup(doc, group, y, scaleMaxIn, project, settings)
    }
  }

  // Per-wall cut tickets.
  if (plan.tickets.length > 0) {
    doc.addPage()
    y = 18
    doc.setFontSize(12)
    doc.setTextColor(24, 24, 27)
    doc.text('Wall Cut Tickets', 14, y)
    y += 4
    for (const ticket of plan.tickets) {
      if (y > 250) {
        doc.addPage()
        y = 18
      }
      doc.setFontSize(10)
      doc.setTextColor(24, 24, 27)
      doc.text(pdfText(`${ticket.wallName} (${ticket.pieces} pieces)`), 14, y + 5)
      autoTable(doc, {
        startY: y + 7,
        head: [['Done', 'Qty', 'Cut Length', 'Piece', 'Size', 'Opening']],
        body: ticket.lines.map((line) => [
          '',
          String(line.quantity),
          formatCutLength(line.lengthIn, system),
          `${ROLE_LABELS[line.role]}${line.inEstimate ? '' : ' *'}`,
          line.sizeLabel,
          pdfText(line.openingName ?? '-'),
        ]),
        styles: { fontSize: 8, cellPadding: 1.8 },
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255] },
        columnStyles: {
          0: { cellWidth: 12 },
          1: { halign: 'right', fontStyle: 'bold', cellWidth: 12 },
          2: { fontStyle: 'bold' },
        },
        // An empty tick box per line, so the page works as a crew checklist.
        didDrawCell: (data) => {
          if (data.section !== 'body' || data.column.index !== 0) return
          const side = 3
          doc.setDrawColor(24, 24, 27)
          doc.setLineWidth(0.3)
          doc.rect(data.cell.x + 2, data.cell.y + (data.cell.height - side) / 2, side, side, 'S')
        },
      })
      y = lastTableY(doc, y + 20) + 4
    }
    doc.setFontSize(7)
    doc.setTextColor(113, 113, 122)
    if (y > 275) {
      doc.addPage()
      y = 18
    }
    doc.text('* Piece is not counted in the material estimate.', 14, y + 2)
    y += 8
  }

  // Assumptions, limits, disclaimer.
  if (y > 220) {
    doc.addPage()
    y = 18
  }
  doc.setFontSize(10)
  doc.setTextColor(24, 24, 27)
  doc.text('Assumptions and Limits', 14, y)
  y += 5
  doc.setFontSize(7)
  doc.setTextColor(82, 82, 91)
  for (const text of [...CUT_LIST_ASSUMPTIONS, ...plan.notes, ...CUT_LIST_LIMITS]) {
    const lines = doc.splitTextToSize(pdfText(`- ${text}`), 180) as string[]
    if (y + lines.length * 3.4 > PAGE_BOTTOM) {
      doc.addPage()
      y = 18
    }
    doc.text(lines, 14, y)
    y += lines.length * 3.4 + 0.6
  }
  y += 4
  if (y > 270) {
    doc.addPage()
    y = 18
  }
  doc.setFontSize(6.5)
  doc.setTextColor(161, 161, 170)
  doc.text(doc.splitTextToSize(pdfText(DISCLAIMER), 180) as string[], 14, y)

  return doc
}

export function exportCutListPdf(project: Project, plan: CutListPlan, settings: CutListSettings): void {
  buildCutListPdf(project, plan, settings).save(`${fileStem(project)}_cut_list.pdf`)
}

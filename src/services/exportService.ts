import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { FramingEstimate } from '../types/estimate'
import type { Project } from '../types/project'
import { DISCLAIMER } from '../data/constants'
import { formatNumber } from '../utils/calculations'
import { formatMoneyForPdf, getCurrency, getCurrencyOption } from '../utils/currency'
import {
  feetToDisplayLength,
  formatLinear,
  getAreaUnitLabel,
  getLinearUnitLabel,
  sqFeetToDisplayArea,
} from '../utils/units'

const PROJECT_TYPE_LABELS: Record<string, string> = {
  residential: 'Residential',
  'multi-family': 'Multi-family',
  commercial: 'Commercial',
  'garage-adu': 'Garage / ADU',
  'addition-remodel': 'Addition / remodel',
  exterior: 'Exterior framing',
  interior: 'Interior framing',
  garage: 'Garage',
  basement: 'Basement',
  shed: 'Shed / outbuilding',
  custom: 'Custom framing',
}

export function formatProjectTypeLabel(project: Project): string {
  const raw = String(project.projectType)
  const base =
    PROJECT_TYPE_LABELS[raw] ??
    raw.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
  if (project.propertyConfig?.multiFamilyUnits && project.projectType === 'multi-family') {
    return `${base} (${project.propertyConfig.multiFamilyUnits} units)`
  }
  if (project.propertyConfig?.remodelScope && project.projectType === 'addition-remodel') {
    return `${base} (${project.propertyConfig.remodelScope} scope)`
  }
  if (project.propertyConfig?.garageDoorOpening && project.projectType === 'garage-adu') {
    return `${base} (garage door: ${project.propertyConfig.garageDoorOpening})`
  }
  return base
}

/** A file-system-safe base name derived from the project name. */
export function safeFileName(name: string): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[^\w\s.-]+/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 80)
  return cleaned || 'project'
}

function reportDate(date: Date): string {
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export interface ReportLine {
  category: string
  material: string
  size: string
  requiredQty: number
  orderQty: number
  /** Running length in the project's unit (ft or m); null when not applicable. */
  length: number | null
  unitCost: number
  totalCost: number
  edited: boolean
}

/**
 * Everything an exported estimate shows, in display units. The CSV, PDF and
 * print views are all built from this one object so they cannot disagree
 * with each other or with the screen.
 */
export interface EstimateReport {
  projectName: string
  propertyType: string
  unitsLabel: string
  lengthUnit: string
  currencyCode: string
  currencyLabel: string
  date: string
  wastePercent: number
  summary: { label: string; value: string }[]
  lines: ReportLine[]
  subtotal: number
  miscHardware: number
  estimatedTotal: number
  assumptions: string[]
  disclaimer: string
}

export function buildEstimateReport(
  project: Project,
  estimate: FramingEstimate,
  now: Date = new Date(),
): EstimateReport {
  const system = project.measurementSystem
  const lengthUnit = getLinearUnitLabel(system)
  const areaUnit = getAreaUnitLabel(system)
  const currency = getCurrencyOption(getCurrency())
  const { geometry, studBreakdown, plateBreakdown, headerBreakdowns, sheathing, blocking } = estimate

  const headerCount = headerBreakdowns.reduce((sum, h) => sum + h.quantity, 0)
  const headerFeet = headerBreakdowns.reduce((sum, h) => sum + h.linearFeet, 0)

  const summary = [
    { label: 'Walls', value: String(geometry.wallCount) },
    { label: 'Openings', value: String(geometry.openingCount) },
    {
      label: 'Total wall length',
      value: `${formatNumber(geometry.totalWallLength, 1)} ${system === 'imperial' ? 'ft' : 'm'}`,
    },
    {
      label: 'Gross wall area',
      value: `${formatNumber(geometry.totalWallAreaDisplay, 1)} ${areaUnit}`,
    },
    {
      label: 'Studs to order',
      value: `${studBreakdown.totalWithWaste} (${studBreakdown.totalRequired} before waste)`,
    },
    {
      label: 'Plates to order',
      value: `${plateBreakdown.totalWithWaste} boards (${formatNumber(plateBreakdown.totalLinearFeet, 1)} ${lengthUnit})`,
    },
    {
      label: 'Headers',
      value: headerCount > 0 ? `${headerCount} (${formatLinear(headerFeet, system)})` : 'None',
    },
    {
      label: 'Sheathing to order',
      value: sheathing
        ? `${sheathing.sheetsWithWaste} sheets ${sheathing.sheathingType.toUpperCase()} (net ${formatNumber(sqFeetToDisplayArea(sheathing.netArea, system), 1)} ${areaUnit})`
        : 'Not included',
    },
    {
      label: 'Blocking',
      value:
        blocking.boardsRequired > 0
          ? `${blocking.boardsRequired} boards (${formatLinear(blocking.linearFeet, system)})`
          : 'None',
    },
  ]

  return {
    projectName: project.name,
    propertyType: formatProjectTypeLabel(project),
    unitsLabel: system === 'imperial' ? 'Imperial (ft, in)' : 'Metric (m, mm)',
    lengthUnit,
    currencyCode: currency.code,
    currencyLabel: currency.label,
    date: reportDate(now),
    wastePercent: project.settings.wastePercent,
    summary,
    lines: estimate.materialLines.map((line) => ({
      category: line.category,
      material: line.material,
      size: line.size,
      requiredQty: line.quantity,
      orderQty: line.quantityWithWaste,
      length: line.linearFeet > 0 ? feetToDisplayLength(line.linearFeet, system) : null,
      unitCost: line.unitCost,
      totalCost: line.totalCost,
      edited: Boolean(line.isOverridden),
    })),
    subtotal: estimate.subtotal,
    miscHardware: estimate.miscHardware,
    estimatedTotal: estimate.estimatedTotal,
    assumptions: Object.values(estimate.assumptions),
    disclaimer: DISCLAIMER,
  }
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Quotes a cell and neutralises spreadsheet formulas in user-entered text. */
function csvCell(value: string | number): string {
  let text = String(value)
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

/** Plain decimal for spreadsheets: no currency symbol, no thousands separator. */
function csvNumber(value: number, decimals = 2): string {
  return (Number.isFinite(value) ? value : 0).toFixed(decimals)
}

function csvQty(value: number): string {
  return Number.isInteger(value) ? String(value) : csvNumber(value, 2)
}

export function generateCsvContent(
  project: Project,
  estimate: FramingEstimate,
  now: Date = new Date(),
): string {
  const report = buildEstimateReport(project, estimate, now)
  const code = report.currencyCode

  const rows: (string | number)[][] = [
    ['FrameCalcPro framing material estimate'],
    ['Project', report.projectName],
    ['Property type', report.propertyType],
    ['Units', report.unitsLabel],
    ['Currency', `${code} (amounts as entered; no conversion applied)`],
    ['Waste allowance', `${report.wastePercent}%`],
    ['Date', report.date],
    [],
    ['Summary'],
    ...report.summary.map((s) => [s.label, s.value]),
    [],
    [
      'Category',
      'Material',
      'Size',
      'Required qty',
      'Order qty (with waste)',
      `Length (${report.lengthUnit})`,
      `Unit cost (${code})`,
      `Total cost (${code})`,
      'Edited by hand',
    ],
  ]

  const numericRows: string[][] = report.lines.map((line) => [
    csvCell(line.category),
    csvCell(line.material),
    csvCell(line.size),
    csvQty(line.requiredQty),
    csvQty(line.orderQty),
    line.length === null ? '' : csvNumber(line.length),
    csvNumber(line.unitCost),
    csvNumber(line.totalCost),
    line.edited ? 'yes' : '',
  ])

  const totalRow = (label: string, value: number) =>
    ['', '', '', '', '', '', csvCell(label), csvNumber(value), ''].join(',')

  const tail: (string | number)[][] = [
    [],
    ['Assumptions'],
    ...report.assumptions.map((a) => [a]),
    [],
    ['Disclaimer', report.disclaimer],
  ]

  return [
    ...rows.map((row) => row.map(csvCell).join(',')),
    ...numericRows.map((row) => row.join(',')),
    totalRow('Subtotal', report.subtotal),
    totalRow('Misc hardware allowance', report.miscHardware),
    totalRow('Estimated total', report.estimatedTotal),
    ...tail.map((row) => row.map(csvCell).join(',')),
  ].join('\r\n')
}

/** Saves text as a file download. */
export function downloadTextFile(fileName: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Give the browser a moment to start the download before releasing the blob.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportToCsv(project: Project, estimate: FramingEstimate): void {
  // The BOM makes Excel read the file as UTF-8.
  downloadTextFile(
    `${safeFileName(project.name)}_takeoff.csv`,
    `\uFEFF${generateCsvContent(project, estimate)}`,
    'text/csv;charset=utf-8;',
  )
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

/**
 * jsPDF's built-in fonts cover Latin-1 only. Anything else (currency glyphs,
 * non-Latin scripts) would print as garbage, so it is replaced.
 */
function pdfText(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00D7/g, 'x')
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?')
}

export function buildEstimatePdf(
  project: Project,
  estimate: FramingEstimate,
  now: Date = new Date(),
): jsPDF {
  const report = buildEstimateReport(project, estimate, now)
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const left = 14
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const right = pageWidth - left
  const contentWidth = right - left
  const money = (value: number) => formatMoneyForPdf(value)
  let y = 18

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 18) {
      doc.addPage()
      y = 18
    }
  }

  // Title block
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(196, 38, 54)
  doc.text('FrameCalcPro', left, y)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(82, 82, 91)
  doc.text('Framing material estimate', right, y, { align: 'right' })

  y += 9
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(24, 24, 27)
  const titleLines = doc.splitTextToSize(pdfText(report.projectName), contentWidth) as string[]
  doc.text(titleLines, left, y)
  y += titleLines.length * 6.5

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(63, 63, 70)
  const metaLines = [
    `Date: ${report.date}    Property type: ${pdfText(report.propertyType)}`,
    `Units: ${report.unitsLabel}    Currency: ${report.currencyCode} (no conversion applied)    Waste allowance: ${report.wastePercent}%`,
  ]
  for (const line of metaLines) {
    doc.text(line, left, y)
    y += 4.6
  }

  // Total
  y += 3
  doc.setDrawColor(228, 228, 231)
  doc.setFillColor(250, 250, 250)
  doc.roundedRect(left, y, contentWidth, 16, 1.5, 1.5, 'FD')
  doc.setFontSize(9)
  doc.setTextColor(63, 63, 70)
  doc.text('Estimated material total', left + 4, y + 6.5)
  doc.setFontSize(8)
  doc.text(
    `Subtotal ${money(report.subtotal)} + misc hardware ${money(report.miscHardware)}`,
    left + 4,
    y + 11.5,
  )
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(24, 24, 27)
  doc.text(money(report.estimatedTotal), right - 4, y + 10.5, { align: 'right' })
  y += 22

  // Summary
  autoTable(doc, {
    startY: y,
    margin: { left, right: left },
    head: [['Summary', '']],
    body: report.summary.map((s) => [s.label, pdfText(s.value)]),
    theme: 'plain',
    styles: { fontSize: 8.5, cellPadding: { top: 1.3, bottom: 1.3, left: 2, right: 2 }, textColor: [39, 39, 42] },
    headStyles: { fontStyle: 'bold', fontSize: 10, textColor: [24, 24, 27] },
    columnStyles: { 0: { cellWidth: 48, textColor: [82, 82, 91] } },
  })
  y = lastTableY(doc, y) + 6

  // Takeoff
  autoTable(doc, {
    startY: y,
    margin: { left, right: left, bottom: 18 },
    head: [
      [
        'Category',
        'Material',
        'Size',
        'Required',
        'Order qty',
        `Length (${report.lengthUnit})`,
        `Unit cost (${report.currencyCode})`,
        `Total (${report.currencyCode})`,
      ],
    ],
    body: report.lines.map((line) => [
      pdfText(line.category),
      pdfText(line.material) + (line.edited ? ' *' : ''),
      pdfText(line.size),
      formatNumber(line.requiredQty, Number.isInteger(line.requiredQty) ? 0 : 2),
      formatNumber(line.orderQty, Number.isInteger(line.orderQty) ? 0 : 2),
      line.length === null ? '-' : formatNumber(line.length, 1),
      money(line.unitCost),
      money(line.totalCost),
    ]),
    foot: [
      [{ content: 'Subtotal', colSpan: 7, styles: { halign: 'right' } }, money(report.subtotal)],
      [
        { content: 'Misc hardware allowance', colSpan: 7, styles: { halign: 'right' } },
        money(report.miscHardware),
      ],
      [
        { content: 'Estimated total', colSpan: 7, styles: { halign: 'right' } },
        money(report.estimatedTotal),
      ],
    ],
    showFoot: 'lastPage',
    styles: { fontSize: 7.5, cellPadding: 1.8, textColor: [39, 39, 42], lineColor: [228, 228, 231], lineWidth: 0.1 },
    headStyles: { fillColor: [39, 39, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [244, 244, 245], textColor: [24, 24, 27], fontStyle: 'bold', halign: 'right' },
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
  })
  y = lastTableY(doc, y) + 4

  if (report.lines.some((line) => line.edited)) {
    ensureSpace(6)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(82, 82, 91)
    doc.text('* Quantity or unit cost edited by hand; not the calculated value.', left, y)
    y += 5
  }

  // Assumptions
  y += 3
  ensureSpace(14)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(24, 24, 27)
  doc.text('Assumptions', left, y)
  y += 5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(63, 63, 70)
  for (const assumption of report.assumptions) {
    const lines = doc.splitTextToSize(`- ${pdfText(assumption)}`, contentWidth) as string[]
    ensureSpace(lines.length * 3.8)
    doc.text(lines, left, y)
    y += lines.length * 3.8
  }

  // Disclaimer
  y += 4
  const disclaimerLines = doc.splitTextToSize(pdfText(report.disclaimer), contentWidth) as string[]
  ensureSpace(disclaimerLines.length * 3.6 + 6)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(24, 24, 27)
  doc.text('Disclaimer', left, y)
  y += 4
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(82, 82, 91)
  doc.text(disclaimerLines, left, y)

  // Page footers
  const pageCount = doc.getNumberOfPages()
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(113, 113, 122)
    const footerName = pdfText(report.projectName)
    doc.text(
      footerName.length > 60 ? `${footerName.slice(0, 57)}...` : footerName,
      left,
      pageHeight - 9,
    )
    doc.text(`Page ${page} of ${pageCount}`, right, pageHeight - 9, { align: 'right' })
  }

  doc.setProperties({ title: `${pdfText(report.projectName)} - framing estimate`, creator: 'FrameCalcPro' })
  return doc
}

function lastTableY(doc: jsPDF, fallback: number): number {
  return (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback
}

export function exportToPdf(project: Project, estimate: FramingEstimate): void {
  buildEstimatePdf(project, estimate).save(`${safeFileName(project.name)}_estimate.pdf`)
}

export function printEstimate(): void {
  window.print()
}

import { afterEach, describe, expect, it } from 'vitest'
import { createDemoProjectWithWallIds } from '../data/demoProject'
import { DISCLAIMER } from '../data/constants'
import { resetCurrencyCache, setCurrency } from '../utils/currency'
import { calculateFramingEstimate } from './framingCalculator'
import {
  buildEstimatePdf,
  buildEstimateReport,
  formatProjectTypeLabel,
  generateCsvContent,
  safeFileName,
} from './exportService'
import type { Project } from '../types/project'

const NOW = new Date('2026-03-05T10:00:00Z')

function demo(overrides: Partial<Project> = {}): Project {
  return { ...createDemoProjectWithWallIds(), ...overrides }
}

/** Minimal RFC 4180 parser so assertions look at cells, not substrings. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      i++
    } else cell += ch
  }
  row.push(cell)
  rows.push(row)
  return rows
}

afterEach(() => resetCurrencyCache())

describe('CSV export', () => {
  it('carries the project name, date, units, currency, assumptions and disclaimer', () => {
    const project = demo()
    const rows = parseCsv(generateCsvContent(project, calculateFramingEstimate(project), NOW))
    const value = (label: string) => rows.find((r) => r[0] === label)?.[1]

    expect(value('Project')).toBe(project.name)
    expect(value('Date')).toBe('05 Mar 2026')
    expect(value('Units')).toBe('Imperial (ft, in)')
    expect(value('Currency')).toMatch(/^INR \(.*no conversion/)
    expect(value('Waste allowance')).toBe('10%')
    expect(value('Disclaimer')).toBe(DISCLAIMER)
    expect(rows.some((r) => r[0] === 'Assumptions')).toBe(true)
  })

  it('has one row per takeoff line and totals that match the estimate exactly', () => {
    const project = demo()
    const estimate = calculateFramingEstimate(project)
    const rows = parseCsv(generateCsvContent(project, estimate, NOW))
    const headerIndex = rows.findIndex((r) => r[0] === 'Category')
    const header = rows[headerIndex]
    expect(header).toEqual([
      'Category',
      'Material',
      'Size',
      'Required qty',
      'Order qty (with waste)',
      'Length (LF)',
      'Unit cost (INR)',
      'Total cost (INR)',
      'Edited by hand',
    ])

    const lineRows = rows.slice(headerIndex + 1, headerIndex + 1 + estimate.materialLines.length)
    lineRows.forEach((row, i) => {
      const line = estimate.materialLines[i]
      expect(row[1]).toBe(line.material)
      expect(Number(row[4])).toBe(line.quantityWithWaste)
      expect(Number(row[7])).toBe(line.totalCost)
      // Money cells are plain decimals a spreadsheet can add up.
      expect(row[6]).toMatch(/^\d+\.\d{2}$/)
      expect(row[7]).toMatch(/^\d+\.\d{2}$/)
    })

    const sumOfLines = lineRows.reduce((sum, r) => sum + Number(r[7]), 0)
    const total = (label: string) => Number(rows.find((r) => r[6] === label)?.[7])
    expect(total('Subtotal')).toBe(estimate.subtotal)
    expect(sumOfLines).toBeCloseTo(estimate.subtotal, 2)
    expect(total('Misc hardware allowance')).toBe(estimate.miscHardware)
    expect(total('Estimated total')).toBe(estimate.estimatedTotal)
    expect(total('Estimated total')).toBe(175180)
  })

  it('follows the workspace currency and never prints a currency glyph', () => {
    setCurrency('USD')
    const project = demo()
    const csv = generateCsvContent(project, calculateFramingEstimate(project), NOW)
    expect(csv).toContain('"Unit cost (USD)"')
    expect(csv).toContain('"Total cost (USD)"')
    expect(csv).not.toMatch(/[₹$€£]/)
  })

  it('reports metric projects in metres', () => {
    const project = demo({
      measurementSystem: 'metric',
      walls: [{ id: 'w', name: 'Long wall', length: 30.48, height: 2.4384 }],
      openings: [],
    })
    const estimate = calculateFramingEstimate(project)
    const rows = parseCsv(generateCsvContent(project, estimate, NOW))
    expect(rows.find((r) => r[0] === 'Units')?.[1]).toBe('Metric (m, mm)')
    expect(rows.find((r) => r[0] === 'Total wall length')?.[1]).toBe('30.5 m')
    expect(rows.find((r) => r[0] === 'Gross wall area')?.[1]).toBe('74.3 sq m')
    const header = rows.find((r) => r[0] === 'Category')
    expect(header?.[5]).toBe('Length (m)')
    const bottomPlate = rows.find((r) => r[1] === 'Bottom Plate')
    expect(Number(bottomPlate?.[5])).toBeCloseTo(30.48, 2)
  })

  it('escapes quotes and neutralises spreadsheet formulas in user text', () => {
    const project = demo({
      name: '=HYPERLINK("http://x","Click")',
      customTakeoffLines: [
        { id: 'c1', category: 'Hardware', material: 'Bolt 1/2", galvanised', size: '+4', quantity: 2, linearFeet: 0, unitCost: 10 },
      ],
    })
    const csv = generateCsvContent(project, calculateFramingEstimate(project), NOW)
    const rows = parseCsv(csv)
    expect(rows.find((r) => r[0] === 'Project')?.[1]).toBe(`'=HYPERLINK("http://x","Click")`)
    const custom = rows.find((r) => r[1] === 'Bolt 1/2", galvanised')
    expect(custom?.[2]).toBe("'+4")
    expect(Number(custom?.[7])).toBe(20)
  })

  it('marks hand-edited lines', () => {
    const project = demo({ lineOverrides: { 'line-studs': { quantity: 200 } } })
    const rows = parseCsv(generateCsvContent(project, calculateFramingEstimate(project), NOW))
    const studs = rows.find((r) => r[1] === 'Wall Studs')
    expect(studs?.[4]).toBe('200')
    expect(studs?.[8]).toBe('yes')
  })
})

describe('PDF export', () => {
  // jsPDF writes uncompressed text operators, so the strings are in the output.
  const pdfString = (project: Project) =>
    buildEstimatePdf(project, calculateFramingEstimate(project), NOW).output()

  it('builds in Node with the project name, date, units, totals, assumptions and disclaimer', () => {
    const project = demo()
    const estimate = calculateFramingEstimate(project)
    const out = pdfString(project)

    expect(out.startsWith('%PDF-')).toBe(true)
    expect(out).toContain(`(${project.name})`)
    expect(out).toContain('05 Mar 2026')
    expect(out).toContain('Imperial \\(ft, in\\)')
    expect(out).toContain('(Estimated total)')
    expect(out).toContain('(INR 1,75,180.00)')
    expect(out).toContain('(Assumptions)')
    expect(out).toContain('(Disclaimer)')
    expect(out).toContain('not a substitute for structural engineering')
    expect(out).toContain('(Wall Studs)')
    expect(out).toContain(`(Page 1 of `)
    // Every takeoff line is in the document.
    for (const line of estimate.materialLines) {
      expect(out).toContain(line.material.replace(/[()\\]/g, '\\$&'))
    }
  })

  it('uses currency codes instead of glyphs the PDF font cannot draw', () => {
    for (const code of ['INR', 'EUR', 'GBP'] as const) {
      setCurrency(code)
      const out = pdfString(demo())
      expect(out).toContain(`(${code} `)
      expect(out).not.toMatch(/[₹€£]/)
    }
    setCurrency('USD')
    expect(pdfString(demo())).toContain('($1,75,180.00)'.replace('1,75,180', '175,180'))
  })

  it('replaces characters outside the PDF font instead of printing garbage', () => {
    const out = pdfString(demo({ name: 'Résidence “Été” — घर' }))
    // Latin-1 letters survive; curly quotes and dashes become plain ones;
    // scripts the font lacks become "?".
    expect(out).toContain('" - ??)')
    expect(out).not.toContain('“')
    expect(out).not.toContain('घ')
  })

  it('spans several pages for a long takeoff without losing the totals', () => {
    const customTakeoffLines = Array.from({ length: 120 }, (_, i) => ({
      id: `c${i}`,
      category: 'Hardware',
      material: `Custom item ${i + 1}`,
      size: 'each',
      quantity: 1,
      linearFeet: 0,
      unitCost: 1,
    }))
    const project = demo({ customTakeoffLines })
    const doc = buildEstimatePdf(project, calculateFramingEstimate(project), NOW)
    expect(doc.getNumberOfPages()).toBeGreaterThan(2)
    const out = doc.output()
    expect(out).toContain('(Custom item 120)')
    expect(out).toContain('(INR 1,75,300.00)')
    expect(out).toContain(`(Page ${doc.getNumberOfPages()} of ${doc.getNumberOfPages()})`)
  })
})

describe('report helpers', () => {
  it('summarises what the screen shows', () => {
    const project = demo()
    const estimate = calculateFramingEstimate(project)
    const report = buildEstimateReport(project, estimate, NOW)
    const value = (label: string) => report.summary.find((s) => s.label === label)?.value
    expect(value('Studs to order')).toBe('165 (150 before waste)')
    expect(value('Plates to order')).toBe('47 boards (420.0 LF)')
    expect(report.estimatedTotal).toBe(estimate.estimatedTotal)
    expect(report.lines).toHaveLength(estimate.materialLines.length)
  })

  it('makes safe file names', () => {
    expect(safeFileName('Smith Residence: Phase 2/3')).toBe('Smith_Residence_Phase_23')
    expect(safeFileName('../../etc/passwd')).toBe('....etcpasswd')
    expect(safeFileName('   ')).toBe('project')
    expect(safeFileName('घर')).toBe('project')
  })

  it('labels every project type in plain words', () => {
    expect(formatProjectTypeLabel(demo({ projectType: 'garage' }))).toBe('Garage')
    expect(formatProjectTypeLabel(demo({ projectType: 'addition-remodel', propertyConfig: {} }))).toBe(
      'Addition / remodel',
    )
    expect(formatProjectTypeLabel(demo({ projectType: 'something-new' as Project['projectType'] }))).toBe(
      'Something new',
    )
  })
})

import { describe, it, expect } from 'vitest'
import { demoProject } from '../../../data/demoProject'
import { calculateFramingEstimate } from '../../../services/framingCalculator'
import { formatCurrency } from '../../../utils/calculations'
import { buildCutListPdf, generateCutListCsv } from './exportCutList'
import { currencyCode, currencySymbol, formatMoneyAscii } from './money'
import { buildCutListPlan, defaultCutListSettings, type CutListPlan, type CutListSettings } from './plan'

const estimate = calculateFramingEstimate(demoProject)
const settings = defaultCutListSettings(demoProject)
const plan = buildCutListPlan(demoProject, estimate, settings)

/** RFC 4180 reader written for the test, independent of the writer. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let cellStarted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      quoted = true
      cellStarted = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
      cellStarted = true
    } else if (ch === '\n') {
      if (cellStarted || cell !== '') row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      cellStarted = false
    } else if (ch !== '\r') {
      cell += ch
    }
  }
  if (cellStarted || cell !== '') row.push(cell)
  if (row.length > 0) rows.push(row)
  return rows
}

interface ParsedCutList {
  header: Map<string, string>
  shopping: Record<string, string>[]
  cuts: Record<string, string>[]
}

function readSection(rows: string[][], title: string): Record<string, string>[] {
  const start = rows.findIndex((row) => row.length === 1 && row[0] === title)
  expect(start).toBeGreaterThanOrEqual(0)
  const columns = rows[start + 1]
  const records: Record<string, string>[] = []
  for (let i = start + 2; i < rows.length && rows[i].length > 0; i++) {
    expect(rows[i]).toHaveLength(columns.length)
    records.push(Object.fromEntries(columns.map((name, index) => [name, rows[i][index]])))
  }
  return records
}

function parseCutList(csv: string): ParsedCutList {
  const rows = parseCsv(csv)
  const firstBlank = rows.findIndex((row) => row.length === 0)
  const header = new Map(rows.slice(0, firstBlank).map((row) => [row[0], row[1]]))
  return { header, shopping: readSection(rows, 'SHOPPING LIST'), cuts: readSection(rows, 'CUT LIST') }
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function expectCsvMatchesPlan(csv: string, p: CutListPlan): void {
  const parsed = parseCutList(csv)
  const placed = sum(p.sizes.map((size) => sum(size.boards.map((board) => board.cuts.length))))

  // The header block repeats the figures shown in the summary cards.
  expect(Number(parsed.header.get('Boards'))).toBe(p.totals.boards)
  expect(Number(parsed.header.get('Lumber Cost'))).toBeCloseTo(p.totals.cost, 2)
  expect(Number(parsed.header.get('Waste %'))).toBeCloseTo(p.totals.wastePercent, 2)
  expect(Number(parsed.header.get('Offcuts On Hand Used'))).toBe(p.totals.inventoryBoards)
  expect(parsed.header.get('Currency')).toBe(currencyCode())

  // Shopping list: quantities and money add up to the totals on screen.
  expect(parsed.shopping).toHaveLength(p.shopping.length)
  expect(sum(parsed.shopping.map((line) => Number(line['Quantity'])))).toBe(p.totals.boards)
  expect(sum(parsed.shopping.map((line) => Number(line['Line Total'])))).toBeCloseTo(p.totals.cost, 2)
  for (const line of parsed.shopping) {
    expect(Number(line['Quantity']) * Number(line['Unit Price'])).toBeCloseTo(Number(line['Line Total']), 2)
  }
  expect(
    sum(parsed.shopping.map((line) => Number(line['Quantity']) * Number(line['Stock Length (in)']))),
  ).toBeCloseTo(p.totals.purchasedIn, 2)

  // Cut list: one row per placed piece, lengths add up to the length used.
  expect(parsed.cuts).toHaveLength(placed)
  expect(sum(parsed.cuts.map((cut) => Number(cut['Cut Length (in)'])))).toBeCloseTo(p.totals.usedIn, 1)

  // Distinct boards per source match the order and the offcuts used.
  const boardKeys = (source: string) =>
    new Set(
      parsed.cuts
        .filter((cut) => cut['Source'] === source)
        .map((cut) => `${cut['Lumber Size']}#${cut['Board #']}`),
    ).size
  expect(boardKeys('buy')).toBe(p.totals.boards)
  expect(boardKeys('on hand')).toBe(p.totals.inventoryBoards)

  // Cut numbers restart at 1 on every board and have no gaps.
  const perBoard = new Map<string, number[]>()
  for (const cut of parsed.cuts) {
    const key = `${cut['Lumber Size']}#${cut['Board #']}`
    perBoard.set(key, [...(perBoard.get(key) ?? []), Number(cut['Cut #'])])
  }
  for (const numbers of perBoard.values()) {
    expect(numbers).toEqual(numbers.map((_, index) => index + 1))
  }
}

describe('cut list CSV', () => {
  it('parses back to the totals shown on screen', () => {
    expect(plan.totals.boards).toBeGreaterThan(0)
    expectCsvMatchesPlan(generateCutListCsv(demoProject, plan, settings), plan)
  })

  it('still adds up with offcuts on hand, a custom stock length and the cost objective', () => {
    const first = plan.sizes[0].size
    const custom: CutListSettings = {
      ...settings,
      objective: 'cost',
      trimIn: 0.25,
      inventory: [{ size: first, lengthIn: 100, quantity: 6 }],
      stock: {
        ...settings.stock,
        [first]: [
          ...settings.stock[first],
          { lengthIn: 108, enabled: true, price: 410, custom: true },
        ].sort((a, b) => a.lengthIn - b.lengthIn),
      },
    }
    const customPlan = buildCutListPlan(demoProject, estimate, custom)
    expect(customPlan.totals.inventoryBoards).toBeGreaterThan(0)
    expectCsvMatchesPlan(generateCutListCsv(demoProject, customPlan, custom), customPlan)
  })

  it('escapes quotes and commas so names survive a round trip', () => {
    const awkward = {
      ...demoProject,
      name: 'Smith "Lake" House, phase 2',
      walls: demoProject.walls.map((wall, index) =>
        index === 0 ? { ...wall, name: 'North, "front" wall' } : wall,
      ),
    }
    const awkwardPlan = buildCutListPlan(awkward, calculateFramingEstimate(awkward), settings)
    const parsed = parseCutList(generateCutListCsv(awkward, awkwardPlan, settings))
    expect(parsed.header.get('Project Name')).toBe('Smith "Lake" House, phase 2')
    expect(parsed.cuts.some((cut) => cut['Wall'] === 'North, "front" wall')).toBe(true)
    // Inch marks in imperial lengths are data, not delimiters.
    expect(parsed.cuts.some((cut) => /^\d+' \d/.test(cut['Cut Length']) && cut['Cut Length'].endsWith('"'))).toBe(true)
  })
})

describe('cut list PDF', () => {
  it('has a summary page, a page per lumber size and the wall tickets', () => {
    const doc = buildCutListPdf(demoProject, plan, settings)
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1 + plan.sizes.length + 1)
    expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(10000)
  })

  it('carries the project name, every lumber size and the order total as text', () => {
    const raw = buildCutListPdf(demoProject, plan, settings).output()
    expect(raw).toContain(demoProject.name)
    for (const size of plan.sizes) expect(raw).toContain(size.label)
    for (const wall of demoProject.walls) expect(raw).toContain(wall.name)
    // Money is written with the ISO code, formatted the way the screen groups it.
    expect(raw).toContain(formatMoneyAscii(plan.totals.cost))
    // Vector diagrams: filled rectangles, not an embedded image.
    expect((raw.match(/ re\b/g) ?? []).length).toBeGreaterThan(plan.totals.boards / 4)
    expect(raw).not.toContain('/Subtype /Image')
  })
})

describe('currency taken from formatCurrency', () => {
  const usd = (value: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value)
  const eur = (value: number) =>
    new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(value)
  const inr = (value: number) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value)

  it('reads the code and symbol from whatever the formatter prints', () => {
    expect(currencyCode(usd)).toBe('USD')
    expect(currencySymbol(usd)).toBe('$')
    expect(currencyCode(eur)).toBe('EUR')
    expect(currencyCode(inr)).toBe('INR')
  })

  it('agrees with the app formatter and keeps its digit grouping', () => {
    const shown = formatCurrency(175180.5)
    const ascii = formatMoneyAscii(175180.5)
    expect(ascii.startsWith(`${currencyCode()} `)).toBe(true)
    expect(ascii.replace(/[^\d.,]/g, '')).toBe(shown.replace(/[^\d.,]/g, ''))
    expect(ascii).toMatch(/^[\x20-\x7e]+$/)
  })

  it('writes ASCII-only money for any currency and keeps the sign', () => {
    expect(formatMoneyAscii(1234.5, usd)).toBe('USD 1,234.50')
    expect(formatMoneyAscii(1234.5, eur)).toBe('EUR 1.234,50')
    expect(formatMoneyAscii(-20, usd)).toBe('-USD 20.00')
    expect(formatMoneyAscii(123456.78, inr)).toBe('INR 1,23,456.78')
  })
})

import { describe, it, expect } from 'vitest'
import { demoProject } from '../../../data/demoProject'
import { calculateFramingEstimate } from '../../../services/framingCalculator'
import type { Project } from '../../../types/project'
import {
  MAX_CUSTOM_STOCK_ROWS,
  MAX_INVENTORY_QUANTITY,
  MAX_INVENTORY_ROWS,
  addInventoryRow,
  addStockRow,
  buildCutListPlan,
  defaultCutListSettings,
  diffCutListSettings,
  inventoryRowError,
  normalizeCutListSettings,
  stockLengthError,
  type CutListSettings,
  type InventoryRow,
  type StockRow,
} from './plan'

const estimate = calculateFramingEstimate(demoProject)
const defaults = defaultCutListSettings(demoProject)
const basePlan = buildCutListPlan(demoProject, estimate, defaults)
const firstSize = basePlan.sizes[0].size

function placedPieces(plan: ReturnType<typeof buildCutListPlan>): string[] {
  return plan.sizes.flatMap((size) => size.boards.flatMap((board) => board.cuts.map((cut) => cut.id)))
}

describe('custom stock lengths', () => {
  const rows: StockRow[] = defaults.stock[firstSize]

  it('rejects lengths that are missing, out of range or already listed', () => {
    expect(stockLengthError(rows, Number.NaN)).not.toBeNull()
    expect(stockLengthError(rows, 0)).not.toBeNull()
    expect(stockLengthError(rows, -12)).not.toBeNull()
    expect(stockLengthError(rows, 2)).not.toBeNull()
    expect(stockLengthError(rows, 5000)).not.toBeNull()
    expect(stockLengthError(rows, rows[0].lengthIn)).toMatch(/already/)
    expect(stockLengthError(rows, 108)).toBeNull()
  })

  it('adds a length once, flagged as custom and sorted shortest first', () => {
    const added = addStockRow(rows, 108, 412.345)
    expect(added).toHaveLength(rows.length + 1)
    const row = added.find((r) => r.lengthIn === 108)
    expect(row).toEqual({ lengthIn: 108, enabled: true, price: 412.35, custom: true })
    expect(added.map((r) => r.lengthIn)).toEqual([...added.map((r) => r.lengthIn)].sort((a, b) => a - b))
    // A second add of the same length changes nothing.
    expect(addStockRow(added, 108, 1)).toBe(added)
    // A negative price is clamped rather than stored.
    expect(addStockRow(rows, 110, -5).find((r) => r.lengthIn === 110)?.price).toBe(0)
  })

  it('stops at the custom length limit', () => {
    let current = rows
    for (let i = 0; i < MAX_CUSTOM_STOCK_ROWS + 3; i++) current = addStockRow(current, 30 + i, 1)
    expect(current.filter((r) => r.custom)).toHaveLength(MAX_CUSTOM_STOCK_ROWS)
    expect(stockLengthError(current, 77)).toMatch(/custom lengths/)
  })

  it('is used by the plan and shows up in the shopping list', () => {
    // A 91.5 in board at a token price: the cost objective should pick it for studs.
    const stud = basePlan.sizes[0].pieces.reduce((best, piece) => Math.max(best, piece.lengthIn), 0)
    const lengthIn = Math.ceil(stud) + 0.5
    const settings: CutListSettings = {
      ...defaults,
      objective: 'cost',
      stock: { ...defaults.stock, [firstSize]: addStockRow(rows, lengthIn, 1) },
    }
    const plan = buildCutListPlan(demoProject, estimate, settings)
    expect(placedPieces(plan).sort()).toEqual(placedPieces(basePlan).sort())
    expect(plan.shopping.some((line) => line.size === firstSize && line.stockLengthIn === lengthIn)).toBe(true)
    const baseCost = buildCutListPlan(demoProject, estimate, { ...defaults, objective: 'cost' }).totals.cost
    expect(plan.totals.cost).toBeLessThan(baseCost)
  })

  it('survives a save and reload, including a disabled custom row', () => {
    const stock = addStockRow(rows, 108, 400).map((r) => (r.lengthIn === 108 ? { ...r, enabled: false } : r))
    const settings: CutListSettings = { ...defaults, stock: { ...defaults.stock, [firstSize]: stock } }
    const stored: unknown = JSON.parse(JSON.stringify(diffCutListSettings(settings, demoProject)))
    const restored = normalizeCutListSettings(stored, demoProject)
    expect(restored.stock[firstSize].find((r) => r.lengthIn === 108)).toEqual({
      lengthIn: 108,
      enabled: false,
      price: 400,
      custom: true,
    })
  })
})

describe('offcuts on hand: settings', () => {
  it('validates the length and the quantity', () => {
    expect(inventoryRowError(Number.NaN, 1)).not.toBeNull()
    expect(inventoryRowError(0, 1)).not.toBeNull()
    expect(inventoryRowError(3, 1)).not.toBeNull()
    expect(inventoryRowError(60, 0)).not.toBeNull()
    expect(inventoryRowError(60, 1.5)).not.toBeNull()
    expect(inventoryRowError(60, MAX_INVENTORY_QUANTITY + 1)).not.toBeNull()
    expect(inventoryRowError(60, 3)).toBeNull()
  })

  it('merges boards of the same size and length and caps the quantity', () => {
    let rows: InventoryRow[] = []
    rows = addInventoryRow(rows, { size: firstSize, lengthIn: 60, quantity: 2 })
    rows = addInventoryRow(rows, { size: firstSize, lengthIn: 60, quantity: 3 })
    expect(rows).toEqual([{ size: firstSize, lengthIn: 60, quantity: 5 }])
    rows = addInventoryRow(rows, { size: firstSize, lengthIn: 60, quantity: MAX_INVENTORY_QUANTITY })
    expect(rows[0].quantity).toBe(MAX_INVENTORY_QUANTITY)
    // An invalid row is ignored.
    expect(addInventoryRow(rows, { size: firstSize, lengthIn: 60, quantity: 0 })).toBe(rows)
  })

  it('stops at the row limit', () => {
    let rows: InventoryRow[] = []
    for (let i = 0; i < MAX_INVENTORY_ROWS + 5; i++) {
      rows = addInventoryRow(rows, { size: firstSize, lengthIn: 20 + i, quantity: 1 })
    }
    expect(rows).toHaveLength(MAX_INVENTORY_ROWS)
  })

  it('drops damaged rows when stored settings are read back', () => {
    const restored = normalizeCutListSettings(
      {
        inventory: [
          { size: firstSize, lengthIn: 60, quantity: 2.9 },
          { size: 'not-a-size', lengthIn: 60, quantity: 1 },
          { size: firstSize, lengthIn: 'long', quantity: 1 },
          { size: firstSize, lengthIn: 60000, quantity: 1 },
          null,
          'junk',
        ],
      },
      demoProject,
    )
    expect(restored.inventory).toEqual([{ size: firstSize, lengthIn: 60, quantity: 2 }])
  })
})

describe('offcuts on hand: plan', () => {
  const inventory: InventoryRow[] = [{ size: firstSize, lengthIn: 100, quantity: 10 }]

  for (const objective of ['waste', 'cost'] as const) {
    it(`uses them first, keeps every piece and never costs more (${objective})`, () => {
      const without = buildCutListPlan(demoProject, estimate, { ...defaults, objective })
      const plan = buildCutListPlan(demoProject, estimate, { ...defaults, objective, inventory })
      expect(placedPieces(plan).sort()).toEqual(placedPieces(without).sort())
      expect(new Set(placedPieces(plan)).size).toBe(placedPieces(plan).length)
      expect(plan.totals.inventoryBoards).toBeGreaterThan(0)
      expect(plan.totals.inventoryBoards).toBeLessThanOrEqual(10)
      expect(plan.totals.inventoryIn).toBe(plan.totals.inventoryBoards * 100)
      expect(plan.totals.cost).toBeLessThanOrEqual(without.totals.cost)
      expect(plan.totals.boards).toBeLessThanOrEqual(without.totals.boards)
    })
  }

  it('keeps offcuts out of the shopping list and the order total', () => {
    const plan = buildCutListPlan(demoProject, estimate, { ...defaults, inventory })
    const bought = plan.sizes.flatMap((size) => size.boards.filter((board) => board.source === 'purchased'))
    const onHand = plan.sizes.flatMap((size) => size.boards.filter((board) => board.source === 'inventory'))
    expect(onHand.every((board) => board.price === 0 && board.stockLengthIn === 100)).toBe(true)
    expect(plan.shopping.reduce((sum, line) => sum + line.quantity, 0)).toBe(bought.length)
    expect(plan.shopping.some((line) => line.stockLengthIn === 100)).toBe(false)
    expect(plan.shopping.reduce((sum, line) => sum + line.total, 0)).toBeCloseTo(plan.totals.cost, 2)
    expect(plan.totals.boards).toBe(bought.length)
  })

  it('only offers an offcut to its own lumber size', () => {
    const other = basePlan.sizes.length > 1 ? basePlan.sizes[1].size : firstSize
    const plan = buildCutListPlan(demoProject, estimate, {
      ...defaults,
      inventory: [{ size: other, lengthIn: 100, quantity: 4 }],
    })
    for (const size of plan.sizes) {
      if (size.size === other) continue
      expect(size.boards.every((board) => board.source === 'purchased')).toBe(true)
    }
  })
})

describe('edge cases', () => {
  it('gives an empty, error-free plan for a project with no walls', () => {
    const empty: Project = { ...demoProject, walls: [], openings: [] }
    const plan = buildCutListPlan(empty, calculateFramingEstimate(empty), defaultCutListSettings(empty))
    expect(plan.pieces).toHaveLength(0)
    expect(plan.totals.boards).toBe(0)
    expect(plan.totals.cost).toBe(0)
    expect(plan.shopping).toHaveLength(0)
  })

  it('reports pieces that are longer than every enabled stock length instead of dropping them', () => {
    const shortOnly: CutListSettings = {
      ...defaults,
      stock: {
        ...defaults.stock,
        // Only a 5 ft board is on offer: studs and plates cannot come out of it.
        [firstSize]: addStockRow(
          defaults.stock[firstSize].map((row) => ({ ...row, enabled: false })),
          60,
          100,
        ),
      },
    }
    const plan = buildCutListPlan(demoProject, estimate, shortOnly)
    const size = plan.sizes.find((s) => s.size === firstSize)
    expect(size).toBeDefined()
    if (!size) return
    const shortest = 60
    const tooLong = size.pieces.filter((piece) => piece.lengthIn > shortest).length
    expect(tooLong).toBeGreaterThan(0)
    expect(size.unplacedPieces).toBe(tooLong)
    expect(plan.hasErrors).toBe(true)
    const placed = size.boards.reduce((sum, board) => sum + board.cuts.length, 0)
    expect(placed + size.unplacedPieces).toBe(size.pieces.length)
  })

  it('plans a metric project with metric stock lengths', () => {
    const metric: Project = {
      ...demoProject,
      measurementSystem: 'metric',
      walls: demoProject.walls.map((wall) => ({ ...wall, length: 9, height: 2.7 })),
      // Openings are entered in millimetres on a metric project.
      openings: demoProject.openings.map((opening) => ({ ...opening, width: 900, height: 1200 })),
    }
    const settings = defaultCutListSettings(metric)
    const lengthsMm = settings.stock[firstSize].map((row) => Math.round(row.lengthIn * 25.4))
    expect(lengthsMm).toEqual([2400, 3000, 3600, 4200, 4800])
    const plan = buildCutListPlan(metric, calculateFramingEstimate(metric), settings)
    expect(plan.hasErrors).toBe(false)
    expect(plan.totals.boards).toBeGreaterThan(0)
    for (const size of plan.sizes) {
      for (const board of size.boards) {
        const used = board.cuts.reduce((sum, cut) => sum + cut.lengthIn, 0)
        expect(used).toBeLessThanOrEqual(board.stockLengthIn + 1e-6)
      }
    }
  })
})

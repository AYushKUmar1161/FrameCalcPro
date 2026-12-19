import { describe, it, expect } from 'vitest'
import {
  optimizeCuts,
  type InventoryBoard,
  type Objective,
  type OptimizePiece,
  type OptimizeResult,
  type StockLength,
} from './optimize'

const STOCK: StockLength[] = [
  { lengthIn: 96, price: 8 },
  { lengthIn: 120, price: 10 },
  { lengthIn: 144, price: 12 },
  { lengthIn: 192, price: 16 },
]

function makePieces(lengths: number[]): OptimizePiece[] {
  return lengths.map((lengthIn, index) => ({ id: `p${index}`, lengthIn }))
}

/** Deterministic generator: the tests never depend on Math.random. */
function lcg(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function sameLength(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-6
}

/** Every piece is on exactly one board, no board is over-filled, no offcut is used twice. */
function expectValidPlan(
  result: OptimizeResult,
  pieces: OptimizePiece[],
  inventory: InventoryBoard[],
  kerfIn: number,
  trimIn: number,
): void {
  const placed = result.boards.flatMap((board) => board.cuts.map((cut) => cut.id))
  const skipped = result.errors.flatMap((error) =>
    error.kind === 'over-length' ? error.pieces.map((p) => p.id) : [],
  )
  expect([...placed, ...skipped].sort()).toEqual(pieces.map((p) => p.id).sort())
  expect(new Set(placed).size).toBe(placed.length)

  const byId = new Map(pieces.map((p) => [p.id, p.lengthIn]))
  for (const board of result.boards) {
    expect(board.cuts.length).toBeGreaterThan(0)
    let used = 0
    for (const cut of board.cuts) {
      expect(cut.lengthIn).toBe(byId.get(cut.id))
      used += cut.lengthIn
    }
    expect(used + (board.cuts.length - 1) * kerfIn).toBeLessThanOrEqual(
      board.stockLengthIn - trimIn + 1e-9,
    )
    expect(board.usedIn + board.kerfLossIn + board.offcutIn + board.trimIn).toBeCloseTo(
      board.stockLengthIn,
      6,
    )
    if (board.source === 'inventory') {
      expect(board.price).toBe(0)
      expect(inventory.some((row) => sameLength(row.lengthIn, board.stockLengthIn))).toBe(true)
    } else {
      expect(STOCK.some((row) => sameLength(row.lengthIn, board.stockLengthIn))).toBe(true)
    }
  }

  // No more boards of a length are taken from the rack than are on it.
  const onHand = result.boards.filter((board) => board.source === 'inventory')
  for (const row of inventory) {
    const available = inventory
      .filter((other) => sameLength(other.lengthIn, row.lengthIn))
      .reduce((sum, other) => sum + other.quantity, 0)
    const taken = onHand.filter((board) => sameLength(board.stockLengthIn, row.lengthIn)).length
    expect(taken).toBeLessThanOrEqual(available)
  }

  // Totals: only bought boards are in the order and in the cost.
  const bought = result.boards.filter((board) => board.source === 'purchased')
  expect(result.totals.boards).toBe(bought.length)
  expect(result.totals.inventoryBoards).toBe(onHand.length)
  expect(result.totals.cost).toBeCloseTo(
    bought.reduce((sum, board) => sum + board.price, 0),
    6,
  )
  expect(result.totals.purchasedIn).toBeCloseTo(
    bought.reduce((sum, board) => sum + board.stockLengthIn, 0),
    6,
  )
  expect(result.totals.inventoryIn).toBeCloseTo(
    onHand.reduce((sum, board) => sum + board.stockLengthIn, 0),
    6,
  )
}

describe('offcuts on hand', () => {
  it('cuts from an offcut on hand before buying anything', () => {
    const pieces = makePieces([40, 30])
    const inventory = [{ lengthIn: 75, quantity: 1 }]
    const result = optimizeCuts(pieces, STOCK, { kerfIn: 0.125, inventory })
    expectValidPlan(result, pieces, inventory, 0.125, 0)
    expect(result.totals.boards).toBe(0)
    expect(result.totals.cost).toBe(0)
    expect(result.boards).toHaveLength(1)
    expect(result.boards[0].source).toBe('inventory')
    expect(result.boards[0].stockLengthIn).toBe(75)
    // One kerf between the pieces, and one more to free the offcut.
    expect(result.boards[0].kerfLossIn).toBeGreaterThanOrEqual(0.125)
    expect(result.boards[0].kerfLossIn).toBeLessThanOrEqual(0.25)
    expect(result.boards[0].offcutIn).toBeCloseTo(75 - 70 - result.boards[0].kerfLossIn, 6)
  })

  it('buys only what the offcuts cannot cover', () => {
    // Three 60 in pieces: two offcuts take one each, one 8 ft board is bought.
    const pieces = makePieces([60, 60, 60])
    const inventory = [{ lengthIn: 62, quantity: 2 }]
    const result = optimizeCuts(pieces, STOCK, { kerfIn: 0.125, inventory, objective: 'cost' })
    expectValidPlan(result, pieces, inventory, 0.125, 0)
    expect(result.totals.inventoryBoards).toBe(2)
    expect(result.totals.boards).toBe(1)
    expect(result.totals.cost).toBe(8)
  })

  it('never uses an offcut more often than its quantity', () => {
    const pieces = makePieces([50, 50, 50, 50, 50])
    const inventory = [{ lengthIn: 51, quantity: 2 }]
    const result = optimizeCuts(pieces, STOCK, { kerfIn: 0.125, inventory })
    expectValidPlan(result, pieces, inventory, 0.125, 0)
    expect(result.totals.inventoryBoards).toBe(2)
  })

  it('leaves an offcut alone when no piece fits on it', () => {
    const pieces = makePieces([90, 90])
    const inventory = [{ lengthIn: 40, quantity: 5 }]
    const result = optimizeCuts(pieces, STOCK, { kerfIn: 0.125, inventory })
    expectValidPlan(result, pieces, inventory, 0.125, 0)
    expect(result.totals.inventoryBoards).toBe(0)
    expect(result.totals.boards).toBeGreaterThan(0)
  })

  it('applies the end trim to offcuts as well', () => {
    // 48 in piece on a 48.5 in offcut: fits with no trim, not with a 1 in trim.
    const pieces = makePieces([48])
    const inventory = [{ lengthIn: 48.5, quantity: 1 }]
    const fits = optimizeCuts(pieces, STOCK, { inventory, trimIn: 0 })
    expect(fits.totals.inventoryBoards).toBe(1)
    const trimmed = optimizeCuts(pieces, STOCK, { inventory, trimIn: 1 })
    expectValidPlan(trimmed, pieces, inventory, 0.125, 1)
    expect(trimmed.totals.inventoryBoards).toBe(0)
    expect(trimmed.totals.boards).toBe(1)
  })

  it('can place a piece that is longer than any stock on a long offcut', () => {
    const pieces = makePieces([200])
    const none = optimizeCuts(pieces, STOCK, {})
    expect(none.errors.some((error) => error.kind === 'over-length')).toBe(true)
    const inventory = [{ lengthIn: 204, quantity: 1 }]
    const result = optimizeCuts(pieces, STOCK, { inventory })
    expectValidPlan(result, pieces, inventory, 0.125, 0)
    expect(result.errors).toHaveLength(0)
    expect(result.totals.inventoryBoards).toBe(1)
  })

  it('works from offcuts alone when no stock length is enabled', () => {
    const pieces = makePieces([30, 30])
    const inventory = [{ lengthIn: 36, quantity: 2 }]
    const result = optimizeCuts(pieces, [], { inventory })
    expectValidPlan(result, pieces, inventory, 0.125, 0)
    expect(result.totals.inventoryBoards).toBe(2)
    expect(result.totals.boards).toBe(0)
  })

  it('ignores rows with a zero or negative quantity or length', () => {
    const pieces = makePieces([30])
    const inventory = [
      { lengthIn: 36, quantity: 0 },
      { lengthIn: -5, quantity: 3 },
      { lengthIn: 40, quantity: -1 },
    ]
    const result = optimizeCuts(pieces, STOCK, { inventory })
    expect(result.totals.inventoryBoards).toBe(0)
    expect(result.totals.boards).toBe(1)
  })

  const objectives: Objective[] = ['waste', 'cost']
  for (const objective of objectives) {
    it(`never loses or duplicates a piece and is never worse than buying everything (${objective})`, () => {
      const random = lcg(objective === 'cost' ? 9001 : 1337)
      for (let round = 0; round < 60; round++) {
        const count = 1 + Math.floor(random() * 45)
        const pieces = makePieces(
          Array.from({ length: count }, () => 6 + Math.floor(random() * 16 * 150) / 16),
        )
        const rows = Math.floor(random() * 5)
        const inventory: InventoryBoard[] = Array.from({ length: rows }, () => ({
          lengthIn: 12 + Math.floor(random() * 8 * 170) / 8,
          quantity: 1 + Math.floor(random() * 4),
        }))
        const kerfIn = random() < 0.5 ? 0.125 : 0
        const trimIn = random() < 0.3 ? 0.5 : 0
        const options = { kerfIn, trimIn, objective }
        const without = optimizeCuts(pieces, STOCK, options)
        const withInventory = optimizeCuts(pieces, STOCK, { ...options, inventory })
        expectValidPlan(withInventory, pieces, inventory, kerfIn, trimIn)
        expect(withInventory.errors).toHaveLength(0)
        if (objective === 'cost') {
          expect(withInventory.totals.cost).toBeLessThanOrEqual(without.totals.cost + 1e-9)
        } else {
          expect(withInventory.totals.purchasedIn).toBeLessThanOrEqual(
            without.totals.purchasedIn + 1e-9,
          )
        }
      }
    })
  }

  it('stays valid on a large job with a mixed rack', () => {
    const random = lcg(77)
    const pieces = makePieces(
      Array.from({ length: 900 }, () => 8 + Math.floor(random() * 16 * 170) / 16),
    )
    const inventory: InventoryBoard[] = [
      { lengthIn: 47.5, quantity: 12 },
      { lengthIn: 63, quantity: 8 },
      { lengthIn: 110.25, quantity: 20 },
    ]
    const without = optimizeCuts(pieces, STOCK, { kerfIn: 0.125 })
    const result = optimizeCuts(pieces, STOCK, { kerfIn: 0.125, inventory })
    expectValidPlan(result, pieces, inventory, 0.125, 0)
    expect(result.totals.inventoryBoards).toBeGreaterThan(0)
    expect(result.totals.purchasedIn).toBeLessThanOrEqual(without.totals.purchasedIn + 1e-9)
  })
})

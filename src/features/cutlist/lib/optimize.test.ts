import { describe, it, expect } from 'vitest'
import {
  optimizeCuts,
  type Objective,
  type OptimizePiece,
  type OptimizeResult,
  type StockLength,
} from './optimize'

const STOCK: StockLength[] = [
  { lengthIn: 96, price: 8 },
  { lengthIn: 120, price: 10 },
  { lengthIn: 144, price: 12 },
  { lengthIn: 168, price: 14 },
  { lengthIn: 192, price: 16 },
]

function makePieces(lengths: number[]): OptimizePiece[] {
  return lengths.map((lengthIn, index) => ({ id: `p${index}`, lengthIn }))
}

/** Small deterministic generator so the tests never depend on Math.random. */
function lcg(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function expectValidPlan(
  result: OptimizeResult,
  pieces: OptimizePiece[],
  kerfIn: number,
  trimIn: number,
): void {
  const placed = result.boards.flatMap((board) => board.cuts.map((cut) => cut.id))
  const skipped = result.errors.flatMap((error) =>
    error.kind === 'over-length' ? error.pieces.map((p) => p.id) : [],
  )
  // Nothing lost, nothing duplicated.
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
    // No board is over-filled once the kerf between pieces is counted.
    const needed = used + (board.cuts.length - 1) * kerfIn
    expect(needed).toBeLessThanOrEqual(board.stockLengthIn - trimIn + 1e-9)
    // The board's length is fully accounted for.
    expect(board.usedIn + board.kerfLossIn + board.offcutIn + board.trimIn).toBeCloseTo(
      board.stockLengthIn,
      6,
    )
    expect(board.offcutIn).toBeGreaterThanOrEqual(0)
    expect(board.kerfLossIn).toBeGreaterThanOrEqual(0)
  }
}

/**
 * Reference optimum by brute force: every way of splitting the pieces into
 * boards, each board priced at the cheapest stock that holds it. Written
 * independently of the solver (floats, no ticks).
 */
function bruteForce(
  lengths: number[],
  stock: StockLength[],
  kerfIn: number,
  trimIn: number,
  objective: Objective,
): number {
  const weightOf = (load: number, count: number): number => {
    let best = Infinity
    for (const s of stock) {
      if (load + (count - 1) * kerfIn <= s.lengthIn - trimIn + 1e-9) {
        best = Math.min(best, objective === 'cost' ? s.price : s.lengthIn)
      }
    }
    return best
  }
  const loads: number[] = []
  const counts: number[] = []
  let best = Infinity
  const place = (index: number): void => {
    if (index === lengths.length) {
      let total = 0
      for (let b = 0; b < loads.length; b++) total += weightOf(loads[b], counts[b])
      if (total < best) best = total
      return
    }
    for (let b = 0; b <= loads.length; b++) {
      const isNew = b === loads.length
      if (isNew) {
        loads.push(0)
        counts.push(0)
      }
      loads[b] += lengths[index]
      counts[b]++
      if (weightOf(loads[b], counts[b]) < Infinity) place(index + 1)
      loads[b] -= lengths[index]
      counts[b]--
      if (isNew) {
        loads.pop()
        counts.pop()
      }
    }
  }
  place(0)
  return best
}

describe('optimizeCuts: basics', () => {
  it('returns an empty plan for no pieces', () => {
    const result = optimizeCuts([], STOCK)
    expect(result.boards).toEqual([])
    expect(result.totals.boards).toBe(0)
    expect(result.errors).toEqual([])
    expect(result.provenOptimal).toBe(true)
  })

  it('packs a hand-checked instance with kerf', () => {
    // Two 91.5 in studs need 183 + one 1/8 kerf = 183.125 <= 192.
    const pieces = makePieces([91.5, 91.5])
    const result = optimizeCuts(pieces, [{ lengthIn: 192, price: 16 }], { kerfIn: 0.125 })
    expectValidPlan(result, pieces, 0.125, 0)
    expect(result.boards).toHaveLength(1)
    const board = result.boards[0]
    expect(board.usedIn).toBe(183)
    expect(board.kerfLossIn).toBeCloseTo(0.25, 9) // one cut per piece
    expect(board.offcutIn).toBeCloseTo(8.75, 9)
    expect(board.offcutReusable).toBe(false) // under the 12 in default
    expect(result.totals.wastePercent).toBeCloseTo((9 / 192) * 100, 9)
    expect(result.totals.cost).toBe(16)
  })

  it('lets the last piece end flush with the board', () => {
    // 96 + 96 = 192 exactly: no kerf is needed after the final piece... but one
    // is needed between them, so two 96s do NOT fit a 192 with a kerf.
    const two = optimizeCuts(makePieces([96, 96]), [{ lengthIn: 192, price: 1 }], { kerfIn: 0.125 })
    expect(two.boards).toHaveLength(2)
    // A single full-length piece does fit.
    const one = optimizeCuts(makePieces([192]), [{ lengthIn: 192, price: 1 }], { kerfIn: 0.125 })
    expect(one.boards).toHaveLength(1)
    expect(one.boards[0].offcutIn).toBe(0)
    expect(one.boards[0].kerfLossIn).toBe(0)
    expect(one.errors).toEqual([])
  })

  it('honours the end-trim allowance', () => {
    const pieces = makePieces([95.5, 95])
    const result = optimizeCuts(pieces, [{ lengthIn: 96, price: 1 }], { kerfIn: 0, trimIn: 1 })
    expectValidPlan(result, pieces, 0, 1)
    expect(result.boards).toHaveLength(1)
    expect(result.errors).toEqual([
      { kind: 'over-length', pieces: [{ id: 'p0', lengthIn: 95.5 }], maxUsableIn: 95 },
    ])
  })

  it('flags reusable offcuts by the configured minimum', () => {
    const pieces = makePieces([60])
    const stock = [{ lengthIn: 96, price: 1 }]
    const strict = optimizeCuts(pieces, stock, { kerfIn: 0.125, minReusableOffcutIn: 36 })
    expect(strict.boards[0].offcutIn).toBeCloseTo(35.875, 9)
    expect(strict.boards[0].offcutReusable).toBe(false)
    const loose = optimizeCuts(pieces, stock, { kerfIn: 0.125, minReusableOffcutIn: 12 })
    expect(loose.boards[0].offcutReusable).toBe(true)
    expect(loose.totals.reusableOffcuts).toBe(1)
    expect(loose.totals.reusableOffcutIn).toBeCloseTo(35.875, 9)
  })

  it('downsizes each board to the shortest stock that still fits', () => {
    // 100 in needs a 10 ft board, 50 in an 8 ft; together they would need 14 ft
    // (150.125) which is no better than 120 + 96 = 216? It is: 168 < 216.
    const pieces = makePieces([100, 50])
    const result = optimizeCuts(pieces, STOCK, { kerfIn: 0.125 })
    expectValidPlan(result, pieces, 0.125, 0)
    expect(result.totals.purchasedIn).toBe(168)
    expect(result.boards.map((b) => b.stockLengthIn)).toEqual([168])
    // A lone 100 in piece goes on a 10 ft board, not a 16 ft one.
    const lone = optimizeCuts(makePieces([100]), STOCK)
    expect(lone.boards.map((b) => b.stockLengthIn)).toEqual([120])
  })

  it('summarises boards per stock length', () => {
    const pieces = makePieces([192, 192, 96, 168, 30])
    const result = optimizeCuts(pieces, STOCK, { kerfIn: 0.125 })
    expectValidPlan(result, pieces, 0.125, 0)
    const counted = result.totals.boardsByLength.reduce((sum, row) => sum + row.count, 0)
    expect(counted).toBe(result.totals.boards)
    const purchased = result.totals.boardsByLength.reduce((sum, row) => sum + row.count * row.lengthIn, 0)
    expect(purchased).toBe(result.totals.purchasedIn)
    expect(result.totals.usedIn).toBe(678)
    expect(result.totals.wasteIn).toBe(result.totals.purchasedIn - 678)
  })
})

describe('optimizeCuts: errors', () => {
  it('reports pieces longer than every enabled stock length instead of dropping them', () => {
    const pieces = makePieces([200, 90, 250])
    const result = optimizeCuts(pieces, STOCK, { kerfIn: 0.125 })
    expectValidPlan(result, pieces, 0.125, 0)
    expect(result.errors).toHaveLength(1)
    const error = result.errors[0]
    expect(error.kind).toBe('over-length')
    if (error.kind === 'over-length') {
      expect(error.pieces.map((p) => p.id)).toEqual(['p0', 'p2'])
      expect(error.maxUsableIn).toBe(192)
    }
    // The piece that does fit is still planned.
    expect(result.boards).toHaveLength(1)
    expect(result.provenOptimal).toBe(false)
  })

  it('reports when no stock length is enabled', () => {
    const result = optimizeCuts(makePieces([40]), [])
    expect(result.errors).toEqual([{ kind: 'no-stock' }])
    expect(result.boards).toEqual([])
  })
})

describe('optimizeCuts: objectives', () => {
  it('minimises purchased length by default and cost when asked', () => {
    // Three 60 in pieces. One 16 ft board holds all three (192 in bought).
    // Three 8 ft boards buy 288 in, but are far cheaper at these prices.
    const stock: StockLength[] = [
      { lengthIn: 96, price: 5 },
      { lengthIn: 192, price: 40 },
    ]
    const pieces = makePieces([60, 60, 60])
    const waste = optimizeCuts(pieces, stock, { objective: 'waste', kerfIn: 0.125 })
    expectValidPlan(waste, pieces, 0.125, 0)
    expect(waste.boards.map((b) => b.stockLengthIn)).toEqual([192])
    expect(waste.totals.purchasedIn).toBe(192)
    expect(waste.totals.cost).toBe(40)

    const cost = optimizeCuts(pieces, stock, { objective: 'cost', kerfIn: 0.125 })
    expectValidPlan(cost, pieces, 0.125, 0)
    expect(cost.boards.map((b) => b.stockLengthIn)).toEqual([96, 96, 96])
    expect(cost.totals.cost).toBe(15)
    expect(cost.totals.purchasedIn).toBe(288)
    expect(cost.provenOptimal).toBe(true)
  })

  it('prefers a longer board when it is the cheaper way to buy the length', () => {
    const stock: StockLength[] = [
      { lengthIn: 96, price: 10 },
      { lengthIn: 192, price: 12 },
    ]
    const pieces = makePieces([90, 90, 90, 90])
    const cost = optimizeCuts(pieces, stock, { objective: 'cost', kerfIn: 0.125 })
    expect(cost.totals.cost).toBe(24)
    expect(cost.boards.map((b) => b.stockLengthIn)).toEqual([192, 192])
  })
})

describe('optimizeCuts: quality', () => {
  it('is exact on small instances (checked against brute force)', () => {
    const random = lcg(20260113)
    const stockSets: StockLength[][] = [
      STOCK,
      [
        { lengthIn: 96, price: 7.5 },
        { lengthIn: 144, price: 13 },
        { lengthIn: 192, price: 15.25 },
      ],
      [{ lengthIn: 120, price: 9 }],
    ]
    let checked = 0
    for (let round = 0; round < 60; round++) {
      const stock = stockSets[round % stockSets.length]
      const longest = Math.max(...stock.map((s) => s.lengthIn))
      const count = 2 + Math.floor(random() * 7) // 2..8 pieces
      const kerfIn = round % 4 === 0 ? 0 : 0.125
      const trimIn = round % 5 === 0 ? 0.5 : 0
      // Lengths in 1/8 in steps so the float reference is exact.
      const lengths = Array.from({ length: count }, () =>
        Math.min(longest - trimIn, 8 + Math.floor(random() * 8 * 110) / 8),
      )
      const pieces = makePieces(lengths)
      for (const objective of ['waste', 'cost'] as const) {
        const result = optimizeCuts(pieces, stock, { kerfIn, trimIn, objective })
        expectValidPlan(result, pieces, kerfIn, trimIn)
        expect(result.errors).toEqual([])
        const reference = bruteForce(lengths, stock, kerfIn, trimIn, objective)
        const achieved = objective === 'cost' ? result.totals.cost : result.totals.purchasedIn
        expect(achieved).toBeCloseTo(reference, 6)
        expect(result.provenOptimal).toBe(true)
        // The reported lower bound really is a lower bound.
        const bound = objective === 'cost' ? result.lowerBound.cost : result.lowerBound.purchasedIn
        expect(bound).toBeLessThanOrEqual(reference + 1e-6)
        expect(result.lowerBound.boards).toBeLessThanOrEqual(result.totals.boards)
        checked++
      }
    }
    expect(checked).toBe(120)
  })

  it('beats plain FFD where FFD is known to be suboptimal', () => {
    // FFD on 100-unit boards: [60,40]? No: 60,50,50,40 -> [60,40] [50,50] is
    // optimal here, so use the classic trap instead.
    const stock = [{ lengthIn: 100, price: 1 }]
    const pieces = makePieces([44, 44, 30, 30, 26, 26])
    // FFD: [44,44] [30,30,26] [26] = 3 boards; optimum [44,30,26] x 2 = 2 boards.
    const result = optimizeCuts(pieces, stock, { kerfIn: 0 })
    expectValidPlan(result, pieces, 0, 0)
    expect(result.ffdBaseline.boards).toBe(3)
    expect(result.totals.boards).toBe(2)
    expect(result.totals.wastePercent).toBe(0)
    expect(result.provenOptimal).toBe(true)
  })

  it('is never worse than the FFD baseline, and never below the lower bound', () => {
    const random = lcg(777)
    for (let round = 0; round < 40; round++) {
      const count = 20 + Math.floor(random() * 280)
      const distinct = 3 + Math.floor(random() * 12)
      const pool = Array.from({ length: distinct }, () => 6 + Math.floor(random() * 16 * 150) / 16)
      const pieces = makePieces(Array.from({ length: count }, () => pool[Math.floor(random() * distinct)]))
      for (const objective of ['waste', 'cost'] as const) {
        const stock = STOCK.map((s, i) => ({ ...s, price: s.price + (objective === 'cost' ? i * 0.75 : 0) }))
        const result = optimizeCuts(pieces, stock, { kerfIn: 0.125, objective })
        expectValidPlan(result, pieces, 0.125, 0)
        if (objective === 'cost') {
          expect(result.totals.cost).toBeLessThanOrEqual(result.ffdBaseline.cost + 1e-9)
          expect(result.totals.cost).toBeGreaterThanOrEqual(result.lowerBound.cost - 1e-9)
        } else {
          expect(result.totals.purchasedIn).toBeLessThanOrEqual(result.ffdBaseline.purchasedIn + 1e-9)
          expect(result.totals.purchasedIn).toBeGreaterThanOrEqual(result.lowerBound.purchasedIn - 1e-9)
        }
        expect(result.totals.boards).toBeGreaterThanOrEqual(result.lowerBound.boards)
      }
    }
  })

  it('is deterministic', () => {
    const random = lcg(99)
    const pieces = makePieces(Array.from({ length: 300 }, () => 10 + Math.floor(random() * 8 * 120) / 8))
    const a = optimizeCuts(pieces, STOCK, { kerfIn: 0.125 })
    const b = optimizeCuts(pieces, STOCK, { kerfIn: 0.125 })
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    // Input order of equal-length pieces only changes which id lands where.
    const c = optimizeCuts(pieces.slice().reverse(), STOCK, { kerfIn: 0.125 })
    expect(c.totals).toEqual(a.totals)
  })
})

describe('optimizeCuts: performance', () => {
  it('plans 2,000 framing-like pieces well inside the time bound', () => {
    // A big job: few distinct lengths, as real framing has.
    const lengths: number[] = []
    for (let i = 0; i < 1100; i++) lengths.push(91.5)
    for (let i = 0; i < 120; i++) lengths.push(81.5)
    for (let i = 0; i < 400; i++) lengths.push(14.5)
    for (let i = 0; i < 90; i++) lengths.push(192)
    for (let i = 0; i < 60; i++) lengths.push(168)
    for (let i = 0; i < 60; i++) lengths.push(96)
    for (let i = 0; i < 80; i++) lengths.push(29)
    for (let i = 0; i < 60; i++) lengths.push(4.5)
    for (let i = 0; i < 30; i++) lengths.push(48)
    expect(lengths).toHaveLength(2000)
    const pieces = makePieces(lengths)
    const started = performance.now()
    const result = optimizeCuts(pieces, STOCK, { kerfIn: 0.125 })
    const elapsed = performance.now() - started
    expectValidPlan(result, pieces, 0.125, 0)
    expect(result.totals.purchasedIn).toBeLessThanOrEqual(result.ffdBaseline.purchasedIn)
    expect(elapsed).toBeLessThan(2000)
  })

  it('plans 2,500 pieces of all-different lengths inside the time bound', () => {
    const random = lcg(4242)
    const pieces = makePieces(Array.from({ length: 2500 }, () => 4 + Math.floor(random() * 64 * 180) / 64))
    const started = performance.now()
    const result = optimizeCuts(pieces, STOCK, { kerfIn: 0.125, objective: 'cost' })
    const elapsed = performance.now() - started
    expectValidPlan(result, pieces, 0.125, 0)
    expect(result.totals.cost).toBeLessThanOrEqual(result.ffdBaseline.cost + 1e-9)
    expect(elapsed).toBeLessThan(2000)
  })
})

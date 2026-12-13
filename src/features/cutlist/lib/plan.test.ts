import { describe, it, expect } from 'vitest'
import { demoProject } from '../../../data/demoProject'
import { DEFAULT_FRAMING_SETTINGS } from '../../../data/constants'
import { calculateFramingEstimate } from '../../../services/framingCalculator'
import type { Project } from '../../../types/project'
import { formatCutLength, formatInches, formatStockLength } from './format'
import {
  buildCutListPlan,
  defaultCutListSettings,
  diffCutListSettings,
  formatBoardNumbers,
  groupBoards,
  layoutBoard,
  normalizeCutListSettings,
  seedPricePerFoot,
  summarizeGroupCuts,
} from './plan'

const estimate = calculateFramingEstimate(demoProject)

describe('cut list plan: demo project (measured, not estimated)', () => {
  const settings = defaultCutListSettings(demoProject)
  const plan = buildCutListPlan(demoProject, estimate, settings)

  it('reconciles with the estimate', () => {
    expect(plan.reconciliation.matches).toBe(true)
    expect(plan.reconciliation.studPieces).toBe(estimate.studBreakdown.totalRequired)
    expect(plan.reconciliation.uncountedPieces).toBe(10)
    expect(plan.hasErrors).toBe(false)
  })

  it('places every derived piece on exactly one board', () => {
    const placed = plan.sizes.flatMap((size) => size.boards.flatMap((board) => board.cuts.map((c) => c.id)))
    expect(placed.sort()).toEqual(plan.pieces.map((p) => p.id).sort())
    expect(plan.totals.pieces).toBe(304)
  })

  it('produces the measured order: 118 boards, 3.1% waste', () => {
    expect(plan.totals.boards).toBe(118)
    expect(plan.totals.purchasedIn).toBe(21072) // 1,756 LF
    expect(plan.totals.usedIn).toBeCloseTo(20421, 6)
    expect(plan.totals.wastePercent).toBeCloseTo(3.089, 2)
    expect(plan.totals.cost).toBe(77852.5)
    expect(plan.shopping.map((l) => `${l.label} ${l.stockLengthIn / 12}ft x${l.quantity}`)).toEqual([
      '2x4 16ft x76',
      '2x4 14ft x30',
      '2x4 12ft x2',
      '2x4 10ft x1',
      '2x4 8ft x7',
      '2x6 16ft x1',
      '2x8 14ft x1',
    ])
    const shoppingTotal = plan.shopping.reduce((sum, line) => sum + line.total, 0)
    expect(shoppingTotal).toBeCloseTo(plan.totals.cost, 6)
  })

  it('stays between the lower bound and the FFD baseline', () => {
    expect(plan.totals.purchasedIn).toBeGreaterThanOrEqual(plan.totals.lowerBoundPurchasedIn)
    expect(plan.totals.lowerBoundPurchasedIn).toBe(20472)
    expect(plan.totals.gapPercent).toBeCloseTo(2.93, 2)
    for (const size of plan.sizes) {
      expect(size.result.totals.purchasedIn).toBeLessThanOrEqual(size.result.ffdBaseline.purchasedIn)
    }
    // FFD alone would buy 10 ft more 2x4.
    const twoByFour = plan.sizes[0]
    expect(twoByFour.size).toBe('2x4')
    expect(twoByFour.result.ffdBaseline.purchasedIn).toBe(20832)
    expect(twoByFour.result.totals.purchasedIn).toBe(20712)
  })

  it('computes the naive plan the estimate implies', () => {
    // 150 studs @ 8 ft, 420 LF plate / 10 ft, 140 LF blocking / 10 ft, 2 + 2 header boards.
    expect(plan.naive.lines.map((l) => [l.label, l.boards, l.boardLengthIn])).toEqual([
      ['Studs', 150, 96],
      ['Plates', 42, 120],
      ['Blocking', 14, 120],
      ['2X8 headers', 2, 96],
      ['2X6 headers', 2, 96],
    ])
    expect(plan.naive.boards).toBe(210)
    expect(plan.naive.purchasedIn).toBe(21504) // 1,792 LF
    expect(plan.naive.cost).toBe(79520)
    expect(plan.naive.wastePercent).toBeCloseTo(6.017, 2)
    expect(plan.naive.unitCaveat).toBe(false)
  })

  it('without the uncounted pieces: 116 boards', () => {
    const counted = buildCutListPlan(demoProject, estimate, { ...settings, includeUncounted: false })
    expect(counted.totals.pieces).toBe(294)
    expect(counted.totals.boards).toBe(116)
    expect(counted.totals.purchasedIn).toBe(20856)
    expect(counted.totals.wastePercent).toBeCloseTo(3.097, 2)
    expect(counted.totals.cost).toBe(77065)
  })

  it('builds a cut ticket per wall that adds up to the piece list', () => {
    expect(plan.tickets.map((t) => t.wallName)).toEqual(['North Wall', 'South Wall', 'East Wall', 'West Wall'])
    const ticketPieces = plan.tickets.reduce(
      (sum, ticket) => sum + ticket.lines.reduce((s, line) => s + line.quantity, 0),
      0,
    )
    expect(ticketPieces).toBe(plan.pieces.length)
    const north = plan.tickets[0]
    const studs = north.lines.find((l) => l.role === 'common-stud')
    expect(studs?.quantity).toBe(31)
    expect(studs?.lengthIn).toBe(91.5)
  })

  it('groups identical board layouts', () => {
    const boards = plan.sizes[0].boards
    const groups = groupBoards(boards)
    expect(groups.reduce((sum, g) => sum + g.count, 0)).toBe(boards.length)
    expect(groups.length).toBeLessThan(boards.length)
    expect(new Set(groups.map((g) => g.key)).size).toBe(groups.length)
    const runs = summarizeGroupCuts([
      { lengthIn: 91.5, role: 'common-stud', dim: false },
      { lengthIn: 91.5, role: 'common-stud', dim: false },
      { lengthIn: 14.5, role: 'blocking', dim: false },
    ])
    expect(runs).toEqual([
      { lengthIn: 91.5, role: 'common-stud', dim: false, count: 2 },
      { lengthIn: 14.5, role: 'blocking', dim: false, count: 1 },
    ])
    // Filtering by wall keeps only that wall's boards and dims the other cuts.
    const northBoards = boards.filter((b) => b.cuts.some((c) => c.wallId === 'wall-north-demo'))
    const northGroups = groupBoards(northBoards, (piece) => piece.wallId === 'wall-north-demo')
    expect(northGroups.reduce((sum, g) => sum + g.count, 0)).toBe(northBoards.length)
    expect(northGroups.every((g) => g.cuts.some((c) => !c.dim))).toBe(true)
    // Bar geometry stays inside the board.
    for (const group of groups) {
      const bar = layoutBoard(group, settings.kerfIn)
      const last = bar.segments[bar.segments.length - 1]
      expect(last.startIn + last.lengthIn).toBeLessThanOrEqual(group.stockLengthIn + 1e-9)
      expect(bar.offcutStartIn + bar.offcutIn).toBeCloseTo(group.stockLengthIn - group.trimIn, 6)
    }
    expect(formatBoardNumbers([1, 2, 3, 7, 9, 10])).toBe('1-3, 7, 9-10')
    expect(formatBoardNumbers([4])).toBe('4')
  })
})

describe('cut list plan: settings', () => {
  it('seeds stock prices per foot from the project material prices', () => {
    // 2x4 stud is 350 per 8 ft board -> 43.75 / ft; 2x8 header 720 per 8 ft -> 90 / ft.
    expect(seedPricePerFoot('2x4', demoProject)).toBe(43.75)
    expect(seedPricePerFoot('2x8', demoProject)).toBe(90)
    const rows = defaultCutListSettings(demoProject).stock['2x4']
    expect(rows.map((r) => [r.lengthIn, r.price, r.enabled])).toEqual([
      [96, 350, true],
      [120, 437.5, true],
      [144, 525, true],
      [168, 612.5, true],
      [192, 700, true],
    ])
  })

  it('splits plates to the longest enabled stock and reports nothing over length', () => {
    const settings = defaultCutListSettings(demoProject)
    settings.stock['2x4'] = settings.stock['2x4'].map((row) => ({ ...row, enabled: row.lengthIn <= 120 }))
    const plan = buildCutListPlan(demoProject, estimate, settings)
    expect(plan.hasErrors).toBe(false)
    const longest = Math.max(...plan.pieces.filter((p) => p.size === '2x4').map((p) => p.lengthIn))
    expect(longest).toBe(120)
    expect(plan.reconciliation.platesMatch).toBe(true)
  })

  it('reports an explicit error for over-length pieces', () => {
    // A 12 ft header cannot come out of 8 ft or 10 ft LVL.
    const project: Project = {
      ...demoProject,
      openings: [
        {
          id: 'garage',
          type: 'door',
          name: 'Garage Door',
          wallId: 'wall-east-demo',
          width: 144,
          height: 84,
          quantity: 1,
          headerSize: 'lvl',
        },
      ],
    }
    const settings = defaultCutListSettings(project)
    settings.stock.lvl = settings.stock.lvl.map((row) => ({ ...row, enabled: row.lengthIn <= 120 }))
    const plan = buildCutListPlan(project, calculateFramingEstimate(project), settings)
    expect(plan.hasErrors).toBe(true)
    const lvl = plan.sizes.find((s) => s.size === 'lvl')
    expect(lvl?.result.errors).toHaveLength(1)
    const error = lvl?.result.errors[0]
    expect(error?.kind).toBe('over-length')
    if (error?.kind === 'over-length') {
      expect(error.pieces).toHaveLength(2)
      expect(error.pieces[0].lengthIn).toBe(147)
    }
    // With every length enabled the same header is planned.
    const ok = buildCutListPlan(project, calculateFramingEstimate(project), defaultCutListSettings(project))
    expect(ok.hasErrors).toBe(false)
  })

  it('reports when a size has no stock enabled', () => {
    const settings = defaultCutListSettings(demoProject)
    settings.stock['2x6'] = settings.stock['2x6'].map((row) => ({ ...row, enabled: false }))
    const plan = buildCutListPlan(demoProject, estimate, settings)
    expect(plan.hasErrors).toBe(true)
    expect(plan.sizes.find((s) => s.size === '2x6')?.result.errors).toEqual([{ kind: 'no-stock' }])
  })

  it('normalises stored settings and ignores garbage', () => {
    const defaults = defaultCutListSettings(demoProject)
    expect(normalizeCutListSettings(null, demoProject)).toEqual(defaults)
    expect(normalizeCutListSettings('nope', demoProject)).toEqual(defaults)
    const restored = normalizeCutListSettings(
      {
        kerfIn: 0.25,
        trimIn: -4,
        objective: 'cost',
        includeUncounted: false,
        stock: { '2x4': [{ lengthIn: 96, enabled: false, price: 999 }, { lengthIn: 5, price: 1 }], lvl: 'x' },
      },
      demoProject,
    )
    expect(restored.kerfIn).toBe(0.25)
    expect(restored.trimIn).toBe(0)
    expect(restored.objective).toBe('cost')
    expect(restored.includeUncounted).toBe(false)
    expect(restored.stock['2x4'][0]).toEqual({ lengthIn: 96, enabled: false, price: 999 })
    expect(restored.stock['2x4'][1]).toEqual(defaults.stock['2x4'][1])
    expect(restored.stock.lvl).toEqual(defaults.stock.lvl)
  })

  it('stores only what differs from the defaults and round-trips', () => {
    const settings = defaultCutListSettings(demoProject)
    settings.objective = 'cost'
    settings.stock['2x4'][4] = { ...settings.stock['2x4'][4], price: 820 }
    settings.stock['2x8'][0] = { ...settings.stock['2x8'][0], enabled: false }
    const stored = diffCutListSettings(settings, demoProject)
    expect(stored.stock).toEqual({
      '2x4': [{ lengthIn: 192, price: 820 }],
      '2x8': [{ lengthIn: 96, enabled: false }],
    })
    const roundTripped = normalizeCutListSettings(JSON.parse(JSON.stringify(stored)), demoProject)
    expect(roundTripped).toEqual(settings)
  })

  it('uses metric stock lengths for metric projects', () => {
    const project: Project = {
      ...demoProject,
      measurementSystem: 'metric',
      walls: [
        { id: 'a', name: 'A', length: 6, height: 2.4 },
        { id: 'b', name: 'B', length: 4.8, height: 2.4 },
      ],
      openings: [],
      settings: { ...DEFAULT_FRAMING_SETTINGS },
    }
    const settings = defaultCutListSettings(project)
    expect(settings.stock['2x4'].map((r) => Math.round(r.lengthIn * 25.4))).toEqual([2400, 3000, 3600, 4200, 4800])
    expect(settings.kerfIn).toBeCloseTo(3 / 25.4, 9)
    const plan = buildCutListPlan(project, calculateFramingEstimate(project), settings)
    expect(plan.hasErrors).toBe(false)
    expect(plan.reconciliation.matches).toBe(true)
    expect(plan.naive.unitCaveat).toBe(true)
    // The 4.8 m wall's plates are exactly one 4.8 m board each: no waste, no error.
    const fullBoards = plan.sizes[0].boards.filter(
      (b) => b.cuts.length === 1 && b.cuts[0].wallId === 'b' && b.cuts[0].role !== 'common-stud',
    )
    expect(fullBoards.filter((b) => b.offcutIn === 0 && Math.round(b.stockLengthIn * 25.4) === 4800)).toHaveLength(3)
  })
})

describe('cut list formatting', () => {
  it('formats cut lengths as feet-inches to 1/16 or millimetres', () => {
    expect(formatCutLength(91.5, 'imperial')).toBe('7\' 7 1/2"')
    expect(formatCutLength(96, 'imperial')).toBe("8'")
    expect(formatCutLength(14.5, 'imperial')).toBe('1\' 2 1/2"')
    expect(formatCutLength(4.5, 'imperial')).toBe('4 1/2"')
    expect(formatCutLength(2.75, 'imperial')).toBe('2 3/4"')
    expect(formatCutLength(12.0625, 'imperial')).toBe('1\' 1/16"')
    expect(formatCutLength(11.99, 'imperial')).toBe("1'")
    expect(formatCutLength(2400 / 25.4, 'metric')).toBe('2400 mm')
    expect(formatInches(91.5)).toBe('91 1/2"')
    expect(formatInches(0.125)).toBe('1/8"')
  })

  it('formats stock lengths the way a yard sells them', () => {
    expect(formatStockLength(192, 'imperial')).toBe('16 ft')
    expect(formatStockLength(4800 / 25.4, 'metric')).toBe('4.8 m')
  })
})

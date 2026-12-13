import { describe, expect, it } from 'vitest'
import { calculateFramingEstimate } from '../../../services/framingCalculator'
import { validateOpeningAgainstWall } from '../../../utils/validation'
import { lengthToInches, smallLengthToInches } from '../../../utils/units'
import { addOpening, buildNodeMap, updateWall, wallLengthIn } from './doc'
import { enclosedArea } from './geometry'
import { formatRealArea, squareInchesToDisplayArea } from './lengths'
import {
  ARCH_SCALE_PRESETS,
  calibratePixelsPerInch,
  presetPixelsPerInch,
  squarePixelsToSquareInches,
} from './scale'
import {
  applyTakeoff,
  convertTakeoff,
  openingSizeToProjectUnits,
  wallLengthToProjectUnits,
} from './toProject'
import { createTestProject, sequentialIds, traceLoop } from './testUtils'
import type { PlanScale, TakeoffDoc, TakeoffOpening } from './types'

/** A 24 ft x 30 ft rectangle on a PDF drawn at 1/4" = 1'-0", rendered at 150 dpi. */
function quarterInchRectangle(defaultWallHeightIn = 96): TakeoffDoc {
  const preset = ARCH_SCALE_PRESETS.find((p) => p.label.startsWith('1/4"'))
  if (!preset) throw new Error('missing preset')
  const pixelsPerInch = presetPixelsPerInch(150, preset.ratio)
  if (pixelsPerInch === null) throw new Error('bad preset')
  const scale: PlanScale = { pixelsPerInch, source: 'preset', label: preset.label }
  // On paper the rectangle is 7.5 in x 6 in: 1125 px x 900 px at 150 dpi.
  const x0 = 200
  const y0 = 150
  const w = 30 * 12 * pixelsPerInch
  const h = 24 * 12 * pixelsPerInch
  expect(w).toBeCloseTo(1125)
  expect(h).toBeCloseTo(900)
  return traceLoop(
    [
      { x: x0, y: y0 },
      { x: x0 + w, y: y0 },
      { x: x0 + w, y: y0 + h },
      { x: x0, y: y0 + h },
    ],
    scale,
    defaultWallHeightIn,
  )
}

function opening(wallId: string, patch: Partial<TakeoffOpening> = {}): TakeoffOpening {
  return {
    id: 'o-1',
    kind: 'door',
    name: 'Door 1',
    wallId,
    t: 0.5,
    widthIn: 36,
    heightIn: 80,
    headerSize: '2x8',
    ...patch,
  }
}

describe('unit conversion', () => {
  it('rounds wall lengths to half an inch (imperial) or a centimetre (metric)', () => {
    expect(wallLengthToProjectUnits(294, 'imperial')).toBe(24.5)
    expect(wallLengthToProjectUnits(294.2, 'imperial')).toBe(24.5)
    expect(wallLengthToProjectUnits(294.3, 'imperial')).toBeCloseTo(24.5417, 4)
    expect(wallLengthToProjectUnits(288, 'metric')).toBe(7.32)
    expect(wallLengthToProjectUnits(360, 'metric')).toBe(9.14)
    expect(wallLengthToProjectUnits(0.1, 'imperial')).toBe(0)
  })

  it('converts opening sizes to inches or millimetres', () => {
    expect(openingSizeToProjectUnits(36, 'imperial')).toBe(36)
    expect(openingSizeToProjectUnits(36.07, 'imperial')).toBe(36.125)
    expect(openingSizeToProjectUnits(36, 'metric')).toBe(914)
    expect(openingSizeToProjectUnits(80, 'metric')).toBe(2032)
  })
})

describe('24 ft x 30 ft rectangle at 1/4" = 1\'-0"', () => {
  it('yields four walls of the right lengths in imperial', () => {
    const doc = quarterInchRectangle()
    const { walls, skippedWalls } = convertTakeoff(doc, {
      system: 'imperial',
      generateId: sequentialIds('p'),
    })
    expect(skippedWalls).toEqual([])
    expect(walls.map((w) => w.length)).toEqual([30, 24, 30, 24])
    expect(walls.map((w) => w.height)).toEqual([8, 8, 8, 8])
    expect(walls.map((w) => w.name)).toEqual(['Wall 1', 'Wall 2', 'Wall 3', 'Wall 4'])
    expect(new Set(walls.map((w) => w.id)).size).toBe(4)
  })

  it('encloses 720 sq ft', () => {
    const doc = quarterInchRectangle()
    if (!doc.scale) throw new Error('scale')
    const squareInches = squarePixelsToSquareInches(enclosedArea(doc.nodes, doc.walls), doc.scale)
    expect(squareInchesToDisplayArea(squareInches, 'imperial')).toBeCloseTo(720, 6)
    expect(formatRealArea(squareInches, 'imperial')).toBe('720.0 sq ft')
  })

  it('yields the same walls in metres for a metric project', () => {
    const doc = quarterInchRectangle(2440 / 25.4)
    if (!doc.scale) throw new Error('scale')
    const { walls } = convertTakeoff(doc, { system: 'metric', generateId: sequentialIds('p') })
    // 30 ft = 9.144 m, 24 ft = 7.3152 m, rounded to the centimetre.
    expect(walls.map((w) => w.length)).toEqual([9.14, 7.32, 9.14, 7.32])
    expect(walls.map((w) => w.height)).toEqual([2.44, 2.44, 2.44, 2.44])
    const squareInches = squarePixelsToSquareInches(enclosedArea(doc.nodes, doc.walls), doc.scale)
    // 720 sq ft = 66.89 sq m.
    expect(squareInchesToDisplayArea(squareInches, 'metric')).toBeCloseTo(66.8902, 3)
    expect(formatRealArea(squareInches, 'metric')).toBe('66.89 sq m')
  })

  it('gives the same result when the scale comes from a two-point calibration', () => {
    const preset = quarterInchRectangle()
    const nodes = buildNodeMap(preset)
    const [a, b] = [nodes.get(preset.walls[0].a), nodes.get(preset.walls[0].b)]
    if (!a || !b) throw new Error('nodes')
    // The user clicks both ends of the top wall and types 30'.
    const pixelsPerInch = calibratePixelsPerInch(a, b, 360)
    expect(pixelsPerInch).toBeCloseTo(preset.scale?.pixelsPerInch ?? 0)
    const doc: TakeoffDoc = {
      ...preset,
      scale: { pixelsPerInch: pixelsPerInch ?? 1, source: 'calibration', label: '' },
    }
    const { walls } = convertTakeoff(doc, { system: 'imperial', generateId: sequentialIds('p') })
    expect(walls.map((w) => w.length)).toEqual([30, 24, 30, 24])
  })

  it('feeds the framing calculator the expected geometry', () => {
    const project = createTestProject()
    const { project: next } = applyTakeoff(project, quarterInchRectangle(), {
      mode: 'append',
      generateId: sequentialIds('p'),
    })
    const estimate = calculateFramingEstimate(next)
    expect(estimate.geometry.wallCount).toBe(4)
    expect(estimate.geometry.totalWallLength).toBe(108)
    expect(estimate.geometry.totalWallArea).toBe(864)
    // ceil(360/16)+1 = 24 and ceil(288/16)+1 = 19 per wall.
    expect(estimate.studBreakdown.baseStuds).toBe(2 * 24 + 2 * 19)
  })
})

describe('convertTakeoff', () => {
  it('returns nothing until a scale is set', () => {
    const doc = { ...quarterInchRectangle(), scale: null }
    const result = convertTakeoff(doc, { system: 'imperial', generateId: sequentialIds() })
    expect(result.walls).toEqual([])
    expect(result.openings).toEqual([])
  })

  it('converts openings to the project units and attaches them to the new wall ids', () => {
    const base = quarterInchRectangle()
    const doc = addOpening(
      addOpening(base, opening(base.walls[0].id)),
      opening(base.walls[1].id, {
        id: 'o-2',
        kind: 'window',
        name: 'Window 1',
        heightIn: 48,
        headerSize: '2x6',
      }),
    )
    const imperial = convertTakeoff(doc, { system: 'imperial', generateId: sequentialIds('p') })
    expect(imperial.openings).toHaveLength(2)
    expect(imperial.openings[0]).toMatchObject({
      type: 'door',
      name: 'Door 1',
      wallId: imperial.walls[0].id,
      width: 36,
      height: 80,
      quantity: 1,
      headerSize: '2x8',
    })
    expect(imperial.openings[1]).toMatchObject({
      type: 'window',
      wallId: imperial.walls[1].id,
      height: 48,
    })

    const metric = convertTakeoff(doc, { system: 'metric', generateId: sequentialIds('p') })
    expect(metric.openings[0]).toMatchObject({ width: 914, height: 2032 })
  })

  it('produces values the app itself accepts as a valid opening on its wall', () => {
    const base = quarterInchRectangle()
    const doc = addOpening(base, opening(base.walls[0].id))
    for (const system of ['imperial', 'metric'] as const) {
      const { walls, openings } = convertTakeoff(doc, { system, generateId: sequentialIds('p') })
      const wall = walls[0]
      const check = validateOpeningAgainstWall(
        smallLengthToInches(openings[0].width, system),
        smallLengthToInches(openings[0].height, system),
        lengthToInches(wall.length, system),
        lengthToInches(wall.height, system),
      )
      expect(check.valid).toBe(true)
      expect(smallLengthToInches(openings[0].width, system)).toBeCloseTo(36, 1)
      expect(lengthToInches(wall.length, system)).toBeCloseTo(360, 0)
    }
  })

  it('skips openings that do not fit and walls with no usable size', () => {
    const base = quarterInchRectangle()
    let doc = addOpening(base, opening(base.walls[0].id, { t: 0.99 }))
    doc = addOpening(doc, opening(base.walls[1].id, { id: 'o-2', name: 'Door 2', heightIn: 120 }))
    doc = addOpening(doc, opening(base.walls[2].id, { id: 'o-3', name: 'Door 3' }))
    doc = updateWall(doc, base.walls[2].id, { heightIn: 40 * 12 })
    const result = convertTakeoff(doc, { system: 'imperial', generateId: sequentialIds('p') })
    expect(result.walls).toHaveLength(3)
    expect(result.skippedWalls).toEqual([
      { id: base.walls[2].id, name: 'Wall 3', reason: 'invalid-height' },
    ])
    expect(result.openings).toEqual([])
    expect(result.skippedOpenings.map((s) => s.reason)).toEqual([
      'past-wall-end',
      'taller-than-wall',
      'wall-skipped',
    ])
  })

  it('skips walls longer than the app allows (a sign of a bad calibration)', () => {
    const doc = traceLoop(
      [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y: 10 },
      ],
      { pixelsPerInch: 0.1, source: 'calibration', label: '' },
    )
    const nodes = buildNodeMap(doc)
    if (!doc.scale) throw new Error('scale')
    expect(wallLengthIn(nodes, doc.walls[0], doc.scale)).toBe(10000)
    const result = convertTakeoff(doc, { system: 'imperial', generateId: sequentialIds('p') })
    expect(result.skippedWalls.map((s) => s.reason)).toEqual(['too-long', 'too-long'])
    expect(result.walls).toHaveLength(1)
  })
})

describe('applyTakeoff', () => {
  const existing = createTestProject({
    walls: [
      { id: 'old-1', name: 'Wall 1', length: 12, height: 8 },
      { id: 'old-2', name: 'Garage', length: 20, height: 9 },
    ],
    openings: [
      {
        id: 'old-o',
        type: 'door',
        name: 'Entry',
        wallId: 'old-1',
        width: 36,
        height: 80,
        quantity: 1,
        headerSize: '2x8',
      },
    ],
  })

  it('appends without touching existing walls and avoids name clashes', () => {
    const base = quarterInchRectangle()
    const doc = addOpening(base, opening(base.walls[0].id))
    const { project, summary, links } = applyTakeoff(existing, doc, {
      mode: 'append',
      generateId: sequentialIds('p'),
    })
    expect(project.walls).toHaveLength(6)
    expect(project.walls.slice(0, 2)).toEqual(existing.walls)
    expect(project.walls.map((w) => w.name)).toEqual([
      'Wall 1',
      'Garage',
      'Wall 1 (plan)',
      'Wall 2',
      'Wall 3',
      'Wall 4',
    ])
    expect(project.openings).toHaveLength(2)
    expect(project.openings[1].wallId).toBe(project.walls[2].id)
    expect(summary).toMatchObject({
      wallsAdded: 4,
      wallsUpdated: 0,
      openingsAdded: 1,
      openingsUpdated: 0,
    })
    expect(summary.wallsRemoved).toEqual([])
    expect(Object.keys(links.walls)).toHaveLength(4)
    expect(existing.walls).toHaveLength(2)
  })

  it('updates in place when the same tracing is applied again', () => {
    const base = quarterInchRectangle()
    const doc = addOpening(base, opening(base.walls[0].id))
    const ids = sequentialIds('p')
    const first = applyTakeoff(existing, doc, { mode: 'append', generateId: ids })
    const taller = updateWall(doc, base.walls[0].id, { heightIn: 108, name: 'Front' })
    const second = applyTakeoff(first.project, taller, {
      mode: 'append',
      generateId: ids,
      links: first.links,
    })
    expect(second.project.walls).toHaveLength(6)
    expect(second.project.openings).toHaveLength(2)
    expect(second.project.walls[2]).toMatchObject({
      id: first.project.walls[2].id,
      name: 'Front',
      height: 9,
    })
    expect(second.summary).toMatchObject({
      wallsAdded: 0,
      wallsUpdated: 4,
      openingsAdded: 0,
      openingsUpdated: 1,
    })
    expect(second.links).toEqual(first.links)
  })

  it('adds again when a previously applied wall was deleted from the project', () => {
    const doc = quarterInchRectangle()
    const ids = sequentialIds('p')
    const first = applyTakeoff(existing, doc, { mode: 'append', generateId: ids })
    const pruned = {
      ...first.project,
      walls: first.project.walls.filter((w) => w.id !== first.project.walls[5].id),
    }
    const second = applyTakeoff(pruned, doc, { mode: 'append', generateId: ids, links: first.links })
    expect(second.project.walls).toHaveLength(6)
    expect(second.summary).toMatchObject({ wallsAdded: 1, wallsUpdated: 3 })
  })

  it('replaces existing walls and reports what is removed', () => {
    const base = quarterInchRectangle()
    const doc = addOpening(base, opening(base.walls[0].id))
    const { project, summary } = applyTakeoff(existing, doc, {
      mode: 'replace',
      generateId: sequentialIds('p'),
    })
    expect(project.walls.map((w) => w.name)).toEqual(['Wall 1', 'Wall 2', 'Wall 3', 'Wall 4'])
    expect(project.walls.map((w) => w.length)).toEqual([30, 24, 30, 24])
    expect(project.openings).toHaveLength(1)
    expect(summary.wallsRemoved.map((w) => w.id)).toEqual(['old-1', 'old-2'])
    expect(summary.openingsRemoved.map((o) => o.id)).toEqual(['old-o'])
    expect(project.openings.every((o) => project.walls.some((w) => w.id === o.wallId))).toBe(true)
    expect(project.settings).toBe(existing.settings)
  })
})

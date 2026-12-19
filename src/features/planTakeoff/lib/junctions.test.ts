import { describe, expect, it } from 'vitest'
import {
  addOpening,
  addSegment,
  buildNodeMap,
  moveNode,
  setWallLengthOverride,
  splitWallAt,
  splitWallAtNode,
  splitWallsAtJunctions,
  tracedWallLengthIn,
  wallLengthIn,
  wallLengthPx,
} from './doc'
import { findClosedLoops } from './geometry'
import { findOpeningIssues } from './openings'
import {
  calibrationErrorPct,
  clickPrecisionInches,
  scaleCheckDifferencePct,
  scaleCheckVerdict,
} from './scale'
import { parseSession, serializeSession } from './sessionCodec'
import { rayThroughSegment, snapPoint } from './snapping'
import { sequentialIds, traceLoop, createTestProject } from './testUtils'
import { applyTakeoff } from './toProject'
import type { PlanScale, TakeoffDoc, TakeoffOpening } from './types'

const scale: PlanScale = { pixelsPerInch: 2, source: 'calibration', label: 'test' }
/** 40 ft x 24 ft at 2 px per inch. */
const rectangle = [
  { x: 0, y: 0 },
  { x: 960, y: 0 },
  { x: 960, y: 576 },
  { x: 0, y: 576 },
]

function totalPx(doc: TakeoffDoc): number {
  const nodes = buildNodeMap(doc)
  return doc.walls.reduce((sum, wall) => sum + wallLengthPx(nodes, wall), 0)
}

function opening(wallId: string, t: number, id: string, widthIn = 36): TakeoffOpening {
  return { id, kind: 'door', name: id, wallId, t, widthIn, heightIn: 80, headerSize: '2x8' }
}

describe('splitWallAt', () => {
  it('replaces one wall with two that share a new node', () => {
    const doc = traceLoop(rectangle, scale)
    const top = doc.walls[0]
    const result = splitWallAt(doc, top.id, { x: 384, y: 3 }, sequentialIds('s'))
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.doc.walls).toHaveLength(5)
    expect(result.doc.nodes).toHaveLength(5)
    const nodes = buildNodeMap(result.doc)
    // The junction is projected onto the wall, not left where the click was.
    expect(nodes.get(result.nodeId)).toMatchObject({ x: 384, y: 0 })
    const first = result.doc.walls.find((w) => w.id === top.id)
    const second = result.doc.walls.find((w) => w.id === result.newWallId)
    expect(first).toMatchObject({ a: top.a, b: result.nodeId, name: top.name })
    expect(second).toMatchObject({ a: result.nodeId, b: top.b, heightIn: top.heightIn })
    expect(second?.name).toBe('Wall 5')
    expect(result.doc.nextWallNumber).toBe(doc.nextWallNumber + 1)
    // No length is gained or lost.
    expect(totalPx(result.doc)).toBeCloseTo(totalPx(doc), 9)
    // The two halves sit where the original wall was, in order.
    expect(result.doc.walls.map((w) => w.id).slice(0, 2)).toEqual([top.id, result.newWallId])
  })

  it('reuses an end node instead of making a zero-length wall', () => {
    const doc = traceLoop(rectangle, scale)
    const top = doc.walls[0]
    const atStart = splitWallAt(doc, top.id, { x: 0.2, y: 0 }, sequentialIds('s'))
    expect(atStart).toEqual({ doc, nodeId: top.a, newWallId: null })
    const atEnd = splitWallAt(doc, top.id, { x: 1200, y: 0 }, sequentialIds('s'))
    expect(atEnd).toEqual({ doc, nodeId: top.b, newWallId: null })
    expect(splitWallAt(doc, 'missing', { x: 1, y: 1 }, sequentialIds('s'))).toBeNull()
  })

  it('keeps openings at the same real position on the correct half', () => {
    let doc = traceLoop(rectangle, scale)
    const top = doc.walls[0]
    // Wall is 480 in long. Doors centred at 96 in and 360 in.
    doc = addOpening(doc, opening(top.id, 0.2, 'left'))
    doc = addOpening(doc, opening(top.id, 0.75, 'right'))
    const result = splitWallAt(doc, top.id, { x: 384, y: 0 }, sequentialIds('s'))
    if (!result) throw new Error('expected a split')
    const nodes = buildNodeMap(result.doc)
    const left = result.doc.openings.find((o) => o.id === 'left')
    const right = result.doc.openings.find((o) => o.id === 'right')
    expect(left?.wallId).toBe(top.id)
    expect(right?.wallId).toBe(result.newWallId)
    const firstWall = result.doc.walls.find((w) => w.id === top.id)
    const secondWall = result.doc.walls.find((w) => w.id === result.newWallId)
    if (!left || !right || !firstWall || !secondWall) throw new Error('missing pieces')
    expect(left.t * wallLengthIn(nodes, firstWall, scale)).toBeCloseTo(96, 9)
    // 192 in of first half + position on the second half = 360 in from the start.
    expect(192 + right.t * wallLengthIn(nodes, secondWall, scale)).toBeCloseTo(360, 9)
    expect(result.doc.openings).toHaveLength(2)
  })

  it('flags an opening the split leaves without room, rather than dropping it', () => {
    let doc = traceLoop(rectangle, scale)
    const top = doc.walls[0]
    doc = addOpening(doc, opening(top.id, 0.4, 'straddle'))
    // Split 6 in to the right of the door centre: the door now overhangs.
    const result = splitWallAt(doc, top.id, { x: 396, y: 0 }, sequentialIds('s'))
    if (!result) throw new Error('expected a split')
    expect(result.doc.openings).toHaveLength(1)
    const nodes = buildNodeMap(result.doc)
    const issues = findOpeningIssues(
      result.doc.walls.map((w) => ({ id: w.id, lengthIn: wallLengthIn(nodes, w, scale), heightIn: w.heightIn })),
      result.doc.openings.map((o) => ({ id: o.id, wallId: o.wallId, t: o.t, widthIn: o.widthIn, heightIn: o.heightIn })),
    )
    expect(issues.has('straddle')).toBe(true)
  })

  it('shares a typed length between the halves in proportion', () => {
    let doc = traceLoop(rectangle, scale)
    const top = doc.walls[0]
    doc = setWallLengthOverride(doc, top.id, 500)
    const result = splitWallAt(doc, top.id, { x: 384, y: 0 }, sequentialIds('s'))
    if (!result) throw new Error('expected a split')
    const halves = result.doc.walls.filter((w) => w.id === top.id || w.id === result.newWallId)
    expect(halves.map((w) => w.lengthOverrideIn)).toEqual([200, 300])
  })
})

describe('T-junctions while tracing', () => {
  it('splits the wall an interior wall ends on, so both rooms are detected', () => {
    const outer = traceLoop(rectangle, scale)
    const [top, , bottom] = outer.walls
    expect(findClosedLoops(outer.nodes, outer.walls)).toHaveLength(1)

    const ids = sequentialIds('j')
    const added = addSegment(
      outer,
      { point: { x: 384, y: 0 }, splitWallId: top.id },
      { point: { x: 384, y: 576 }, splitWallId: bottom.id },
      ids,
    )
    expect(added).not.toBeNull()
    if (!added) return
    // 4 outer walls -> 6 after two splits, plus the partition.
    expect(added.doc.walls).toHaveLength(7)
    expect(added.doc.nodes).toHaveLength(6)
    const loops = findClosedLoops(added.doc.nodes, added.doc.walls)
    expect(loops).toHaveLength(2)
    const areas = loops.map((loop) => loop.area).sort((a, b) => a - b)
    expect(areas[0]).toBeCloseTo(384 * 576, 6)
    expect(areas[1]).toBeCloseTo(576 * 576, 6)
    // Splitting adds no length: outer perimeter plus the 576 px partition.
    expect(totalPx(added.doc)).toBeCloseTo(totalPx(outer) + 576, 6)
    // Every wall has a unique name and id.
    expect(new Set(added.doc.walls.map((w) => w.id)).size).toBe(7)
    expect(new Set(added.doc.walls.map((w) => w.name)).size).toBe(7)
  })

  it('without the split the second room is not detected', () => {
    const outer = traceLoop(rectangle, scale)
    const added = addSegment(outer, { point: { x: 384, y: 0 } }, { point: { x: 384, y: 576 } }, sequentialIds('j'))
    if (!added) throw new Error('expected a segment')
    expect(findClosedLoops(added.doc.nodes, added.doc.walls)).toHaveLength(1)
    // The repair pass finds both resting ends and splits the walls under them.
    const repaired = splitWallsAtJunctions(added.doc, sequentialIds('r'))
    expect(repaired.walls).toHaveLength(7)
    expect(findClosedLoops(repaired.nodes, repaired.walls)).toHaveLength(2)
    expect(totalPx(repaired)).toBeCloseTo(totalPx(added.doc), 6)
    // Running it again changes nothing.
    expect(splitWallsAtJunctions(repaired, sequentialIds('q'))).toBe(repaired)
  })

  it('rejects a segment that only runs along the wall it starts on', () => {
    const outer = traceLoop(rectangle, scale)
    const top = outer.walls[0]
    const added = addSegment(
      outer,
      { point: { x: 100, y: 0 }, splitWallId: top.id },
      { nodeId: top.b },
      sequentialIds('j'),
    )
    // The split already made a wall from the junction to that corner.
    expect(added).toBeNull()
  })

  it('attaches a dragged endpoint to the wall it is dropped on', () => {
    const outer = traceLoop(rectangle, scale)
    const top = outer.walls[0]
    const ids = sequentialIds('j')
    const stub = addSegment(outer, { point: { x: 384, y: 300 } }, { point: { x: 384, y: 100 } }, ids)
    if (!stub) throw new Error('expected a segment')
    const moved = moveNode(stub.doc, stub.toNodeId, { x: 384, y: 0 })
    const result = splitWallAtNode(moved, top.id, stub.toNodeId, ids)
    expect(result.newWallId).not.toBeNull()
    expect(result.doc.walls).toHaveLength(6)
    const sharing = result.doc.walls.filter((w) => w.a === stub.toNodeId || w.b === stub.toNodeId)
    expect(sharing).toHaveLength(3)
    // Dropping it on a wall it already ends is a no-op.
    expect(splitWallAtNode(result.doc, top.id, stub.toNodeId, ids).newWallId).toBeNull()
  })

  it('applies split walls to a project without duplicating on re-apply', () => {
    const outer = traceLoop(rectangle, scale)
    const project = createTestProject()
    const ids = sequentialIds('p')
    const first = applyTakeoff(project, outer, { mode: 'append', generateId: ids })
    expect(first.project.walls).toHaveLength(4)
    const added = addSegment(
      outer,
      { point: { x: 384, y: 0 }, splitWallId: outer.walls[0].id },
      { point: { x: 384, y: 576 }, splitWallId: outer.walls[2].id },
      sequentialIds('j'),
    )
    if (!added) throw new Error('expected a segment')
    const second = applyTakeoff(first.project, added.doc, { mode: 'append', generateId: ids, links: first.links })
    expect(second.project.walls).toHaveLength(7)
    expect(second.summary).toMatchObject({ wallsUpdated: 4, wallsAdded: 3 })
    // The first half of the split top wall is still the project wall it was.
    const linkedTop = first.links.walls[outer.walls[0].id]
    expect(second.project.walls.find((w) => w.id === linkedTop)?.length).toBe(16)
    const total = second.project.walls.reduce((sum, w) => sum + w.length, 0)
    expect(total).toBeCloseTo(40 * 2 + 24 * 2 + 24, 6)
  })
})

describe('snapping onto a wall under an angle constraint', () => {
  const nodes = [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 400, y: 0 },
  ]
  const segments = [{ id: 'ab', a: nodes[0], b: nodes[1] }]

  it('stops a constrained line exactly on the wall it reaches', () => {
    const result = snapPoint({
      raw: { x: 201, y: 4 },
      anchor: { x: 200, y: 300 },
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'soft',
    })
    expect(result).toEqual({ point: { x: 200, y: 0 }, kind: 'wall', wallId: 'ab' })
  })

  it('stays an angle snap away from any wall', () => {
    const result = snapPoint({
      raw: { x: 201, y: 150 },
      anchor: { x: 200, y: 300 },
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'soft',
    })
    expect(result.kind).toBe('angle')
    expect(result.point).toEqual({ x: 200, y: 150 })
  })

  it('finds where a line crosses a segment', () => {
    expect(rayThroughSegment({ x: 0, y: 10 }, { x: 10, y: 10 }, { x: 50, y: 0 }, { x: 50, y: 20 })).toEqual({ x: 50, y: 10 })
    expect(rayThroughSegment({ x: 0, y: 10 }, { x: 10, y: 10 }, { x: 50, y: 20 }, { x: 50, y: 40 })).toBeNull()
    expect(rayThroughSegment({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 })).toBeNull()
  })
})

describe('typed wall lengths', () => {
  it('overrides the traced length until cleared or the wall is re-traced', () => {
    const doc = traceLoop(rectangle, scale)
    const top = doc.walls[0]
    const typed = setWallLengthOverride(doc, top.id, 485.5)
    const nodes = buildNodeMap(typed)
    expect(wallLengthIn(nodes, typed.walls[0], scale)).toBe(485.5)
    expect(tracedWallLengthIn(nodes, typed.walls[0], scale)).toBe(480)
    expect(wallLengthIn(nodes, typed.walls[1], scale)).toBe(288)

    const cleared = setWallLengthOverride(typed, top.id, null)
    expect('lengthOverrideIn' in cleared.walls[0]).toBe(false)
    expect(setWallLengthOverride(typed, top.id, -4).walls[0].lengthOverrideIn).toBeUndefined()

    const dragged = moveNode(typed, top.b, { x: 900, y: 0 })
    expect(dragged.walls[0].lengthOverrideIn).toBeUndefined()
    expect(wallLengthIn(buildNodeMap(dragged), dragged.walls[0], scale)).toBe(450)
  })

  it('is what gets sent to the project', () => {
    const doc = setWallLengthOverride(traceLoop(rectangle, scale), 't-3', 485.5)
    const wallId = doc.walls.find((w) => w.lengthOverrideIn !== undefined)?.id
    expect(wallId).toBeDefined()
    const result = applyTakeoff(createTestProject(), doc, { mode: 'append', generateId: sequentialIds('p') })
    const lengths = result.project.walls.map((w) => w.length)
    // 485.5 in = 40.4583 ft; the others keep their traced 40 / 24 ft.
    expect(lengths.filter((l) => Math.abs(l - 485.5 / 12) < 1e-3)).toHaveLength(1)
    expect(lengths.filter((l) => l === 24)).toHaveLength(2)
  })

  it('survives a save and reload', () => {
    const doc = setWallLengthOverride(traceLoop(rectangle, scale), 't-3', 485.5)
    const checked: TakeoffDoc = {
      ...doc,
      scale: { ...scale, referencePixels: 960, check: { expectedIn: 288, measuredIn: 289 } },
    }
    const restored = parseSession(
      serializeSession({ version: 1, doc: checked, plan: null, links: { walls: {}, openings: {} }, angleSnap: true, planOpacity: 1 }),
    )
    expect(restored?.doc.walls.filter((w) => w.lengthOverrideIn === 485.5)).toHaveLength(1)
    expect(restored?.doc.scale).toEqual(checked.scale)
    // Garbage in a stored check is dropped, not trusted.
    const bad = JSON.parse(serializeSession({ version: 1, doc: checked, plan: null, links: { walls: {}, openings: {} }, angleSnap: true, planOpacity: 1 })) as { doc: { scale: { check: unknown }; walls: { lengthOverrideIn?: unknown }[] } }
    bad.doc.scale.check = { expectedIn: 'x', measuredIn: -1 }
    bad.doc.walls.forEach((w) => { w.lengthOverrideIn = -5 })
    const cleaned = parseSession(JSON.stringify(bad))
    expect(cleaned?.doc.scale?.check).toBeUndefined()
    expect(cleaned?.doc.walls.every((w) => w.lengthOverrideIn === undefined)).toBe(true)
  })
})

describe('checking the scale against a second dimension', () => {
  it('reports the signed percentage difference', () => {
    expect(scaleCheckDifferencePct({ expectedIn: 288, measuredIn: 288 })).toBe(0)
    expect(scaleCheckDifferencePct({ expectedIn: 200, measuredIn: 203 })).toBeCloseTo(1.5, 9)
    expect(scaleCheckDifferencePct({ expectedIn: 200, measuredIn: 190 })).toBeCloseTo(-5, 9)
    expect(scaleCheckDifferencePct({ expectedIn: 0, measuredIn: 190 })).toBeNull()
    expect(scaleCheckDifferencePct({ expectedIn: 10, measuredIn: Number.NaN })).toBeNull()
  })

  it('grades the difference', () => {
    expect(scaleCheckVerdict(0.3)).toBe('match')
    expect(scaleCheckVerdict(-0.5)).toBe('match')
    expect(scaleCheckVerdict(1.2)).toBe('close')
    expect(scaleCheckVerdict(-2)).toBe('close')
    expect(scaleCheckVerdict(2.1)).toBe('mismatch')
    expect(scaleCheckVerdict(-9)).toBe('mismatch')
  })

  it('estimates click precision from the scale', () => {
    // 2 px per inch, each end within 1.5 px: a wall can be 1.5 in off.
    expect(clickPrecisionInches(scale)).toBe(1.5)
    expect(calibrationErrorPct({ ...scale, referencePixels: 600 })).toBeCloseTo(0.5, 9)
    expect(calibrationErrorPct(scale)).toBeNull()
    expect(calibrationErrorPct({ ...scale, source: 'preset', referencePixels: 600 })).toBeNull()
  })
})

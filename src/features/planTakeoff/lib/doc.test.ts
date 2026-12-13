import { describe, expect, it } from 'vitest'
import {
  addOpening,
  addSegment,
  buildNodeMap,
  clearTracing,
  createEmptyDoc,
  deleteOpening,
  deleteWall,
  mergeNodes,
  moveNode,
  nextOpeningName,
  rescaleDoc,
  updateOpening,
  updateWall,
  wallLengthIn,
  wallLengthPx,
} from './doc'
import { enclosedArea } from './geometry'
import { sequentialIds, traceLoop } from './testUtils'
import type { PlanScale, TakeoffOpening } from './types'

const scale: PlanScale = { pixelsPerInch: 2, source: 'calibration', label: 'test' }
const square = [
  { x: 0, y: 0 },
  { x: 240, y: 0 },
  { x: 240, y: 240 },
  { x: 0, y: 240 },
]

function door(wallId: string, id = 'door-1'): TakeoffOpening {
  return { id, kind: 'door', name: 'Door 1', wallId, t: 0.5, widthIn: 36, heightIn: 80, headerSize: '2x8' }
}

describe('addSegment', () => {
  it('creates nodes for free points and names walls in sequence', () => {
    const ids = sequentialIds()
    const first = addSegment(createEmptyDoc(96), { point: { x: 0, y: 0 } }, { point: { x: 100, y: 0 } }, ids)
    expect(first).not.toBeNull()
    if (!first) return
    expect(first.doc.nodes).toHaveLength(2)
    expect(first.doc.walls[0]).toMatchObject({ name: 'Wall 1', heightIn: 96 })
    const second = addSegment(first.doc, { nodeId: first.toNodeId }, { point: { x: 100, y: 50 } }, ids)
    expect(second?.doc.nodes).toHaveLength(3)
    expect(second?.doc.walls[1].name).toBe('Wall 2')
    expect(second?.doc.walls[1].a).toBe(first.toNodeId)
  })

  it('rejects zero-length and duplicate segments', () => {
    const ids = sequentialIds()
    const first = addSegment(createEmptyDoc(96), { point: { x: 0, y: 0 } }, { point: { x: 100, y: 0 } }, ids)
    if (!first) throw new Error('expected a segment')
    expect(addSegment(first.doc, { nodeId: first.toNodeId }, { nodeId: first.toNodeId }, ids)).toBeNull()
    expect(addSegment(first.doc, { nodeId: first.toNodeId }, { point: { x: 100, y: 0.1 } }, ids)).toBeNull()
    expect(addSegment(first.doc, { nodeId: first.toNodeId }, { nodeId: first.fromNodeId }, ids)).toBeNull()
    expect(addSegment(first.doc, { nodeId: 'nope' }, { point: { x: 5, y: 5 } }, ids)).toBeNull()
  })

  it('closes a loop by reusing the start node', () => {
    const doc = traceLoop(square, scale)
    expect(doc.nodes).toHaveLength(4)
    expect(doc.walls).toHaveLength(4)
    expect(doc.walls[3].b).toBe(doc.walls[0].a)
    expect(enclosedArea(doc.nodes, doc.walls)).toBeCloseTo(240 * 240)
  })
})

describe('editing', () => {
  it('measures walls in pixels and real units', () => {
    const doc = traceLoop(square, scale)
    const nodes = buildNodeMap(doc)
    expect(wallLengthPx(nodes, doc.walls[0])).toBe(240)
    expect(wallLengthIn(nodes, doc.walls[0], scale)).toBe(120)
  })

  it('moves a shared endpoint, changing both attached walls', () => {
    const doc = traceLoop(square, scale)
    const corner = doc.walls[0].b
    const moved = moveNode(doc, corner, { x: 300, y: 0 })
    const nodes = buildNodeMap(moved)
    expect(wallLengthPx(nodes, moved.walls[0])).toBe(300)
    expect(wallLengthPx(nodes, moved.walls[1])).toBeCloseTo(Math.hypot(60, 240))
    expect(doc.nodes.find((n) => n.id === corner)?.x).toBe(240)
  })

  it('deletes a wall with its openings and orphaned nodes', () => {
    const ids = sequentialIds()
    const first = addSegment(createEmptyDoc(96), { point: { x: 0, y: 0 } }, { point: { x: 100, y: 0 } }, ids)
    if (!first) throw new Error('expected a segment')
    const second = addSegment(first.doc, { nodeId: first.toNodeId }, { point: { x: 100, y: 50 } }, ids)
    if (!second) throw new Error('expected a segment')
    const withDoor = addOpening(second.doc, door(second.wallId))
    const after = deleteWall(withDoor, second.wallId)
    expect(after.walls).toHaveLength(1)
    expect(after.openings).toHaveLength(0)
    expect(after.nodes).toHaveLength(2)
    expect(deleteWall(after, 'missing')).toBe(after)
  })

  it('updates wall and opening properties', () => {
    const doc = traceLoop(square, scale)
    const wallId = doc.walls[0].id
    const renamed = updateWall(doc, wallId, { name: 'North', heightIn: 108 })
    expect(renamed.walls[0]).toMatchObject({ name: 'North', heightIn: 108 })
    const withDoor = addOpening(renamed, door(wallId))
    const wider = updateOpening(withDoor, 'door-1', { widthIn: 72, headerSize: 'lvl' })
    expect(wider.openings[0]).toMatchObject({ widthIn: 72, headerSize: 'lvl', wallId })
    expect(deleteOpening(wider, 'door-1').openings).toHaveLength(0)
    expect(nextOpeningName(withDoor, 'door')).toBe('Door 2')
    expect(nextOpeningName(withDoor, 'window')).toBe('Window 1')
  })

  it('welds one endpoint onto another, closing an open run', () => {
    const ids = sequentialIds()
    let doc = createEmptyDoc(96)
    const a = addSegment(doc, { point: { x: 0, y: 0 } }, { point: { x: 100, y: 0 } }, ids)
    if (!a) throw new Error('a')
    const b = addSegment(a.doc, { nodeId: a.toNodeId }, { point: { x: 100, y: 100 } }, ids)
    if (!b) throw new Error('b')
    const c = addSegment(b.doc, { nodeId: b.toNodeId }, { point: { x: 4, y: 3 } }, ids)
    if (!c) throw new Error('c')
    doc = c.doc
    expect(enclosedArea(doc.nodes, doc.walls)).toBe(0)
    const welded = mergeNodes(doc, c.toNodeId, a.fromNodeId)
    expect(welded.nodes).toHaveLength(3)
    expect(welded.walls).toHaveLength(3)
    expect(enclosedArea(welded.nodes, welded.walls)).toBeCloseTo(5000)
  })

  it('drops walls that collapse or duplicate when welding', () => {
    const doc = traceLoop(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
      scale,
    )
    const [n0, n1] = [doc.walls[0].a, doc.walls[0].b]
    const withDoor = addOpening(doc, door(doc.walls[0].id))
    const welded = mergeNodes(withDoor, n1, n0)
    // Wall 1 collapses; walls 2 and 3 now join the same two nodes.
    expect(welded.walls).toHaveLength(1)
    expect(welded.nodes).toHaveLength(2)
    expect(welded.openings).toHaveLength(0)
    expect(mergeNodes(doc, n0, n0)).toBe(doc)
  })

  it('clears the tracing but keeps scale and default height', () => {
    const cleared = clearTracing(traceLoop(square, scale, 108))
    expect(cleared.walls).toEqual([])
    expect(cleared.nodes).toEqual([])
    expect(cleared.scale).toEqual(scale)
    expect(cleared.defaultWallHeightIn).toBe(108)
    expect(cleared.nextWallNumber).toBe(1)
  })

  it('rescales to a raster of another size without changing real lengths', () => {
    const doc = traceLoop(square, scale)
    const half = rescaleDoc(doc, 0.5)
    const nodes = buildNodeMap(half)
    expect(wallLengthPx(nodes, half.walls[0])).toBe(120)
    expect(half.scale?.pixelsPerInch).toBe(1)
    if (!half.scale) throw new Error('scale')
    expect(wallLengthIn(nodes, half.walls[0], half.scale)).toBe(120)
    expect(rescaleDoc(doc, 1)).toBe(doc)
    expect(rescaleDoc(doc, 0)).toBe(doc)
  })
})

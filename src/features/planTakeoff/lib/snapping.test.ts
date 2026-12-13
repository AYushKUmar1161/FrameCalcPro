import { describe, expect, it } from 'vitest'
import { nearestNode, nearestSegment, snapPoint, type SnapSegment } from './snapping'
import type { PlanNode } from './types'

const nodes: PlanNode[] = [
  { id: 'a', x: 0, y: 0 },
  { id: 'b', x: 100, y: 0 },
  { id: 'c', x: 100, y: 80 },
]
const segments: SnapSegment[] = [
  { id: 'ab', a: nodes[0], b: nodes[1] },
  { id: 'bc', a: nodes[1], b: nodes[2] },
]

describe('snapPoint', () => {
  it('snaps to an existing endpoint within tolerance', () => {
    const result = snapPoint({
      raw: { x: 96, y: 77 },
      anchor: null,
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'off',
    })
    expect(result).toEqual({ point: { x: 100, y: 80 }, kind: 'node', nodeId: 'c' })
  })

  it('picks the closest endpoint when several are in range', () => {
    const close: PlanNode[] = [
      { id: 'p', x: 0, y: 0 },
      { id: 'q', x: 6, y: 0 },
    ]
    expect(nearestNode({ x: 4, y: 0 }, close, 10)?.id).toBe('q')
    expect(nearestNode({ x: 4, y: 0 }, close, 10, new Set(['q']))?.id).toBe('p')
    expect(nearestNode({ x: 40, y: 0 }, close, 10)).toBeNull()
  })

  it('closes a loop: the start endpoint wins over the angle constraint', () => {
    const result = snapPoint({
      raw: { x: 4, y: 5 },
      anchor: { x: 0, y: 80 },
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'hard',
    })
    expect(result.kind).toBe('node')
    expect(result.nodeId).toBe('a')
  })

  it('always constrains the angle in hard mode (Shift)', () => {
    const result = snapPoint({
      raw: { x: 300, y: 180 },
      anchor: { x: 200, y: 100 },
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'hard',
    })
    expect(result.kind).toBe('angle')
    expect(result.point.x - 200).toBeCloseTo(result.point.y - 100)
  })

  it('constrains the angle in soft mode only when nearly aligned', () => {
    const aligned = snapPoint({
      raw: { x: 400, y: 203 },
      anchor: { x: 200, y: 200 },
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'soft',
    })
    expect(aligned).toEqual({ point: { x: 400, y: 200 }, kind: 'angle' })

    const free = snapPoint({
      raw: { x: 400, y: 260 },
      anchor: { x: 200, y: 200 },
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'soft',
    })
    expect(free).toEqual({ point: { x: 400, y: 260 }, kind: 'free' })
  })

  it('does not constrain the angle when it is switched off', () => {
    const result = snapPoint({
      raw: { x: 400, y: 201 },
      anchor: { x: 200, y: 200 },
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'off',
    })
    expect(result.kind).toBe('free')
  })

  it('lands on an endpoint the constrained ray passes through', () => {
    const result = snapPoint({
      raw: { x: 103, y: 62 },
      anchor: { x: 100, y: 200 },
      nodes,
      segments,
      tolerance: 30,
      angleMode: 'hard',
    })
    expect(result.kind).toBe('node')
    expect(result.nodeId).toBe('c')
  })

  it('snaps onto the face of a wall', () => {
    const result = snapPoint({
      raw: { x: 50, y: 6 },
      anchor: null,
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'off',
    })
    expect(result).toEqual({ point: { x: 50, y: 0 }, kind: 'wall', wallId: 'ab' })
  })

  it('respects exclusions while dragging an endpoint', () => {
    const result = snapPoint({
      raw: { x: 99, y: 2 },
      anchor: null,
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'off',
      excludeNodeIds: new Set(['b']),
      excludeSegmentIds: new Set(['ab', 'bc']),
    })
    expect(result.kind).toBe('free')
  })

  it('returns the raw point when nothing is near', () => {
    const result = snapPoint({
      raw: { x: 500, y: 500 },
      anchor: null,
      nodes,
      segments,
      tolerance: 10,
      angleMode: 'soft',
    })
    expect(result).toEqual({ point: { x: 500, y: 500 }, kind: 'free' })
  })
})

describe('nearestSegment', () => {
  it('returns the closest wall and where along it the point falls', () => {
    const hit = nearestSegment({ x: 104, y: 20 }, segments, 10)
    expect(hit?.segment.id).toBe('bc')
    expect(hit?.t).toBeCloseTo(0.25)
    expect(nearestSegment({ x: 50, y: 40 }, segments, 10)).toBeNull()
  })
})

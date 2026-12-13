import { describe, expect, it } from 'vitest'
import {
  angleDeviationDeg,
  constrainToAngle,
  distance,
  enclosedArea,
  findClosedLoops,
  polygonArea,
  polygonCentroid,
  projectPointOnSegment,
  type GraphEdge,
  type GraphNode,
} from './geometry'

describe('basic geometry', () => {
  it('measures distance', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
  })

  it('projects a point onto a segment', () => {
    const hit = projectPointOnSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })
    expect(hit.point).toEqual({ x: 5, y: 0 })
    expect(hit.t).toBe(0.5)
    expect(hit.distance).toBe(3)
  })

  it('clamps the projection to the segment ends', () => {
    const before = projectPointOnSegment({ x: -4, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })
    expect(before.point).toEqual({ x: 0, y: 0 })
    expect(before.t).toBe(0)
    expect(before.distance).toBe(5)
    const after = projectPointOnSegment({ x: 14, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })
    expect(after.t).toBe(1)
    expect(after.distance).toBe(5)
  })

  it('handles a zero-length segment', () => {
    const hit = projectPointOnSegment({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 })
    expect(hit.t).toBe(0)
    expect(hit.distance).toBe(5)
  })

  it('projects onto a diagonal segment', () => {
    const hit = projectPointOnSegment({ x: 0, y: 10 }, { x: 0, y: 0 }, { x: 10, y: 10 })
    expect(hit.point.x).toBeCloseTo(5)
    expect(hit.point.y).toBeCloseTo(5)
    expect(hit.distance).toBeCloseTo(Math.SQRT2 * 5)
  })
})

describe('angle constraint', () => {
  const anchor = { x: 100, y: 100 }

  it('snaps to horizontal, vertical and 45 degrees', () => {
    expect(constrainToAngle(anchor, { x: 200, y: 104 })).toEqual({ x: 200, y: 100 })
    expect(constrainToAngle(anchor, { x: 97, y: 20 })).toEqual({ x: 100, y: 20 })
    const diagonal = constrainToAngle(anchor, { x: 180, y: 190 })
    expect(diagonal.x - anchor.x).toBeCloseTo(diagonal.y - anchor.y)
    expect(diagonal.x).toBeCloseTo(185)
  })

  it('returns the anchor for a zero-length drag', () => {
    expect(constrainToAngle(anchor, anchor)).toEqual(anchor)
  })

  it('reports how far a direction is from the nearest 45 degree multiple', () => {
    expect(angleDeviationDeg(anchor, { x: 200, y: 100 })).toBeCloseTo(0)
    expect(angleDeviationDeg(anchor, { x: 100, y: 0 })).toBeCloseTo(0)
    expect(angleDeviationDeg(anchor, { x: 200, y: 200 })).toBeCloseTo(0)
    expect(angleDeviationDeg(anchor, { x: 0, y: 100 })).toBeCloseTo(0)
    const twoDegrees = { x: 100 + Math.cos(Math.PI / 90) * 50, y: 100 + Math.sin(Math.PI / 90) * 50 }
    expect(angleDeviationDeg(anchor, twoDegrees)).toBeCloseTo(2)
  })
})

describe('polygon area (shoelace)', () => {
  it('is independent of winding direction', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]
    expect(polygonArea(square)).toBe(100)
    expect(polygonArea([...square].reverse())).toBe(100)
  })

  it('handles an L shape and degenerate input', () => {
    const l = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ]
    expect(polygonArea(l)).toBe(300)
    expect(polygonArea([{ x: 0, y: 0 }, { x: 5, y: 5 }])).toBe(0)
  })

  it('finds the centroid', () => {
    const c = polygonCentroid([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ])
    expect(c.x).toBeCloseTo(5)
    expect(c.y).toBeCloseTo(10)
  })
})

function ring(points: [number, number][], prefix = 'n'): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes = points.map(([x, y], i) => ({ id: `${prefix}${i}`, x, y }))
  const edges = nodes.map((n, i) => ({ a: n.id, b: nodes[(i + 1) % nodes.length].id }))
  return { nodes, edges }
}

describe('closed loop detection', () => {
  it('finds a rectangle regardless of drawing direction', () => {
    const cw = ring([[0, 0], [30, 0], [30, 20], [0, 20]])
    const ccw = ring([[0, 0], [0, 20], [30, 20], [30, 0]])
    expect(enclosedArea(cw.nodes, cw.edges)).toBeCloseTo(600)
    expect(enclosedArea(ccw.nodes, ccw.edges)).toBeCloseTo(600)
    expect(findClosedLoops(cw.nodes, cw.edges)).toHaveLength(1)
  })

  it('reports nothing for an open run', () => {
    const { nodes, edges } = ring([[0, 0], [30, 0], [30, 20], [0, 20]])
    expect(enclosedArea(nodes, edges.slice(0, 3))).toBe(0)
    expect(findClosedLoops(nodes, edges.slice(0, 3))).toEqual([])
  })

  it('ignores dangling walls attached to a loop', () => {
    const { nodes, edges } = ring([[0, 0], [30, 0], [30, 20], [0, 20]])
    nodes.push({ id: 'tail', x: 60, y: 0 }, { id: 'inner', x: 10, y: 10 })
    edges.push({ a: 'n1', b: 'tail' }, { a: 'n0', b: 'inner' })
    expect(enclosedArea(nodes, edges)).toBeCloseTo(600)
  })

  it('splits a rectangle with a shared partition into two rooms', () => {
    const nodes: GraphNode[] = [
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 10, y: 0 },
      { id: 'c', x: 30, y: 0 },
      { id: 'd', x: 30, y: 20 },
      { id: 'e', x: 10, y: 20 },
      { id: 'f', x: 0, y: 20 },
    ]
    const edges: GraphEdge[] = [
      { a: 'a', b: 'b' },
      { a: 'b', b: 'c' },
      { a: 'c', b: 'd' },
      { a: 'd', b: 'e' },
      { a: 'e', b: 'f' },
      { a: 'f', b: 'a' },
      { a: 'b', b: 'e' },
    ]
    const loops = findClosedLoops(nodes, edges)
    expect(loops.map((l) => Math.round(l.area)).sort((p, q) => p - q)).toEqual([200, 400])
    expect(enclosedArea(nodes, edges)).toBeCloseTo(600)
  })

  it('sums separate buildings', () => {
    const house = ring([[0, 0], [30, 0], [30, 20], [0, 20]], 'h')
    const shed = ring([[100, 0], [110, 0], [110, 10], [100, 10]], 's')
    expect(
      enclosedArea([...house.nodes, ...shed.nodes], [...house.edges, ...shed.edges]),
    ).toBeCloseTo(700)
  })

  it('tolerates duplicate, self-referencing and dangling-id edges', () => {
    const { nodes, edges } = ring([[0, 0], [10, 0], [10, 10]])
    edges.push({ a: 'n0', b: 'n1' }, { a: 'n0', b: 'n0' }, { a: 'n0', b: 'missing' })
    expect(enclosedArea(nodes, edges)).toBeCloseTo(50)
  })

  it('handles 200 walls', () => {
    const points: [number, number][] = []
    for (let i = 0; i < 200; i++) {
      const angle = (i / 200) * Math.PI * 2
      points.push([Math.cos(angle) * 1000, Math.sin(angle) * 1000])
    }
    const { nodes, edges } = ring(points)
    const expected = 0.5 * 200 * 1000 * 1000 * Math.sin((2 * Math.PI) / 200)
    expect(enclosedArea(nodes, edges)).toBeCloseTo(expected, 3)
  })
})

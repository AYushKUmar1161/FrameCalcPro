import type { Point } from './types'

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

export interface SegmentProjection {
  /** Closest point on the segment. */
  point: Point
  /** Parameter of that point along the segment, clamped to 0..1. */
  t: number
  /** Distance from the queried point to `point`. */
  distance: number
}

/** Projects `p` onto the segment a→b, clamping to the segment's ends. */
export function projectPointOnSegment(
  p: Point,
  a: Point,
  b: Point,
): SegmentProjection {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) {
    return { point: { x: a.x, y: a.y }, t: 0, distance: distance(p, a) }
  }
  const raw = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq
  const t = Math.min(1, Math.max(0, raw))
  const point = { x: a.x + dx * t, y: a.y + dy * t }
  return { point, t, distance: distance(p, point) }
}

/** Direction of a→b in degrees, 0 = +x, measured in raster space, in (-180, 180]. */
export function segmentAngleDeg(a: Point, b: Point): number {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
}

/**
 * Smallest angle in degrees between the direction anchor→p and the nearest
 * multiple of `stepDeg`.
 */
export function angleDeviationDeg(
  anchor: Point,
  p: Point,
  stepDeg = 45,
): number {
  const angle = segmentAngleDeg(anchor, p)
  const nearest = Math.round(angle / stepDeg) * stepDeg
  return Math.abs(angle - nearest)
}

/**
 * Constrains `p` to the nearest ray from `anchor` whose direction is a
 * multiple of `stepDeg` (horizontal, vertical and 45° by default). The point
 * is projected onto that ray, so the cursor's distance along it is kept.
 */
export function constrainToAngle(
  anchor: Point,
  p: Point,
  stepDeg = 45,
): Point {
  const dx = p.x - anchor.x
  const dy = p.y - anchor.y
  if (dx === 0 && dy === 0) return { x: anchor.x, y: anchor.y }
  const step = (stepDeg * Math.PI) / 180
  const snapped = Math.round(Math.atan2(dy, dx) / step) * step
  const ux = Math.cos(snapped)
  const uy = Math.sin(snapped)
  const along = dx * ux + dy * uy
  // Rounding removes the 1e-16 noise cos/sin leave on axis-aligned rays.
  const round = (v: number) => Math.round(v * 1e6) / 1e6
  return { x: round(anchor.x + ux * along), y: round(anchor.y + uy * along) }
}

/** Signed shoelace area. Positive and negative orientations cancel. */
export function signedPolygonArea(points: readonly Point[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const q = points[(i + 1) % points.length]
    sum += p.x * q.y - q.x * p.y
  }
  return sum / 2
}

/** Area of a simple polygon by the shoelace formula. */
export function polygonArea(points: readonly Point[]): number {
  if (points.length < 3) return 0
  return Math.abs(signedPolygonArea(points))
}

export function polygonCentroid(points: readonly Point[]): Point {
  const area = signedPolygonArea(points)
  if (points.length === 0) return { x: 0, y: 0 }
  if (Math.abs(area) < 1e-9) {
    const sum = points.reduce(
      (acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }),
      { x: 0, y: 0 },
    )
    return { x: sum.x / points.length, y: sum.y / points.length }
  }
  let cx = 0
  let cy = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const q = points[(i + 1) % points.length]
    const cross = p.x * q.y - q.x * p.y
    cx += (p.x + q.x) * cross
    cy += (p.y + q.y) * cross
  }
  return { x: cx / (6 * area), y: cy / (6 * area) }
}

export interface GraphNode extends Point {
  id: string
}

export interface GraphEdge {
  a: string
  b: string
}

export interface ClosedLoop {
  nodeIds: string[]
  points: Point[]
  /** Area in the square of the input units. */
  area: number
  centroid: Point
}

/**
 * Finds the closed loops (bounded faces) of a wall graph by tracing faces of
 * the planar embedding: at each node, leave by the next edge clockwise from
 * the one you arrived on. Dangling walls are walked out and back, so they add
 * nothing. Walls that cross without sharing a node are not split, so loops
 * formed only by such crossings are not detected.
 */
export function findClosedLoops(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  minArea = 1e-6,
): ClosedLoop[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const neighbours = new Map<string, string[]>()
  const link = (from: string, to: string) => {
    const list = neighbours.get(from)
    if (!list) neighbours.set(from, [to])
    else if (!list.includes(to)) list.push(to)
  }
  for (const edge of edges) {
    const a = byId.get(edge.a)
    const b = byId.get(edge.b)
    if (!a || !b || edge.a === edge.b) continue
    if (a.x === b.x && a.y === b.y) continue
    link(edge.a, edge.b)
    link(edge.b, edge.a)
  }

  for (const [id, list] of neighbours) {
    const origin = byId.get(id)
    if (!origin) continue
    list.sort((p, q) => {
      const pn = byId.get(p)
      const qn = byId.get(q)
      if (!pn || !qn) return 0
      return (
        Math.atan2(pn.y - origin.y, pn.x - origin.x) -
        Math.atan2(qn.y - origin.y, qn.x - origin.x)
      )
    })
  }

  const visited = new Set<string>()
  const loops: ClosedLoop[] = []
  const key = (from: string, to: string) => `${from}\u0000${to}`

  for (const [start, list] of neighbours) {
    for (const first of list) {
      if (visited.has(key(start, first))) continue
      const ids: string[] = []
      let from = start
      let to = first
      // Each directed edge belongs to exactly one face, so this terminates.
      while (!visited.has(key(from, to))) {
        visited.add(key(from, to))
        ids.push(from)
        const around = neighbours.get(to)
        if (!around) break
        const index = around.indexOf(from)
        const next = around[(index - 1 + around.length) % around.length]
        from = to
        to = next
      }
      const points = ids
        .map((id) => byId.get(id))
        .filter((n): n is GraphNode => n !== undefined)
        .map((n) => ({ x: n.x, y: n.y }))
      const signed = signedPolygonArea(points)
      // Bounded faces come out with positive orientation; the single outer
      // face of each connected component is negative and is skipped.
      if (signed > minArea) {
        loops.push({
          nodeIds: ids,
          points,
          area: signed,
          centroid: polygonCentroid(points),
        })
      }
    }
  }
  return loops
}

/** Total area enclosed by closed loops of walls. */
export function enclosedArea(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): number {
  return findClosedLoops(nodes, edges).reduce((sum, loop) => sum + loop.area, 0)
}

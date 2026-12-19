import {
  angleDeviationDeg,
  constrainToAngle,
  distance,
  projectPointOnSegment,
} from './geometry'
import type { PlanNode, Point } from './types'

export interface SnapSegment {
  id: string
  a: Point
  b: Point
}

/**
 * - `off`: never constrain the angle.
 * - `soft`: constrain when the segment is already within `softAngleDeg` of
 *   horizontal, vertical or 45°.
 * - `hard`: always constrain (Shift held).
 */
export type AngleSnapMode = 'off' | 'soft' | 'hard'

export interface SnapInput {
  raw: Point
  /** Start of the segment being drawn, if any. Needed for angle snapping. */
  anchor: Point | null
  nodes: readonly PlanNode[]
  segments: readonly SnapSegment[]
  /** Snap radius in plan pixels (screen tolerance divided by zoom). */
  tolerance: number
  angleMode: AngleSnapMode
  softAngleDeg?: number
  excludeNodeIds?: ReadonlySet<string>
  excludeSegmentIds?: ReadonlySet<string>
}

export type SnapKind = 'node' | 'angle' | 'wall' | 'free'

export interface SnapResult {
  point: Point
  kind: SnapKind
  nodeId?: string
  wallId?: string
}

export function nearestNode(
  p: Point,
  nodes: readonly PlanNode[],
  tolerance: number,
  exclude?: ReadonlySet<string>,
): PlanNode | null {
  let best: PlanNode | null = null
  let bestDistance = tolerance
  for (const node of nodes) {
    if (exclude?.has(node.id)) continue
    const d = distance(p, node)
    if (d <= bestDistance) {
      best = node
      bestDistance = d
    }
  }
  return best
}

export interface SegmentHit {
  segment: SnapSegment
  point: Point
  t: number
  distance: number
}

export function nearestSegment(
  p: Point,
  segments: readonly SnapSegment[],
  tolerance: number,
  exclude?: ReadonlySet<string>,
): SegmentHit | null {
  let best: SegmentHit | null = null
  let bestDistance = tolerance
  for (const segment of segments) {
    if (exclude?.has(segment.id)) continue
    const projection = projectPointOnSegment(p, segment.a, segment.b)
    if (projection.distance <= bestDistance) {
      best = { segment, ...projection }
      bestDistance = projection.distance
    }
  }
  return best
}

/**
 * Where the line through `from`→`through` crosses the segment a→b, or null
 * when they are parallel or the crossing is outside the segment.
 */
export function rayThroughSegment(
  from: Point,
  through: Point,
  a: Point,
  b: Point,
): Point | null {
  const rx = through.x - from.x
  const ry = through.y - from.y
  const sx = b.x - a.x
  const sy = b.y - a.y
  const denominator = rx * sy - ry * sx
  if (Math.abs(denominator) < 1e-9) return null
  const u = ((a.x - from.x) * ry - (a.y - from.y) * rx) / denominator
  if (u < 0 || u > 1) return null
  return { x: a.x + sx * u, y: a.y + sy * u }
}

/**
 * Resolves where a click or drag should land. Priority: an existing endpoint
 * (which is also how a loop is closed), then the angle constraint, then the
 * face of an existing wall, otherwise the raw point.
 */
export function snapPoint(input: SnapInput): SnapResult {
  const {
    raw,
    anchor,
    nodes,
    segments,
    tolerance,
    angleMode,
    softAngleDeg = 3,
    excludeNodeIds,
    excludeSegmentIds,
  } = input

  const node = nearestNode(raw, nodes, tolerance, excludeNodeIds)
  if (node) {
    return { point: { x: node.x, y: node.y }, kind: 'node', nodeId: node.id }
  }

  if (anchor && angleMode !== 'off' && distance(anchor, raw) > tolerance) {
    const constrain =
      angleMode === 'hard' || angleDeviationDeg(anchor, raw) <= softAngleDeg
    if (constrain) {
      const point = constrainToAngle(anchor, raw)
      // A constrained point may itself land on an endpoint.
      const onNode = nearestNode(point, nodes, tolerance / 2, excludeNodeIds)
      if (onNode) {
        return {
          point: { x: onNode.x, y: onNode.y },
          kind: 'node',
          nodeId: onNode.id,
        }
      }
      // A constrained line that reaches an existing wall stops on it, so an
      // interior wall drawn square to an outside wall makes a true junction.
      const onWall = nearestSegment(point, segments, tolerance, excludeSegmentIds)
      if (onWall) {
        const crossing = rayThroughSegment(anchor, point, onWall.segment.a, onWall.segment.b)
        if (crossing && distance(crossing, point) <= tolerance * 2) {
          return { point: crossing, kind: 'wall', wallId: onWall.segment.id }
        }
      }
      return { point, kind: 'angle' }
    }
  }

  const hit = nearestSegment(raw, segments, tolerance, excludeSegmentIds)
  if (hit) {
    return { point: hit.point, kind: 'wall', wallId: hit.segment.id }
  }

  return { point: { x: raw.x, y: raw.y }, kind: 'free' }
}

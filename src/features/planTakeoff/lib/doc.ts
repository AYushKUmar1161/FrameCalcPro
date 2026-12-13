import { MM_PER_INCH } from '../../../data/constants'
import { distance, lerpPoint } from './geometry'
import { pixelsToInches } from './scale'
import type {
  NodeRef,
  PlanNode,
  PlanScale,
  Point,
  TakeoffDoc,
  TakeoffOpening,
  TakeoffWall,
} from './types'

export const DEFAULT_WALL_HEIGHT_IN_IMPERIAL = 96
/** 2.44 m. */
export const DEFAULT_WALL_HEIGHT_IN_METRIC = 2440 / MM_PER_INCH

export function createEmptyDoc(defaultWallHeightIn: number): TakeoffDoc {
  return {
    scale: null,
    nodes: [],
    walls: [],
    openings: [],
    defaultWallHeightIn,
    nextWallNumber: 1,
  }
}

export function buildNodeMap(doc: TakeoffDoc): Map<string, PlanNode> {
  return new Map(doc.nodes.map((n) => [n.id, n]))
}

export function wallEndpoints(
  nodes: ReadonlyMap<string, PlanNode>,
  wall: TakeoffWall,
): [PlanNode, PlanNode] | null {
  const a = nodes.get(wall.a)
  const b = nodes.get(wall.b)
  return a && b ? [a, b] : null
}

export function wallLengthPx(
  nodes: ReadonlyMap<string, PlanNode>,
  wall: TakeoffWall,
): number {
  const ends = wallEndpoints(nodes, wall)
  return ends ? distance(ends[0], ends[1]) : 0
}

export function wallLengthIn(
  nodes: ReadonlyMap<string, PlanNode>,
  wall: TakeoffWall,
  scale: PlanScale,
): number {
  return pixelsToInches(wallLengthPx(nodes, wall), scale)
}

/** Centre point of an opening in plan pixels. */
export function openingCenterPoint(
  nodes: ReadonlyMap<string, PlanNode>,
  wall: TakeoffWall,
  opening: TakeoffOpening,
): Point | null {
  const ends = wallEndpoints(nodes, wall)
  return ends ? lerpPoint(ends[0], ends[1], opening.t) : null
}

function wallBetween(doc: TakeoffDoc, a: string, b: string): TakeoffWall | undefined {
  return doc.walls.find(
    (w) => (w.a === a && w.b === b) || (w.a === b && w.b === a),
  )
}

export interface AddSegmentResult {
  doc: TakeoffDoc
  fromNodeId: string
  toNodeId: string
  wallId: string
}

/**
 * Adds one wall between two references, creating nodes for free points.
 * Returns null when the segment is degenerate (shorter than `minLengthPx`) or
 * duplicates an existing wall, leaving the document untouched.
 */
export function addSegment(
  doc: TakeoffDoc,
  from: NodeRef,
  to: NodeRef,
  generateId: () => string,
  minLengthPx = 0.5,
): AddSegmentResult | null {
  const byId = buildNodeMap(doc)
  const resolve = (ref: NodeRef): Point | null =>
    'nodeId' in ref ? (byId.get(ref.nodeId) ?? null) : ref.point
  const fromPoint = resolve(from)
  const toPoint = resolve(to)
  if (!fromPoint || !toPoint) return null
  if ('nodeId' in from && 'nodeId' in to && from.nodeId === to.nodeId) return null
  if (distance(fromPoint, toPoint) < minLengthPx) return null
  if ('nodeId' in from && 'nodeId' in to && wallBetween(doc, from.nodeId, to.nodeId)) {
    return null
  }

  const nodes = [...doc.nodes]
  const materialize = (ref: NodeRef): string => {
    if ('nodeId' in ref) return ref.nodeId
    const id = generateId()
    nodes.push({ id, x: ref.point.x, y: ref.point.y })
    return id
  }
  const fromNodeId = materialize(from)
  const toNodeId = materialize(to)
  const wall: TakeoffWall = {
    id: generateId(),
    name: `Wall ${doc.nextWallNumber}`,
    a: fromNodeId,
    b: toNodeId,
    heightIn: doc.defaultWallHeightIn,
  }
  return {
    doc: {
      ...doc,
      nodes,
      walls: [...doc.walls, wall],
      nextWallNumber: doc.nextWallNumber + 1,
    },
    fromNodeId,
    toNodeId,
    wallId: wall.id,
  }
}

export function moveNode(doc: TakeoffDoc, nodeId: string, point: Point): TakeoffDoc {
  return {
    ...doc,
    nodes: doc.nodes.map((n) =>
      n.id === nodeId ? { ...n, x: point.x, y: point.y } : n,
    ),
  }
}

export function pruneOrphanNodes(doc: TakeoffDoc): TakeoffDoc {
  const used = new Set<string>()
  for (const wall of doc.walls) {
    used.add(wall.a)
    used.add(wall.b)
  }
  if (doc.nodes.every((n) => used.has(n.id))) return doc
  return { ...doc, nodes: doc.nodes.filter((n) => used.has(n.id)) }
}

/**
 * Welds `sourceId` onto `targetId` (an endpoint dropped on another endpoint).
 * Walls that collapse to zero length, or that would duplicate an existing
 * wall, are removed together with their openings.
 */
export function mergeNodes(
  doc: TakeoffDoc,
  sourceId: string,
  targetId: string,
): TakeoffDoc {
  if (sourceId === targetId) return doc
  const seen = new Set<string>()
  const walls: TakeoffWall[] = []
  for (const wall of doc.walls) {
    const a = wall.a === sourceId ? targetId : wall.a
    const b = wall.b === sourceId ? targetId : wall.b
    if (a === b) continue
    const key = a < b ? `${a}|${b}` : `${b}|${a}`
    if (seen.has(key)) continue
    seen.add(key)
    walls.push(a === wall.a && b === wall.b ? wall : { ...wall, a, b })
  }
  const kept = new Set(walls.map((w) => w.id))
  return pruneOrphanNodes({
    ...doc,
    nodes: doc.nodes.filter((n) => n.id !== sourceId),
    walls,
    openings: doc.openings.filter((o) => kept.has(o.wallId)),
  })
}

export function deleteWall(doc: TakeoffDoc, wallId: string): TakeoffDoc {
  if (!doc.walls.some((w) => w.id === wallId)) return doc
  return pruneOrphanNodes({
    ...doc,
    walls: doc.walls.filter((w) => w.id !== wallId),
    openings: doc.openings.filter((o) => o.wallId !== wallId),
  })
}

export function updateWall(
  doc: TakeoffDoc,
  wallId: string,
  patch: Partial<Pick<TakeoffWall, 'name' | 'heightIn'>>,
): TakeoffDoc {
  return {
    ...doc,
    walls: doc.walls.map((w) => (w.id === wallId ? { ...w, ...patch } : w)),
  }
}

export function addOpening(doc: TakeoffDoc, opening: TakeoffOpening): TakeoffDoc {
  return { ...doc, openings: [...doc.openings, opening] }
}

export function updateOpening(
  doc: TakeoffDoc,
  openingId: string,
  patch: Partial<Omit<TakeoffOpening, 'id' | 'kind' | 'wallId'>>,
): TakeoffDoc {
  return {
    ...doc,
    openings: doc.openings.map((o) =>
      o.id === openingId ? { ...o, ...patch } : o,
    ),
  }
}

export function deleteOpening(doc: TakeoffDoc, openingId: string): TakeoffDoc {
  if (!doc.openings.some((o) => o.id === openingId)) return doc
  return { ...doc, openings: doc.openings.filter((o) => o.id !== openingId) }
}

export function setScale(doc: TakeoffDoc, scale: PlanScale | null): TakeoffDoc {
  return { ...doc, scale }
}

/** Removes every wall and opening but keeps the scale and default height. */
export function clearTracing(doc: TakeoffDoc): TakeoffDoc {
  return { ...doc, nodes: [], walls: [], openings: [], nextWallNumber: 1 }
}

/**
 * Rescales the tracing to a raster that is `factor` times the size of the one
 * it was drawn on (for example when a plan is re-opened at another
 * resolution). Real-world lengths are unchanged.
 */
export function rescaleDoc(doc: TakeoffDoc, factor: number): TakeoffDoc {
  if (!(factor > 0) || factor === 1) return doc
  return {
    ...doc,
    nodes: doc.nodes.map((n) => ({ ...n, x: n.x * factor, y: n.y * factor })),
    scale: doc.scale
      ? { ...doc.scale, pixelsPerInch: doc.scale.pixelsPerInch * factor }
      : null,
  }
}

/** Next free default name such as `Door 2`. */
export function nextOpeningName(doc: TakeoffDoc, kind: TakeoffOpening['kind']): string {
  const base = kind === 'door' ? 'Door' : 'Window'
  const names = new Set(doc.openings.map((o) => o.name))
  let n = doc.openings.filter((o) => o.kind === kind).length + 1
  while (names.has(`${base} ${n}`)) n++
  return `${base} ${n}`
}

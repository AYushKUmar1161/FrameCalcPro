import { MM_PER_INCH } from '../../../data/constants'
import { distance, lerpPoint, projectPointOnSegment } from './geometry'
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

/** Length measured from the tracing, ignoring any typed override. */
export function tracedWallLengthIn(
  nodes: ReadonlyMap<string, PlanNode>,
  wall: TakeoffWall,
  scale: PlanScale,
): number {
  return pixelsToInches(wallLengthPx(nodes, wall), scale)
}

/** The wall's length: the typed override when there is one, else the traced length. */
export function wallLengthIn(
  nodes: ReadonlyMap<string, PlanNode>,
  wall: TakeoffWall,
  scale: PlanScale,
): number {
  if (wall.lengthOverrideIn !== undefined && wall.lengthOverrideIn > 0) {
    return wall.lengthOverrideIn
  }
  return tracedWallLengthIn(nodes, wall, scale)
}

/** Sets or clears (null) the exact length typed for a wall. */
export function setWallLengthOverride(
  doc: TakeoffDoc,
  wallId: string,
  lengthIn: number | null,
): TakeoffDoc {
  return {
    ...doc,
    walls: doc.walls.map((w) => {
      if (w.id !== wallId) return w
      const { lengthOverrideIn: _dropped, ...rest } = w
      return lengthIn !== null && lengthIn > 0 ? { ...rest, lengthOverrideIn: lengthIn } : rest
    }),
  }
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

  // Free points become nodes. A point on the body of an existing wall splits
  // that wall, so the junction is a real shared node (a T-junction).
  let working = doc
  const materialize = (ref: NodeRef): string => {
    if ('nodeId' in ref) return ref.nodeId
    if (ref.splitWallId) {
      const split = splitWallAt(working, ref.splitWallId, ref.point, generateId, minLengthPx)
      if (split) {
        working = split.doc
        return split.nodeId
      }
    }
    const id = generateId()
    working = { ...working, nodes: [...working.nodes, { id, x: ref.point.x, y: ref.point.y }] }
    return id
  }
  const fromNodeId = materialize(from)
  const toNodeId = materialize(to)
  // Splitting can resolve both ends onto one node, or onto an existing wall.
  if (fromNodeId === toNodeId || wallBetween(working, fromNodeId, toNodeId)) return null
  const wall: TakeoffWall = {
    id: generateId(),
    name: `Wall ${working.nextWallNumber}`,
    a: fromNodeId,
    b: toNodeId,
    heightIn: doc.defaultWallHeightIn,
  }
  return {
    doc: {
      ...working,
      walls: [...working.walls, wall],
      nextWallNumber: working.nextWallNumber + 1,
    },
    fromNodeId,
    toNodeId,
    wallId: wall.id,
  }
}

export interface SplitWallResult {
  doc: TakeoffDoc
  /** The node now sitting at the junction. */
  nodeId: string
  /** Id of the new wall covering junction → old end; null when nothing was split. */
  newWallId: string | null
}

/**
 * Splits `wallId` at an existing node that lies on its body, so the wall
 * becomes two walls that share that node. The first half keeps the wall's id
 * and name (and any link to a project wall); the second half is a new wall.
 * Openings stay on the half their centre falls in, at the same real position;
 * a typed length is shared between the halves in proportion.
 *
 * Returns the document unchanged when the node is one of the wall's own ends.
 */
export function splitWallAtNode(
  doc: TakeoffDoc,
  wallId: string,
  nodeId: string,
  generateId: () => string,
): SplitWallResult {
  const wall = doc.walls.find((w) => w.id === wallId)
  const nodes = buildNodeMap(doc)
  const node = nodes.get(nodeId)
  const ends = wall ? wallEndpoints(nodes, wall) : null
  if (!wall || !node || !ends || wall.a === nodeId || wall.b === nodeId) {
    return { doc, nodeId, newWallId: null }
  }
  const total = distance(ends[0], ends[1])
  const splitT = total > 0 ? Math.min(1, Math.max(0, distance(ends[0], node) / total)) : 0.5

  // A half that would duplicate an existing wall is dropped instead of added.
  const firstExists = wallBetween(doc, wall.a, nodeId) !== undefined
  const secondExists = wallBetween(doc, nodeId, wall.b) !== undefined
  const first: TakeoffWall = { ...wall, b: nodeId }
  const second: TakeoffWall = {
    ...wall,
    id: generateId(),
    name: `Wall ${doc.nextWallNumber}`,
    a: nodeId,
  }
  if (wall.lengthOverrideIn !== undefined) {
    first.lengthOverrideIn = wall.lengthOverrideIn * splitT
    second.lengthOverrideIn = wall.lengthOverrideIn * (1 - splitT)
  }

  const walls: TakeoffWall[] = []
  for (const w of doc.walls) {
    if (w.id !== wallId) {
      walls.push(w)
      continue
    }
    if (!firstExists) walls.push(first)
    if (!secondExists) walls.push(second)
  }
  const openings: TakeoffOpening[] = []
  for (const opening of doc.openings) {
    if (opening.wallId !== wallId) {
      openings.push(opening)
      continue
    }
    const onFirst = opening.t <= splitT
    if (onFirst && !firstExists && splitT > 0) {
      openings.push({ ...opening, t: Math.min(1, opening.t / splitT) })
    } else if (!onFirst && !secondExists && splitT < 1) {
      openings.push({
        ...opening,
        wallId: second.id,
        t: Math.min(1, Math.max(0, (opening.t - splitT) / (1 - splitT))),
      })
    }
  }
  return {
    doc: {
      ...doc,
      walls,
      openings,
      nextWallNumber: secondExists ? doc.nextWallNumber : doc.nextWallNumber + 1,
    },
    nodeId,
    newWallId: secondExists ? null : second.id,
  }
}

/**
 * Splits `wallId` at `point` (projected onto the wall), creating the junction
 * node. A point within `minLengthPx` of an end reuses that end's node and
 * leaves the wall whole. Returns null when the wall does not exist.
 */
export function splitWallAt(
  doc: TakeoffDoc,
  wallId: string,
  point: Point,
  generateId: () => string,
  minLengthPx = 0.5,
): SplitWallResult | null {
  const wall = doc.walls.find((w) => w.id === wallId)
  const ends = wall ? wallEndpoints(buildNodeMap(doc), wall) : null
  if (!wall || !ends) return null
  const projection = projectPointOnSegment(point, ends[0], ends[1])
  if (distance(projection.point, ends[0]) < minLengthPx) {
    return { doc, nodeId: wall.a, newWallId: null }
  }
  if (distance(projection.point, ends[1]) < minLengthPx) {
    return { doc, nodeId: wall.b, newWallId: null }
  }
  const nodeId = generateId()
  const withNode: TakeoffDoc = {
    ...doc,
    nodes: [...doc.nodes, { id: nodeId, x: projection.point.x, y: projection.point.y }],
  }
  return splitWallAtNode(withNode, wallId, nodeId, generateId)
}

/**
 * Finds every wall end that rests on the body of another wall without sharing
 * a node with it, and splits that wall there. Used to repair tracings made
 * before junctions were split, so enclosed areas are detected.
 */
export function splitWallsAtJunctions(
  doc: TakeoffDoc,
  generateId: () => string,
  tolerancePx = 0.75,
): TakeoffDoc {
  let working = doc
  for (const node of doc.nodes) {
    // Re-read the walls each time: earlier splits replace them.
    for (let guard = 0; guard < 64; guard++) {
      const nodes = buildNodeMap(working)
      const current = nodes.get(node.id)
      if (!current) break
      const target = working.walls.find((wall) => {
        if (wall.a === node.id || wall.b === node.id) return false
        const ends = wallEndpoints(nodes, wall)
        if (!ends) return false
        const projection = projectPointOnSegment(current, ends[0], ends[1])
        return (
          projection.distance <= tolerancePx &&
          distance(projection.point, ends[0]) > tolerancePx &&
          distance(projection.point, ends[1]) > tolerancePx
        )
      })
      if (!target) break
      working = splitWallAtNode(working, target.id, node.id, generateId).doc
    }
  }
  return working
}

/**
 * Moves an endpoint. Walls attached to it lose any typed length: the user is
 * re-tracing them, so the traced length is the one that should show again.
 */
export function moveNode(doc: TakeoffDoc, nodeId: string, point: Point): TakeoffDoc {
  const touched = doc.walls.some(
    (w) => (w.a === nodeId || w.b === nodeId) && w.lengthOverrideIn !== undefined,
  )
  return {
    ...doc,
    nodes: doc.nodes.map((n) =>
      n.id === nodeId ? { ...n, x: point.x, y: point.y } : n,
    ),
    walls: touched
      ? doc.walls.map((w) => {
          if ((w.a !== nodeId && w.b !== nodeId) || w.lengthOverrideIn === undefined) return w
          const { lengthOverrideIn: _dropped, ...rest } = w
          return rest
        })
      : doc.walls,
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

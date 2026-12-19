import type { HeaderSize } from '../../../types/project'
import { HEADER_SIZE_OPTIONS } from '../../../data/constants'
import type {
  AppliedLinks,
  PlanMeta,
  PlanNode,
  PlanScale,
  StoredSession,
  TakeoffDoc,
  TakeoffOpening,
  TakeoffWall,
} from './types'

type Json = Record<string, unknown>

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function positive(value: unknown): value is number {
  return finite(value) && value > 0
}

function isHeaderSize(value: unknown): value is HeaderSize {
  return HEADER_SIZE_OPTIONS.some((option) => option.value === value)
}

function parseScale(value: unknown): PlanScale | null {
  if (!isObject(value) || !positive(value.pixelsPerInch)) return null
  const scale: PlanScale = {
    pixelsPerInch: value.pixelsPerInch,
    source: value.source === 'preset' ? 'preset' : 'calibration',
    label: typeof value.label === 'string' ? value.label : '',
  }
  if (positive(value.referencePixels)) scale.referencePixels = value.referencePixels
  const check = value.check
  if (isObject(check) && positive(check.expectedIn) && positive(check.measuredIn)) {
    scale.check = { expectedIn: check.expectedIn, measuredIn: check.measuredIn }
  }
  return scale
}

function parseDoc(value: unknown): TakeoffDoc | null {
  if (!isObject(value)) return null
  if (!positive(value.defaultWallHeightIn)) return null
  if (!Array.isArray(value.nodes) || !Array.isArray(value.walls)) return null

  const nodes: PlanNode[] = []
  for (const raw of value.nodes) {
    if (isObject(raw) && typeof raw.id === 'string' && finite(raw.x) && finite(raw.y)) {
      nodes.push({ id: raw.id, x: raw.x, y: raw.y })
    }
  }
  const nodeIds = new Set(nodes.map((n) => n.id))

  const walls: TakeoffWall[] = []
  for (const raw of value.walls) {
    if (
      isObject(raw) &&
      typeof raw.id === 'string' &&
      typeof raw.name === 'string' &&
      typeof raw.a === 'string' &&
      typeof raw.b === 'string' &&
      raw.a !== raw.b &&
      nodeIds.has(raw.a) &&
      nodeIds.has(raw.b) &&
      positive(raw.heightIn)
    ) {
      const wall: TakeoffWall = {
        id: raw.id,
        name: raw.name,
        a: raw.a,
        b: raw.b,
        heightIn: raw.heightIn,
      }
      if (positive(raw.lengthOverrideIn)) wall.lengthOverrideIn = raw.lengthOverrideIn
      walls.push(wall)
    }
  }
  const wallIds = new Set(walls.map((w) => w.id))
  const usedNodes = new Set(walls.flatMap((w) => [w.a, w.b]))

  const openings: TakeoffOpening[] = []
  for (const raw of Array.isArray(value.openings) ? value.openings : []) {
    if (
      isObject(raw) &&
      typeof raw.id === 'string' &&
      typeof raw.name === 'string' &&
      typeof raw.wallId === 'string' &&
      wallIds.has(raw.wallId) &&
      (raw.kind === 'door' || raw.kind === 'window') &&
      finite(raw.t) &&
      positive(raw.widthIn) &&
      positive(raw.heightIn) &&
      isHeaderSize(raw.headerSize)
    ) {
      openings.push({
        id: raw.id,
        kind: raw.kind,
        name: raw.name,
        wallId: raw.wallId,
        t: Math.min(1, Math.max(0, raw.t)),
        widthIn: raw.widthIn,
        heightIn: raw.heightIn,
        headerSize: raw.headerSize,
      })
    }
  }

  return {
    scale: parseScale(value.scale),
    nodes: nodes.filter((n) => usedNodes.has(n.id)),
    walls,
    openings,
    defaultWallHeightIn: value.defaultWallHeightIn,
    nextWallNumber:
      finite(value.nextWallNumber) && value.nextWallNumber >= 1
        ? Math.floor(value.nextWallNumber)
        : walls.length + 1,
  }
}

function parsePlan(value: unknown): PlanMeta | null {
  if (!isObject(value)) return null
  const { kind } = value
  if (kind !== 'image' && kind !== 'pdf' && kind !== 'sample') return null
  if (!positive(value.width) || !positive(value.height)) return null
  const plan: PlanMeta = {
    kind,
    fileName: typeof value.fileName === 'string' ? value.fileName : 'Plan',
    width: value.width,
    height: value.height,
  }
  if (positive(value.pageNumber)) plan.pageNumber = Math.floor(value.pageNumber)
  if (positive(value.pageCount)) plan.pageCount = Math.floor(value.pageCount)
  if (positive(value.pixelsPerPaperInch)) {
    plan.pixelsPerPaperInch = value.pixelsPerPaperInch
  }
  return plan
}

function parseStringMap(value: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!isObject(value)) return out
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') out[key] = entry
  }
  return out
}

function parseLinks(value: unknown): AppliedLinks {
  if (!isObject(value)) return { walls: {}, openings: {} }
  return {
    walls: parseStringMap(value.walls),
    openings: parseStringMap(value.openings),
  }
}

export function serializeSession(session: StoredSession): string {
  return JSON.stringify(session)
}

/**
 * Parses a stored session defensively. Anything malformed is dropped (a wall
 * pointing at a missing node, an opening on a missing wall, non-finite
 * numbers); returns null when the payload is not a usable session at all.
 */
export function parseSession(text: string | null | undefined): StoredSession | null {
  if (!text) return null
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObject(raw) || raw.version !== 1) return null
  const doc = parseDoc(raw.doc)
  if (!doc) return null
  return {
    version: 1,
    doc,
    plan: parsePlan(raw.plan),
    links: parseLinks(raw.links),
    angleSnap: raw.angleSnap !== false,
    planOpacity:
      finite(raw.planOpacity) && raw.planOpacity >= 0 && raw.planOpacity <= 1
        ? raw.planOpacity
        : 1,
  }
}

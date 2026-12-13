import type {
  MeasurementSystem,
  Opening,
  Project,
  Wall,
} from '../../../types/project'
import {
  INCHES_PER_FOOT,
  MAX_WALL_HEIGHT_FT,
  MAX_WALL_HEIGHT_M,
  MAX_WALL_LENGTH_FT,
  MAX_WALL_LENGTH_M,
  MM_PER_INCH,
} from '../../../data/constants'
import { buildNodeMap, wallLengthIn } from './doc'
import { findOpeningIssues, type OpeningIssue } from './openings'
import type { AppliedLinks, TakeoffDoc } from './types'

/** Traced wall lengths are rounded to the nearest half inch / centimetre. */
export const WALL_STEP_IN = 0.5
export const WALL_STEP_M = 0.01
/** Opening sizes are rounded to the nearest 1/8 inch / millimetre. */
export const OPENING_STEP_IN = 0.125

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

/** Inches → the project's wall unit (feet or metres), rounded for takeoff. */
export function wallLengthToProjectUnits(
  lengthIn: number,
  system: MeasurementSystem,
): number {
  if (system === 'imperial') {
    const snapped = Math.round(lengthIn / WALL_STEP_IN) * WALL_STEP_IN
    return roundTo(snapped / INCHES_PER_FOOT, 4)
  }
  const meters = (lengthIn * MM_PER_INCH) / 1000
  return roundTo(Math.round(meters / WALL_STEP_M) * WALL_STEP_M, 2)
}

/** Inches → the project's opening unit (inches or millimetres). */
export function openingSizeToProjectUnits(
  sizeIn: number,
  system: MeasurementSystem,
): number {
  if (system === 'imperial') {
    return roundTo(Math.round(sizeIn / OPENING_STEP_IN) * OPENING_STEP_IN, 3)
  }
  return Math.round(sizeIn * MM_PER_INCH)
}

export type SkippedWallReason = 'too-short' | 'too-long' | 'invalid-height'

export interface SkippedWall {
  id: string
  name: string
  reason: SkippedWallReason
}

export interface SkippedOpening {
  id: string
  name: string
  reason: OpeningIssue | 'wall-skipped'
}

export interface ConvertOptions {
  system: MeasurementSystem
  generateId: () => string
  /** Reuse these project ids for traced items that were applied before. */
  links?: AppliedLinks
  /** Project ids that still exist; a link to a missing id is ignored. */
  existingWallIds?: ReadonlySet<string>
  existingOpeningIds?: ReadonlySet<string>
  /** Names already taken by project walls that are not being updated. */
  reservedWallNames?: readonly string[]
}

export interface ConvertedTakeoff {
  walls: Wall[]
  openings: Opening[]
  links: AppliedLinks
  skippedWalls: SkippedWall[]
  skippedOpenings: SkippedOpening[]
}

function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name
  let candidate = `${name} (plan)`
  let n = 2
  while (taken.has(candidate)) {
    candidate = `${name} (plan ${n})`
    n++
  }
  return candidate
}

/**
 * Converts a tracing into project `Wall[]` / `Opening[]` in the project's
 * units. Walls with no usable length and openings that do not fit their wall
 * are reported in `skipped*` rather than written to the project.
 */
export function convertTakeoff(
  doc: TakeoffDoc,
  options: ConvertOptions,
): ConvertedTakeoff {
  const { system, generateId } = options
  const result: ConvertedTakeoff = {
    walls: [],
    openings: [],
    links: { walls: {}, openings: {} },
    skippedWalls: [],
    skippedOpenings: [],
  }
  const scale = doc.scale
  if (!scale) return result

  const nodes = buildNodeMap(doc)
  const maxLength = system === 'imperial' ? MAX_WALL_LENGTH_FT : MAX_WALL_LENGTH_M
  const maxHeight = system === 'imperial' ? MAX_WALL_HEIGHT_FT : MAX_WALL_HEIGHT_M
  const takenNames = new Set(options.reservedWallNames ?? [])
  const measured = doc.walls.map((wall) => ({
    id: wall.id,
    lengthIn: wallLengthIn(nodes, wall, scale),
    heightIn: wall.heightIn,
  }))
  const lengthById = new Map(measured.map((m) => [m.id, m.lengthIn]))

  for (const wall of doc.walls) {
    const length = wallLengthToProjectUnits(lengthById.get(wall.id) ?? 0, system)
    const height =
      system === 'imperial'
        ? roundTo(wall.heightIn / INCHES_PER_FOOT, 4)
        : roundTo((wall.heightIn * MM_PER_INCH) / 1000, 3)
    let reason: SkippedWallReason | null = null
    if (!(length > 0)) reason = 'too-short'
    else if (length > maxLength) reason = 'too-long'
    else if (!(height > 0) || height > maxHeight) reason = 'invalid-height'
    if (reason) {
      result.skippedWalls.push({ id: wall.id, name: wall.name, reason })
      continue
    }
    const linked = options.links?.walls[wall.id]
    const reuse =
      linked !== undefined &&
      (options.existingWallIds === undefined || options.existingWallIds.has(linked))
    const id = reuse ? linked : generateId()
    const name = reuse ? wall.name : uniqueName(wall.name, takenNames)
    takenNames.add(name)
    result.walls.push({ id, name, length, height })
    result.links.walls[wall.id] = id
  }

  const issues = findOpeningIssues(
    measured,
    doc.openings.map((o) => ({
      id: o.id,
      wallId: o.wallId,
      t: o.t,
      widthIn: o.widthIn,
      heightIn: o.heightIn,
    })),
  )

  for (const opening of doc.openings) {
    const issue = issues.get(opening.id)
    const wallId = result.links.walls[opening.wallId]
    if (issue || wallId === undefined) {
      result.skippedOpenings.push({
        id: opening.id,
        name: opening.name,
        reason: issue ?? 'wall-skipped',
      })
      continue
    }
    const linked = options.links?.openings[opening.id]
    const reuse =
      linked !== undefined &&
      (options.existingOpeningIds === undefined ||
        options.existingOpeningIds.has(linked))
    const id = reuse ? linked : generateId()
    result.openings.push({
      id,
      type: opening.kind,
      name: opening.name,
      wallId,
      width: openingSizeToProjectUnits(opening.widthIn, system),
      height: openingSizeToProjectUnits(opening.heightIn, system),
      quantity: 1,
      headerSize: opening.headerSize,
    })
    result.links.openings[opening.id] = id
  }

  return result
}

export type ApplyMode = 'append' | 'replace'

export interface ApplySummary {
  wallsAdded: number
  wallsUpdated: number
  openingsAdded: number
  openingsUpdated: number
  /** Existing project items that `replace` removes. */
  wallsRemoved: Wall[]
  openingsRemoved: Opening[]
  skippedWalls: SkippedWall[]
  skippedOpenings: SkippedOpening[]
}

export interface ApplyResult {
  project: Project
  links: AppliedLinks
  summary: ApplySummary
}

export interface ApplyOptions {
  mode: ApplyMode
  generateId: () => string
  /** Links recorded the last time this tracing was applied. */
  links?: AppliedLinks
}

/**
 * Produces the project that results from applying a tracing.
 *
 * - `append` keeps every existing wall and opening. Traced items that were
 *   applied before (and still exist in the project) are updated in place, so
 *   applying twice does not duplicate them.
 * - `replace` makes the tracing the project's only walls and openings.
 */
export function applyTakeoff(
  project: Project,
  doc: TakeoffDoc,
  options: ApplyOptions,
): ApplyResult {
  const existingWallIds = new Set(project.walls.map((w) => w.id))
  const existingOpeningIds = new Set(project.openings.map((o) => o.id))
  const linkedWallIds = new Set(
    Object.values(options.links?.walls ?? {}).filter((id) => existingWallIds.has(id)),
  )
  const reservedWallNames =
    options.mode === 'append'
      ? project.walls.filter((w) => !linkedWallIds.has(w.id)).map((w) => w.name)
      : []

  const converted = convertTakeoff(doc, {
    system: project.measurementSystem,
    generateId: options.generateId,
    links: options.links,
    existingWallIds,
    existingOpeningIds,
    reservedWallNames,
  })

  const wallById = new Map(converted.walls.map((w) => [w.id, w]))
  const openingById = new Map(converted.openings.map((o) => [o.id, o]))
  const wallsUpdated = converted.walls.filter((w) => existingWallIds.has(w.id)).length
  const openingsUpdated = converted.openings.filter((o) =>
    existingOpeningIds.has(o.id),
  ).length

  let walls: Wall[]
  let openings: Opening[]
  let wallsRemoved: Wall[] = []
  let openingsRemoved: Opening[] = []

  if (options.mode === 'replace') {
    walls = converted.walls
    openings = converted.openings
    wallsRemoved = project.walls.filter((w) => !wallById.has(w.id))
    openingsRemoved = project.openings.filter((o) => !openingById.has(o.id))
  } else {
    walls = [
      ...project.walls.map((w) => wallById.get(w.id) ?? w),
      ...converted.walls.filter((w) => !existingWallIds.has(w.id)),
    ]
    openings = [
      ...project.openings.map((o) => openingById.get(o.id) ?? o),
      ...converted.openings.filter((o) => !existingOpeningIds.has(o.id)),
    ]
  }

  return {
    project: { ...project, walls, openings },
    links: converted.links,
    summary: {
      wallsAdded: converted.walls.length - wallsUpdated,
      wallsUpdated,
      openingsAdded: converted.openings.length - openingsUpdated,
      openingsUpdated,
      wallsRemoved,
      openingsRemoved,
      skippedWalls: converted.skippedWalls,
      skippedOpenings: converted.skippedOpenings,
    },
  }
}

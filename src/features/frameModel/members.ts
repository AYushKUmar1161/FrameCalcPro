import type { Opening, Project, Wall } from '../../types/project'
import {
  HEADER_DEPTH_IN,
  PLATE_THICKNESS_IN,
  STUD_THICKNESS_IN,
  computeOpeningGeometry,
  getStudLengthIn,
  getTopPlateCourses,
  openingQuantity,
} from '../../services/openingFraming'
import { lengthToInches } from '../../utils/units'
import { getLumberSizeLabel, getStudSpacingIn, getWallLumberSize, type PieceRole } from '../cutlist/lib/pieces'

/** One piece of lumber, or a sheathing panel, as a box in its wall's own frame (inches). */
export interface Member {
  role: PieceRole | 'sheathing'
  sizeLabel: string
  wallId: string
  openingName?: string
  /** Centre: along the wall, up from the subfloor, and across its thickness. */
  along: number
  up: number
  across: number
  /** Extents in the same directions. */
  sizeAlong: number
  sizeUp: number
  sizeAcross: number
}

export interface FramedWall {
  members: Member[]
  /** Openings with no room on the wall; they are counted in the estimate but not drawn. */
  unplaced: string[]
}

interface PlacedOpening {
  opening: Opening
  centre: number
  /** Rough opening width between the jacks. */
  clear: number
}

/** Room an opening takes up: the rough opening plus a jack and a king on each side. */
const footprint = (clear: number): number => clear + 4 * STUD_THICKNESS_IN

/** Finds a centre for every opening: traced where known, otherwise spread evenly. */
function placeOpenings(
  openings: { opening: Opening; clear: number }[],
  lengthIn: number,
  tracedAt: Map<string, number>,
): { placed: PlacedOpening[]; unplaced: string[] } {
  const traced = openings.every(({ opening }) => tracedAt.has(opening.id))
  const placed: PlacedOpening[] = []
  const unplaced: string[] = []
  let used = 0
  const fitting = openings.filter(({ opening, clear }) => {
    if (used + footprint(clear) > lengthIn + 1e-6) {
      unplaced.push(opening.name)
      return false
    }
    used += footprint(clear)
    return true
  })
  const gap = (lengthIn - used) / (fitting.length + 1)
  let cursor = gap
  for (const item of fitting) {
    const half = footprint(item.clear) / 2
    const wanted = traced ? (tracedAt.get(item.opening.id) ?? 0.5) * lengthIn : cursor + half
    placed.push({ ...item, centre: Math.min(Math.max(wanted, half), lengthIn - half) })
    cursor += footprint(item.clear) + gap
  }
  return { placed, unplaced }
}

/** Builds every member of one wall with the rules the estimate and the cut list use. */
export function frameWall(wall: Wall, project: Project, tracedAt: Map<string, number>): FramedWall {
  const { settings, measurementSystem: system } = project
  const length = lengthToInches(wall.length, system)
  const height = lengthToInches(wall.height, system)
  const studLength = getStudLengthIn(height, settings)
  const spacing = getStudSpacingIn(settings)
  const wallSize = getWallLumberSize(settings)
  const wallLabel = getLumberSizeLabel(wallSize, settings)
  const depth = wallSize === '2x6' ? 5.5 : wallSize === 'custom' ? settings.customWallThickness : 3.5
  const members: Member[] = []
  if (length <= 0 || studLength <= 0) return { members, unplaced: [] }

  const T = STUD_THICKNESS_IN
  const studBase = PLATE_THICKNESS_IN
  const studTop = studBase + studLength

  const flat = (role: PieceRole, from: number, to: number, up: number, openingName?: string): void => {
    if (to - from <= 0) return
    members.push({
      role, sizeLabel: wallLabel, wallId: wall.id, openingName,
      along: (from + to) / 2, up, across: 0,
      sizeAlong: to - from, sizeUp: PLATE_THICKNESS_IN, sizeAcross: depth,
    })
  }
  const upright = (role: PieceRole, centre: number, from: number, to: number, openingName?: string): void => {
    if (to - from <= 0) return
    members.push({
      role, sizeLabel: wallLabel, wallId: wall.id, openingName,
      along: centre, up: (from + to) / 2, across: 0,
      sizeAlong: T, sizeUp: to - from, sizeAcross: depth,
    })
  }

  const units = project.openings
    .filter((o) => o.wallId === wall.id)
    .flatMap((opening) => {
      const g = computeOpeningGeometry(opening, wall, project, spacing)
      // the header bears on one jack at each end
      return Array.from({ length: openingQuantity(opening) }, () => ({ opening, clear: g.headerLengthIn - 2 * T }))
    })
  const { placed, unplaced } = placeOpenings(units, length, tracedAt)
  placed.sort((a, b) => a.centre - b.centre)

  // Plates. The bottom plate is drawn cut out at doors, as it ends up on site.
  let from = 0
  for (const { opening, centre, clear } of placed) {
    if (opening.type !== 'door') continue
    flat('bottom-plate', from, centre - clear / 2, PLATE_THICKNESS_IN / 2)
    from = centre + clear / 2
  }
  flat('bottom-plate', from, length, PLATE_THICKNESS_IN / 2)
  for (let course = 0; course < getTopPlateCourses(settings); course++) {
    flat('top-plate', 0, length, studTop + PLATE_THICKNESS_IN * (course + 0.5))
  }

  // Studs on the layout, except where an opening's own framing stands.
  const covered = (at: number): boolean =>
    placed.some(({ centre, clear }) => Math.abs(at - centre) < footprint(clear) / 2 + T / 2 - 1e-6)
  const studsAt: number[] = []
  const stud = (role: PieceRole, at: number): void => {
    if (covered(at) || studsAt.some((other) => Math.abs(other - at) < T - 1e-6)) return
    studsAt.push(at)
    upright(role, at, studBase, studTop)
  }
  stud('common-stud', T / 2)
  stud('common-stud', length - T / 2)
  stud('end-stud', T * 1.5)
  stud('end-stud', length - T * 1.5)
  for (let at = spacing; at < length - T; at += spacing) stud('common-stud', at)

  for (const { opening, centre, clear } of placed) {
    const g = computeOpeningGeometry(opening, wall, project, spacing)
    const name = opening.name
    const headerDepth = HEADER_DEPTH_IN[opening.headerSize]
    for (const side of [-1, 1]) {
      upright('jack-stud', centre + side * (clear / 2 + T / 2), studBase, g.headBottomIn, name)
      upright('king-stud', centre + side * (clear / 2 + T * 1.5), studBase, studTop, name)
      // two plies, one flush with each face of the wall
      members.push({
        role: 'header', sizeLabel: getLumberSizeLabel(opening.headerSize), wallId: wall.id, openingName: name,
        along: centre, up: g.headBottomIn + headerDepth / 2, across: side * Math.max(T / 2, depth / 2 - T / 2),
        sizeAlong: g.headerLengthIn, sizeUp: headerDepth, sizeAcross: T,
      })
    }
    const cripples = (role: PieceRole, count: number, bottom: number, top: number): void => {
      for (let i = 1; i <= count; i++) upright(role, centre - clear / 2 + (clear * i) / (count + 1), bottom, top, name)
    }
    cripples('cripple-above', g.cripplesAbove, g.headBottomIn + headerDepth, studTop)
    if (opening.type === 'window') {
      const sillTop = g.headBottomIn - g.roughHeightIn
      flat('sill', centre - clear / 2, centre + clear / 2, sillTop - PLATE_THICKNESS_IN / 2, name)
      cripples('cripple-below', g.cripplesBelow, studBase, sillTop - PLATE_THICKNESS_IN)
    }
  }

  if (settings.blockingType !== 'none') {
    const uprights = [
      ...studsAt,
      ...placed.flatMap(({ centre, clear }) => [centre - footprint(clear) / 2 + T / 2, centre + footprint(clear) / 2 - T / 2]),
    ].sort((a, b) => a - b)
    for (let i = 0; i < uprights.length - 1; i++) {
      const [a, b] = [uprights[i], uprights[i + 1]]
      const middle = (a + b) / 2
      if (b - a <= 2 * T || placed.some((p) => Math.abs(middle - p.centre) < p.clear / 2)) continue
      const stagger = settings.blockingType === 'staggered' ? (i % 2 === 0 ? -1 : 1) * T : 0
      flat('blocking', a + T / 2, b - T / 2, height / 2 + stagger)
    }
  }

  if (settings.includeSheathing) {
    const thickness = 0.5
    const panel = (a: number, b: number, bottom: number, top: number): void => {
      if (b - a <= 0 || top - bottom <= 0) return
      members.push({
        role: 'sheathing', sizeLabel: settings.sheathingType.toUpperCase(), wallId: wall.id,
        along: (a + b) / 2, up: (bottom + top) / 2, across: depth / 2 + thickness / 2,
        sizeAlong: b - a, sizeUp: top - bottom, sizeAcross: thickness,
      })
    }
    let edge = 0
    for (const { opening, centre, clear } of placed) {
      const g = computeOpeningGeometry(opening, wall, project, spacing)
      panel(edge, centre - clear / 2, 0, height)
      panel(centre - clear / 2, centre + clear / 2, g.headBottomIn, height)
      if (opening.type === 'window') panel(centre - clear / 2, centre + clear / 2, 0, g.headBottomIn - g.roughHeightIn)
      edge = centre + clear / 2
    }
    panel(edge, length, 0, height)
  }

  return { members, unplaced }
}

/**
 * Piece derivation for the Cut List Optimizer.
 *
 * Turns a `Project` into every individual piece of framing lumber with its
 * exact cut length, lumber size, role and wall. The counts deliberately follow
 * `calculateFramingEstimate` (src/services/framingCalculator.ts) so the cut list
 * reconciles with the estimate the rest of the app shows:
 *
 *   - common studs   ceil(wall length / spacing) + 1 per wall
 *   - end studs      END_STUDS_PER_WALL per wall
 *   - corner studs   1 / 2 / 3 per wall (2-stud / california / 3-stud) when the
 *                    project has two or more walls
 *   - king, jack     2 + 2 per opening (x quantity)
 *   - cripples       ceil(opening width / spacing) - 1 per WINDOW, only when the
 *                    wall is more than one stud spacing taller than the window
 *   - additional     settings.additionalStuds, project-wide
 *   - plates         wall length per course (1 bottom + 1 or 2 top)
 *   - headers        HEADER_LUMBER_PIECES pieces of (opening width + allowance)
 *
 * GEOMETRY ASSUMPTIONS (the estimator only counts pieces, it does not place
 * them, so the lengths below are this module's; they are surfaced in the UI via
 * `CUT_LIST_ASSUMPTIONS`):
 *
 *   1. Plates are 1.5 in thick. Stud length = wall height - 1.5 in bottom plate
 *      - 1.5 in per top plate course.
 *   2. Rough-opening height = opening height + HEADER_ROUGH_OPENING_ALLOWANCE_IN,
 *      measured from the subfloor (same number the estimator reports as
 *      `roughOpeningHeight`).
 *   3. Door headers sit directly on top of the rough opening. Window headers sit
 *      at the standard head height (STANDARD_HEAD_HEIGHT_IN = a 6'-8" door plus
 *      the allowance) so door and window heads line up; a taller window pushes
 *      its own header up. A header never rises above the underside of the top
 *      plates: if it would, it is lowered to fit tight under them.
 *   4. Header depth is the actual depth of the nominal size (2x8 = 7.25 in ...),
 *      LVL is assumed 11-7/8 in deep.
 *   5. Jack studs run from the bottom plate to the underside of the header.
 *   6. Header length = opening width + allowance, exactly what the estimator
 *      bills (the 3 in allowance is read as 1.5 in of bearing on each jack).
 *      The flat window sill fits between the jacks, so it is 3 in shorter.
 *   7. Blocking pieces are (stud spacing - 1.5 in), one per stud bay
 *      (ceil(wall length / spacing) bays). The estimator's 1.15 multiplier for
 *      staggered blocking is applied to the bay count.
 *
 * WHERE EXACT GEOMETRY AND THE ESTIMATOR DISAGREE, THE ESTIMATOR'S COUNTS WIN:
 *
 *   - The estimator treats every window as starting at the floor, so it counts
 *     one row of cripples per window and none for doors. Those counted cripples
 *     are emitted as the row ABOVE the header. A real wall also needs cripples
 *     under the sill, cripples over door headers, and the sill itself; none of
 *     those are in the estimate. They are emitted with `inEstimate: false`
 *     (and can be switched off with `includeUncounted: false`) so they never
 *     distort the reconciliation against `studBreakdown.totalRequired`.
 *   - The estimator bills blocking as wall length in linear feet; real blocks
 *     are 1.5 in shorter per bay, so cut-list blocking footage is slightly less.
 *   - A counted cripple whose geometric length is under MIN_CRIPPLE_LENGTH_IN
 *     (header tight to the plate) cannot be cut; it is skipped and reported in
 *     `notes`, which makes the reconciliation show the difference honestly.
 */
import {
  END_STUDS_PER_WALL,
  HEADER_LUMBER_PIECES,
  HEADER_ROUGH_OPENING_ALLOWANCE_IN,
} from '../../../data/constants'
import type { FramingEstimate } from '../../../types/estimate'
import type { FramingSettings, HeaderSize, Opening, Project, Wall } from '../../../types/project'
import { safeNumber } from '../../../utils/calculations'
import { inchesToDisplayLength, lengthToInches, smallLengthToInches } from '../../../utils/units'

export type LumberSize = '2x4' | '2x6' | '2x8' | '2x10' | '2x12' | 'lvl' | 'custom'

export type PieceRole =
  | 'common-stud'
  | 'end-stud'
  | 'corner-stud'
  | 'additional-stud'
  | 'king-stud'
  | 'jack-stud'
  | 'cripple-above'
  | 'cripple-below'
  | 'bottom-plate'
  | 'top-plate'
  | 'header'
  | 'sill'
  | 'blocking'

export interface CutPiece {
  /** Stable, unique within one derivation. */
  id: string
  size: LumberSize
  role: PieceRole
  /** Exact cut length in inches. */
  lengthIn: number
  /** null for project-wide pieces (additional studs, openings with no wall). */
  wallId: string | null
  wallName: string
  /** Opening this piece frames, when it frames one. */
  openingName?: string
  /** false for pieces the estimator does not count (sills, extra cripples). */
  inEstimate: boolean
}

export interface DerivePiecesOptions {
  /**
   * Longest plate that can be bought, in inches (longest enabled stock minus
   * end trim). Longer plate runs are split into spliceable segments.
   */
  maxPlateLengthIn?: number
  /** Include sills and the cripples the estimator does not count. Default true. */
  includeUncounted?: boolean
}

export interface DerivedPieces {
  pieces: CutPiece[]
  /** Things the derivation could not do exactly as the estimator counts them. */
  notes: string[]
}

export const PLATE_THICKNESS_IN = 1.5
export const STUD_THICKNESS_IN = 1.5
/** 6'-8" door + the estimator's rough-opening allowance, from the subfloor. */
export const STANDARD_HEAD_HEIGHT_IN = 80 + HEADER_ROUGH_OPENING_ALLOWANCE_IN
/** Cripples shorter than this are not worth cutting and are skipped. */
export const MIN_CRIPPLE_LENGTH_IN = 1
/** Shortest plate segment a split is allowed to leave (4 ft splice rule). */
export const MIN_PLATE_SEGMENT_IN = 48
export const DEFAULT_MAX_PLATE_LENGTH_IN = 192
export const PROJECT_WIDE_WALL_NAME = 'Project-wide'

export const HEADER_DEPTH_IN: Record<HeaderSize, number> = {
  '2x4': 3.5,
  '2x6': 5.5,
  '2x8': 7.25,
  '2x10': 9.25,
  '2x12': 11.25,
  lvl: 11.875,
}

export const LUMBER_SIZE_ORDER: LumberSize[] = ['2x4', '2x6', 'custom', '2x8', '2x10', '2x12', 'lvl']

export const ROLE_LABELS: Record<PieceRole, string> = {
  'common-stud': 'Common stud',
  'end-stud': 'End stud',
  'corner-stud': 'Corner stud',
  'additional-stud': 'Additional stud',
  'king-stud': 'King stud',
  'jack-stud': 'Jack stud',
  'cripple-above': 'Cripple (above header)',
  'cripple-below': 'Cripple (below sill)',
  'bottom-plate': 'Bottom plate',
  'top-plate': 'Top plate',
  header: 'Header',
  sill: 'Window sill',
  blocking: 'Blocking',
}

/** Short labels for diagram segments. */
export const ROLE_SHORT_LABELS: Record<PieceRole, string> = {
  'common-stud': 'Stud',
  'end-stud': 'End',
  'corner-stud': 'Corner',
  'additional-stud': 'Extra',
  'king-stud': 'King',
  'jack-stud': 'Jack',
  'cripple-above': 'Cripple',
  'cripple-below': 'Sill crip.',
  'bottom-plate': 'Btm plate',
  'top-plate': 'Top plate',
  header: 'Header',
  sill: 'Sill',
  blocking: 'Block',
}

const STUD_ROLES: ReadonlySet<PieceRole> = new Set<PieceRole>([
  'common-stud',
  'end-stud',
  'corner-stud',
  'additional-stud',
  'king-stud',
  'jack-stud',
  'cripple-above',
  'cripple-below',
])

const PLATE_ROLES: ReadonlySet<PieceRole> = new Set<PieceRole>(['bottom-plate', 'top-plate'])

export const CUT_LIST_ASSUMPTIONS: string[] = [
  'Plates are 1.5 in thick: stud length = wall height minus the bottom plate and each top plate course.',
  `Rough-opening height = opening height + ${HEADER_ROUGH_OPENING_ALLOWANCE_IN} in, measured from the subfloor (the estimator's allowance).`,
  `Door headers sit on the rough opening; window headers sit at the standard ${STANDARD_HEAD_HEIGHT_IN} in head height (6'-8" door + allowance), and never above the top plates.`,
  'Header depth is the actual depth of the nominal size (2x6 5.5 in, 2x8 7.25 in, 2x10 9.25 in, 2x12 11.25 in); LVL is assumed 11-7/8 in.',
  `Headers are ${HEADER_LUMBER_PIECES} pieces of opening width + ${HEADER_ROUGH_OPENING_ALLOWANCE_IN} in (1.5 in bearing on each jack); jacks run from the bottom plate to the header.`,
  'Stud, king, jack and cripple counts follow the estimator. It counts one cripple row per window; that row is cut as the cripples above the header.',
  'Window sills, cripples under sills and cripples over door headers are not in the estimate. They are listed as extra pieces and can be switched off.',
  'Blocking is one piece of (stud spacing - 1.5 in) per stud bay; staggered blocking adds the estimator\'s 15%.',
  `Plate runs longer than the longest stock are split into segments of at least ${MIN_PLATE_SEGMENT_IN} in, on the stud layout, for splicing.`,
]

export function getStudSpacingIn(settings: FramingSettings): number {
  // Mirrors getStudSpacingInches in the estimator.
  if (settings.studSpacing === 'custom') return safeNumber(settings.customStudSpacing, 16)
  return Number(settings.studSpacing)
}

/** Lumber size used for studs, plates, sills and blocking. */
export function getWallLumberSize(settings: FramingSettings): LumberSize {
  if (settings.wallThickness === '2x6') return '2x6'
  if (settings.wallThickness === 'custom') return 'custom'
  return '2x4'
}

export function getLumberSizeLabel(size: LumberSize, settings?: FramingSettings): string {
  if (size === 'lvl') return 'LVL'
  if (size === 'custom') {
    return settings ? `Custom (${settings.customWallThickness}")` : 'Custom'
  }
  return size
}

export function getTopPlateCourses(settings: FramingSettings): number {
  return settings.topPlate === 'double' ? 2 : 1
}

export function getStudLengthIn(wallHeightIn: number, settings: FramingSettings): number {
  return wallHeightIn - PLATE_THICKNESS_IN * (1 + getTopPlateCourses(settings))
}

/**
 * Splits one plate run into purchasable segments. Full-length segments first,
 * remainder last; a remainder shorter than MIN_PLATE_SEGMENT_IN borrows whole
 * stud spacings from the previous segment so no splice leaves a stub.
 * Both top-plate courses get the same segment lengths; on site the second
 * course is laid in the opposite direction so the joints stagger.
 */
export function splitPlateRun(lengthIn: number, maxLengthIn: number, spacingIn: number): number[] {
  if (lengthIn <= 0) return []
  if (maxLengthIn <= 0 || lengthIn <= maxLengthIn + 1e-9) return [lengthIn]
  const count = Math.ceil(lengthIn / maxLengthIn - 1e-9)
  const segments: number[] = new Array<number>(count - 1).fill(maxLengthIn)
  let remainder = lengthIn - maxLengthIn * (count - 1)
  if (remainder < MIN_PLATE_SEGMENT_IN && maxLengthIn >= MIN_PLATE_SEGMENT_IN * 2) {
    const step = spacingIn > 0 ? spacingIn : MIN_PLATE_SEGMENT_IN
    const shift = Math.min(
      Math.ceil((MIN_PLATE_SEGMENT_IN - remainder) / step - 1e-9) * step,
      maxLengthIn - MIN_PLATE_SEGMENT_IN,
    )
    segments[segments.length - 1] = maxLengthIn - shift
    remainder += shift
  }
  segments.push(remainder)
  return segments
}

interface OpeningGeometry {
  headerLengthIn: number
  jackLengthIn: number
  crippleAboveLengthIn: number
  /** 0 when there is no sill (doors) or no room under it. */
  crippleBelowLengthIn: number
  sillLengthIn: number
  /** Estimator's cripple count for one unit of this opening (windows only). */
  countedCripples: number
  /** Geometric cripple positions across the opening width. */
  crippleSlots: number
}

function computeOpeningGeometry(
  opening: Opening,
  wall: Wall,
  project: Project,
  spacingIn: number,
): OpeningGeometry {
  const system = project.measurementSystem
  const widthIn = smallLengthToInches(opening.width, system)
  const heightIn = smallLengthToInches(opening.height, system)
  const wallHeightIn = lengthToInches(wall.height, system)
  const plateUndersideIn = wallHeightIn - PLATE_THICKNESS_IN * getTopPlateCourses(project.settings)
  const headerDepthIn = HEADER_DEPTH_IN[opening.headerSize]
  const roughHeightIn = heightIn + HEADER_ROUGH_OPENING_ALLOWANCE_IN

  let headBottomIn =
    opening.type === 'door'
      ? roughHeightIn
      : Math.max(STANDARD_HEAD_HEIGHT_IN, roughHeightIn + 2 * PLATE_THICKNESS_IN)
  // Never above the top plates.
  headBottomIn = Math.min(headBottomIn, plateUndersideIn - headerDepthIn)

  const slots = spacingIn > 0 ? Math.max(0, Math.ceil(widthIn / spacingIn) - 1) : 0
  // Same test the estimator applies (it measures from the opening height).
  const counted =
    opening.type === 'window' && spacingIn > 0 && wallHeightIn - heightIn > spacingIn ? slots : 0

  const sillTopIn = opening.type === 'window' ? headBottomIn - roughHeightIn : 0
  const crippleBelowLengthIn =
    opening.type === 'window' ? sillTopIn - PLATE_THICKNESS_IN - PLATE_THICKNESS_IN : 0

  const headerLengthIn = widthIn + HEADER_ROUGH_OPENING_ALLOWANCE_IN
  return {
    headerLengthIn,
    jackLengthIn: headBottomIn - PLATE_THICKNESS_IN,
    crippleAboveLengthIn: plateUndersideIn - (headBottomIn + headerDepthIn),
    crippleBelowLengthIn,
    sillLengthIn: opening.type === 'window' ? headerLengthIn - 2 * STUD_THICKNESS_IN : 0,
    countedCripples: counted,
    crippleSlots: slots,
  }
}

export function derivePieces(project: Project, options: DerivePiecesOptions = {}): DerivedPieces {
  const { walls, openings, settings } = project
  const system = project.measurementSystem
  const includeUncounted = options.includeUncounted ?? true
  const maxPlateLengthIn = options.maxPlateLengthIn ?? DEFAULT_MAX_PLATE_LENGTH_IN
  const spacingIn = getStudSpacingIn(settings)
  const wallSize = getWallLumberSize(settings)
  const topCourses = getTopPlateCourses(settings)
  const cornerPerWall =
    walls.length < 2 ? 0 : settings.cornerType === '2-stud' ? 1 : settings.cornerType === 'california' ? 2 : 3

  const pieces: CutPiece[] = []
  const notes: string[] = []
  let seq = 0
  const add = (
    size: LumberSize,
    role: PieceRole,
    lengthIn: number,
    wall: Wall | null,
    count: number,
    extra?: { openingName?: string; inEstimate?: boolean },
  ) => {
    for (let i = 0; i < count; i++) {
      pieces.push({
        id: `p${seq++}`,
        size,
        role,
        lengthIn,
        wallId: wall ? wall.id : null,
        wallName: wall ? wall.name : PROJECT_WIDE_WALL_NAME,
        openingName: extra?.openingName,
        inEstimate: extra?.inEstimate ?? true,
      })
    }
  }

  const openingsByWall = new Map<string, Opening[]>()
  for (const opening of openings) {
    const list = openingsByWall.get(opening.wallId)
    if (list) list.push(opening)
    else openingsByWall.set(opening.wallId, [opening])
  }

  let tallestStudIn = 0

  for (const wall of walls) {
    const lengthIn = lengthToInches(wall.length, system)
    const heightIn = lengthToInches(wall.height, system)
    const studLengthIn = getStudLengthIn(heightIn, settings)
    const baseStuds = lengthIn > 0 && spacingIn > 0 ? Math.ceil(lengthIn / spacingIn) + 1 : 0

    if (studLengthIn <= 0) {
      notes.push(`${wall.name}: wall is too short for its plates, so no studs were generated.`)
    } else {
      tallestStudIn = Math.max(tallestStudIn, studLengthIn)
      add(wallSize, 'common-stud', studLengthIn, wall, baseStuds)
      add(wallSize, 'end-stud', studLengthIn, wall, END_STUDS_PER_WALL)
      add(wallSize, 'corner-stud', studLengthIn, wall, cornerPerWall)
    }

    // Plates: one bottom course and one or two top courses, each the wall length.
    const segments = splitPlateRun(lengthIn, maxPlateLengthIn, spacingIn)
    for (const segment of segments) add(wallSize, 'bottom-plate', segment, wall, 1)
    for (let course = 0; course < topCourses; course++) {
      for (const segment of segments) add(wallSize, 'top-plate', segment, wall, 1)
    }

    // Openings on this wall.
    for (const opening of openingsByWall.get(wall.id) ?? []) {
      const qty = Math.max(0, Math.round(safeNumber(opening.quantity, 0)))
      if (qty === 0) continue
      const g = computeOpeningGeometry(opening, wall, project, spacingIn)
      const tag = { openingName: opening.name }

      if (studLengthIn > 0) add(wallSize, 'king-stud', studLengthIn, wall, 2 * qty, tag)
      if (g.jackLengthIn > 0) {
        add(wallSize, 'jack-stud', g.jackLengthIn, wall, 2 * qty, tag)
      } else {
        notes.push(`${opening.name}: no room for jack studs under the header.`)
      }
      add(opening.headerSize, 'header', g.headerLengthIn, wall, HEADER_LUMBER_PIECES * qty, tag)

      const aboveFits = g.crippleAboveLengthIn >= MIN_CRIPPLE_LENGTH_IN
      if (g.countedCripples > 0) {
        if (aboveFits) {
          add(wallSize, 'cripple-above', g.crippleAboveLengthIn, wall, g.countedCripples * qty, tag)
        } else {
          notes.push(
            `${opening.name}: the estimate counts ${g.countedCripples * qty} cripple stud(s), but the header sits tight under the top plate so there is nothing to cut.`,
          )
        }
      } else if (includeUncounted && aboveFits && g.crippleSlots > 0) {
        // Door headers (and windows the estimator skipped) still need cripples.
        add(wallSize, 'cripple-above', g.crippleAboveLengthIn, wall, g.crippleSlots * qty, {
          ...tag,
          inEstimate: false,
        })
      }

      if (includeUncounted && opening.type === 'window') {
        add(wallSize, 'sill', g.sillLengthIn, wall, qty, { ...tag, inEstimate: false })
        if (g.crippleBelowLengthIn >= MIN_CRIPPLE_LENGTH_IN && g.crippleSlots > 0) {
          add(wallSize, 'cripple-below', g.crippleBelowLengthIn, wall, g.crippleSlots * qty, {
            ...tag,
            inEstimate: false,
          })
        }
      }
    }

    // Blocking: one block per stud bay.
    const blockLengthIn = spacingIn - STUD_THICKNESS_IN
    if (settings.blockingType !== 'none' && blockLengthIn > 0 && lengthIn > 0 && spacingIn > 0) {
      const bays = Math.ceil(lengthIn / spacingIn)
      const blocks = settings.blockingType === 'staggered' ? Math.ceil(bays * 1.15 - 1e-9) : bays
      add(wallSize, 'blocking', blockLengthIn, wall, blocks)
    }
  }

  // The estimator bills a header for every opening, even one whose wall is gone.
  const wallIds = new Set(walls.map((w) => w.id))
  for (const opening of openings) {
    if (wallIds.has(opening.wallId)) continue
    const qty = Math.max(0, Math.round(safeNumber(opening.quantity, 0)))
    const widthIn = smallLengthToInches(opening.width, system)
    add(
      opening.headerSize,
      'header',
      widthIn + HEADER_ROUGH_OPENING_ALLOWANCE_IN,
      null,
      HEADER_LUMBER_PIECES * qty,
      { openingName: opening.name },
    )
    if (qty > 0) notes.push(`${opening.name}: not assigned to a wall, so only its header is listed.`)
  }

  // Project-wide additional studs (backing, extras) at the tallest stud length.
  const additional = Math.max(0, Math.round(safeNumber(settings.additionalStuds ?? 0, 0)))
  if (additional > 0 && tallestStudIn > 0) {
    add(wallSize, 'additional-stud', tallestStudIn, null, additional)
  }

  return { pieces, notes }
}

export function isStudRole(role: PieceRole): boolean {
  return STUD_ROLES.has(role)
}

export function isPlateRole(role: PieceRole): boolean {
  return PLATE_ROLES.has(role)
}

export interface Reconciliation {
  /** Stud pieces the estimate counts (excludes `inEstimate: false`). */
  studPieces: number
  estimateStuds: number
  studsMatch: boolean
  /** Plate length in the project's length unit (ft or m), like the estimate. */
  plateLength: number
  estimatePlateLength: number
  platesMatch: boolean
  /** Header length in feet, like the estimate's header breakdown. */
  headerFeet: number
  estimateHeaderFeet: number
  headersMatch: boolean
  /** Pieces in the cut list that the estimate does not count. */
  uncountedPieces: number
  matches: boolean
}

/**
 * Checks the derived pieces against the estimate. Plate length is compared in
 * the project's own length unit because that is what the estimator sums into
 * `totalLinearFeet` (it adds wall lengths as entered).
 */
export function reconcileWithEstimate(
  pieces: CutPiece[],
  estimate: FramingEstimate,
  project: Project,
): Reconciliation {
  let studPieces = 0
  let plateIn = 0
  let headerIn = 0
  let uncountedPieces = 0
  for (const piece of pieces) {
    if (!piece.inEstimate) {
      uncountedPieces++
      continue
    }
    if (isStudRole(piece.role)) studPieces++
    else if (isPlateRole(piece.role)) plateIn += piece.lengthIn
    else if (piece.role === 'header') headerIn += piece.lengthIn
  }
  const plateLength = inchesToDisplayLength(plateIn, project.measurementSystem)
  const estimatePlateLength = estimate.plateBreakdown.totalLinearFeet
  const headerFeet = headerIn / 12
  const estimateHeaderFeet = estimate.headerBreakdowns.reduce((sum, h) => sum + h.linearFeet, 0)
  const estimateStuds = estimate.studBreakdown.totalRequired

  const studsMatch = studPieces === estimateStuds
  const platesMatch = Math.abs(plateLength - estimatePlateLength) <= 0.02
  const headersMatch =
    Math.abs(headerFeet - estimateHeaderFeet) <= 0.01 * Math.max(1, estimate.headerBreakdowns.length)

  return {
    studPieces,
    estimateStuds,
    studsMatch,
    plateLength,
    estimatePlateLength,
    platesMatch,
    headerFeet,
    estimateHeaderFeet,
    headersMatch,
    uncountedPieces,
    matches: studsMatch && platesMatch && headersMatch,
  }
}

import type { HeaderSize } from '../../../types/project'

/** A point in plan-raster pixel space (origin top-left, y down). */
export interface Point {
  x: number
  y: number
}

/** A wall endpoint. Walls that meet share one node, so dragging it moves both. */
export interface PlanNode extends Point {
  id: string
}

export interface TakeoffWall {
  id: string
  name: string
  /** Node id of the start endpoint. */
  a: string
  /** Node id of the end endpoint. */
  b: string
  /** Wall height in real-world inches. */
  heightIn: number
  /**
   * Exact length typed by the user, in real-world inches. When set it replaces
   * the length measured from the tracing everywhere a length is used.
   */
  lengthOverrideIn?: number
}

export type OpeningKind = 'door' | 'window'

export interface TakeoffOpening {
  id: string
  kind: OpeningKind
  name: string
  wallId: string
  /** Position of the opening's centre along the wall, 0 (node a) to 1 (node b). */
  t: number
  widthIn: number
  heightIn: number
  headerSize: HeaderSize
}

export interface PlanScale {
  /** Plan-raster pixels per real-world inch. */
  pixelsPerInch: number
  source: 'calibration' | 'preset'
  /** Human readable description, e.g. `1/4" = 1'-0"`. */
  label: string
  /** Length of the calibration line in plan pixels, when calibrated by hand. */
  referencePixels?: number
  /** Result of checking the scale against a second known dimension. */
  check?: ScaleCheck
}

export interface ScaleCheck {
  /** The real length the user typed for the second dimension, in inches. */
  expectedIn: number
  /** What that dimension measured at this scale, in inches. */
  measuredIn: number
}

/** The undoable tracing document. All real-world lengths are stored in inches. */
export interface TakeoffDoc {
  scale: PlanScale | null
  nodes: PlanNode[]
  walls: TakeoffWall[]
  openings: TakeoffOpening[]
  defaultWallHeightIn: number
  /** Counter used to name the next traced wall. */
  nextWallNumber: number
}

export type PlanSourceKind = 'image' | 'pdf' | 'sample'

export interface PlanMeta {
  kind: PlanSourceKind
  fileName: string
  /** Size of the raster the tracing coordinates refer to. */
  width: number
  height: number
  pageNumber?: number
  pageCount?: number
  /** Raster pixels per inch of paper. Only known for PDFs. */
  pixelsPerPaperInch?: number
}

/** Links from traced items to the project items they were last applied as. */
export interface AppliedLinks {
  walls: Record<string, string>
  openings: Record<string, string>
}

export interface StoredSession {
  version: 1
  doc: TakeoffDoc
  plan: PlanMeta | null
  links: AppliedLinks
  angleSnap: boolean
  planOpacity: number
}

/** A node that already exists, or a free point that will become one. */
export type NodeRef =
  | { nodeId: string }
  /** `splitWallId`: the point lies on that wall's body, which is split there. */
  | { point: Point; splitWallId?: string }

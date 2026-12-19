export type MaterialCategory =
  | 'Framing'
  | 'Plates'
  | 'Headers'
  | 'Sheathing'
  | 'Blocking'
  | 'Fasteners'
  | 'Hardware'

export interface StudBreakdown {
  baseStuds: number
  endStuds: number
  cornerStuds: number
  doorKingStuds: number
  doorJackStuds: number
  windowKingStuds: number
  windowJackStuds: number
  crippleStuds: number
  additionalStuds?: number
  /** Every stud, jack and cripple to cut. */
  totalRequired: number
  /** Studs to buy: less than `totalRequired`, because several cripples come from one stud. */
  toBuy: number
  totalWithWaste: number
  /** What to buy, grouped by board length, largest group first. */
  stock: StudStock[]
}

export interface StudStock {
  stockLengthFt: number
  boardsRequired: number
  boardsWithWaste: number
}

/** Flat sills under windows, in the wall's own lumber size. */
export interface SillBreakdown {
  pieces: number
  linearFeet: number
  stockLengthFt: number
  boardsRequired: number
  boardsWithWaste: number
}

/**
 * Plate lengths (`*LinearFeet`) are reported in the project's own length unit
 * — feet for imperial projects, metres for metric ones — because the cut list
 * reconciles against them in that unit. Board counts are always correct for
 * the configured board length regardless of the measurement system.
 */
export interface PlateBreakdown {
  bottomPlateLinearFeet: number
  topPlateLinearFeet: number
  totalLinearFeet: number
  bottomBoardsRequired: number
  topBoardsRequired: number
  totalBoardsRequired: number
  bottomWithWaste: number
  topWithWaste: number
  totalWithWaste: number
}

export interface HeaderBreakdown {
  size: string
  quantity: number
  linearFeet: number
  linearFeetWithWaste: number
  /** Board length the headers are cut from. */
  stockLengthFt: number
  /** Boards of that length needed for this header size, before and after waste. */
  boardsRequired: number
  boardsWithWaste: number
  unitCost: number
  totalCost: number
}

export interface OpeningFramingDetail {
  openingId: string
  openingName: string
  openingType: 'door' | 'window'
  roughOpeningWidth: number
  roughOpeningHeight: number
  kingStuds: number
  jackStuds: number
  crippleStudsAbove: number
  crippleStudsBelow: number
  headerLength: number
  headerSize: string
}

export interface SheathingBreakdown {
  totalWallArea: number
  openingArea: number
  netArea: number
  sheetsRequired: number
  sheetsWithWaste: number
  sheathingType: string
}

/** Blocking lengths are always in feet. */
export interface BlockingBreakdown {
  linearFeet: number
  linearFeetWithWaste: number
  boardsRequired: number
}

export interface FastenerBreakdown {
  estimatedPounds: number
  estimatedPoundsWithWaste: number
}

export interface MaterialLine {
  id: string
  category: MaterialCategory
  material: string
  size: string
  quantity: number
  quantityWithWaste: number
  /** Running length in feet (0 when not applicable); convert for metric display. */
  linearFeet: number
  unitCost: number
  totalCost: number
  isCustom?: boolean
  isOverridden?: boolean
}

export interface GeometryTotals {
  /** Sum of wall lengths in the project's own unit (ft or m). */
  totalWallLength: number
  /** Sum of wall lengths in feet. */
  totalWallLengthFt: number
  /** Gross wall area in square feet. */
  totalWallArea: number
  /** Gross wall area in the project's own unit (sq ft or sq m). */
  totalWallAreaDisplay: number
  wallCount: number
  openingCount: number
}

export interface CalculationAssumptions {
  studSpacing: string
  wallThickness: string
  topPlate: string
  wastePercent: string
  standardStudLength: string
  standardBoardLength: string
  sheathingSheetSize: string
  headerConstruction: string
  cornerFraming: string
  blocking: string
  fastenerEstimation: string
  baseStudFormula: string
  roughOpeningAllowance: string
}

export interface CategoryCost {
  category: MaterialCategory
  cost: number
  itemCount: number
}

export interface FramingEstimate {
  studBreakdown: StudBreakdown
  plateBreakdown: PlateBreakdown
  headerBreakdowns: HeaderBreakdown[]
  openingDetails: OpeningFramingDetail[]
  sheathing: SheathingBreakdown | null
  blocking: BlockingBreakdown
  sills: SillBreakdown
  fasteners: FastenerBreakdown
  materialLines: MaterialLine[]
  geometry: GeometryTotals
  categoryCosts: CategoryCost[]
  subtotal: number
  miscHardware: number
  estimatedTotal: number
  assumptions: CalculationAssumptions
}

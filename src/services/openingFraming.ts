/**
 * Geometry shared by the estimate and the cut list, so both count and size the pieces
 * around an opening the same way.
 */
import { HEADER_ROUGH_OPENING_ALLOWANCE_IN, INCHES_PER_FOOT } from '../data/constants'
import type { FramingSettings, HeaderSize, Opening, Project, Wall } from '../types/project'
import { ceilDiv, safeNumber } from '../utils/calculations'
import { lengthToInches, smallLengthToInches } from '../utils/units'

export const PLATE_THICKNESS_IN = 1.5
export const STUD_THICKNESS_IN = 1.5
/** 6'-8" door + the rough-opening allowance, from the subfloor. */
export const STANDARD_HEAD_HEIGHT_IN = 80 + HEADER_ROUGH_OPENING_ALLOWANCE_IN
/** Cripples shorter than this are not worth cutting and are skipped. */
export const MIN_CRIPPLE_LENGTH_IN = 1
/** Saw cut allowed for between two pieces taken from one purchased board. */
const PURCHASE_KERF_IN = 0.125

export const HEADER_DEPTH_IN: Record<HeaderSize, number> = {
  '2x4': 3.5,
  '2x6': 5.5,
  '2x8': 7.25,
  '2x10': 9.25,
  '2x12': 11.25,
  lvl: 11.875,
}

/** Board lengths a lumber yard normally carries. */
const STOCK_LENGTHS_FT = [8, 10, 12, 14, 16, 18, 20]

export interface OpeningGeometry {
  /** Underside of the header, from the subfloor. */
  headBottomIn: number
  roughHeightIn: number
  headerLengthIn: number
  /** 0 when there is no room for jacks under the header. */
  jackLengthIn: number
  /** Cripple positions per opening; 0 when the gap is too small for a cripple. */
  cripplesAbove: number
  crippleAboveLengthIn: number
  cripplesBelow: number
  crippleBelowLengthIn: number
  /** 0 for doors. */
  sillLengthIn: number
}

export function getTopPlateCourses(settings: FramingSettings): number {
  return settings.topPlate === 'double' ? 2 : 1
}

export function getStudLengthIn(wallHeightIn: number, settings: FramingSettings): number {
  return wallHeightIn - PLATE_THICKNESS_IN * (1 + getTopPlateCourses(settings))
}

export function openingQuantity(opening: Opening): number {
  return Math.max(0, Math.round(safeNumber(opening.quantity, 0)))
}

/** Sizes and counts the pieces framing one unit of an opening. */
export function computeOpeningGeometry(
  opening: Opening,
  wall: Wall,
  project: Pick<Project, 'measurementSystem' | 'settings'>,
  spacingIn: number,
): OpeningGeometry {
  const system = project.measurementSystem
  const widthIn = smallLengthToInches(opening.width, system)
  const roughHeightIn = smallLengthToInches(opening.height, system) + HEADER_ROUGH_OPENING_ALLOWANCE_IN
  const plateUndersideIn =
    lengthToInches(wall.height, system) - PLATE_THICKNESS_IN * getTopPlateCourses(project.settings)
  const headerDepthIn = HEADER_DEPTH_IN[opening.headerSize]
  const isWindow = opening.type === 'window'

  // Window heads line up with door heads unless the window is taller than that allows,
  // and no header rises above the underside of the top plates.
  const wantedHeadIn = isWindow
    ? Math.max(STANDARD_HEAD_HEIGHT_IN, roughHeightIn + 2 * PLATE_THICKNESS_IN)
    : roughHeightIn
  const headBottomIn = Math.min(wantedHeadIn, plateUndersideIn - headerDepthIn)

  const slots = spacingIn > 0 ? Math.max(0, Math.ceil(widthIn / spacingIn - 1e-6) - 1) : 0
  const headerLengthIn = widthIn + HEADER_ROUGH_OPENING_ALLOWANCE_IN
  const aboveIn = plateUndersideIn - (headBottomIn + headerDepthIn)
  const belowIn = isWindow ? headBottomIn - roughHeightIn - 2 * PLATE_THICKNESS_IN : 0
  return {
    headBottomIn,
    roughHeightIn,
    headerLengthIn,
    jackLengthIn: Math.max(0, headBottomIn - PLATE_THICKNESS_IN),
    cripplesAbove: aboveIn >= MIN_CRIPPLE_LENGTH_IN ? slots : 0,
    crippleAboveLengthIn: aboveIn,
    cripplesBelow: belowIn >= MIN_CRIPPLE_LENGTH_IN ? slots : 0,
    crippleBelowLengthIn: belowIn,
    sillLengthIn: isWindow ? headerLengthIn - 2 * STUD_THICKNESS_IN : 0,
  }
}

/** Shortest standard board a piece can be cut from; longer than stock means a special order. */
export function stockLengthForFt(pieceIn: number): number {
  const feet = pieceIn / INCHES_PER_FOOT - 1e-6
  return STOCK_LENGTHS_FT.find((length) => length >= feet) ?? Math.ceil(feet / 2) * 2
}

/** Boards of one length needed to cut every piece (longest first, first board with room). */
export function boardsForPieces(piecesIn: number[], stockFt: number): number {
  const stockIn = stockFt * INCHES_PER_FOOT
  const room: number[] = []
  for (const piece of [...piecesIn].sort((a, b) => b - a)) {
    const board = room.findIndex((left) => left >= piece - 1e-6)
    if (board >= 0) room[board] -= piece + PURCHASE_KERF_IN
    else room.push(stockIn - piece - PURCHASE_KERF_IN)
  }
  return room.length
}

export interface StockChoice {
  stockLengthFt: number
  /** Boards the pieces fit on, before and after the waste allowance. */
  boardsRequired: number
  boardsWithWaste: number
}

/**
 * Picks the one stock length that covers the pieces with the least lumber bought. Every
 * piece must come out of a single board, so boards are counted by fitting the pieces in;
 * the waste allowance adds boards only when the offcuts do not already cover it.
 */
export function bestStockForPieces(piecesIn: number[], wastePercent: number): StockChoice {
  const shortest = stockLengthForFt(Math.max(0, ...piecesIn))
  const totalIn = piecesIn.reduce((sum, length) => sum + length, 0) * (1 + wastePercent / 100)
  const choose = (stockLengthFt: number): StockChoice => {
    const boardsRequired = boardsForPieces(piecesIn, stockLengthFt)
    const forWaste = ceilDiv(totalIn, stockLengthFt * INCHES_PER_FOOT)
    return { stockLengthFt, boardsRequired, boardsWithWaste: Math.max(boardsRequired, forWaste) }
  }
  const bought = (c: StockChoice): number => c.boardsWithWaste * c.stockLengthFt
  return STOCK_LENGTHS_FT.filter((length) => length > shortest && length <= 16)
    .map(choose)
    .reduce((best, c) => (bought(c) < bought(best) ? c : best), choose(shortest))
}

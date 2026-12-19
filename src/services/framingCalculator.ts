import type {
  CalculationAssumptions,
  BlockingBreakdown,
  CategoryCost,
  FastenerBreakdown,
  FramingEstimate,
  GeometryTotals,
  HeaderBreakdown,
  MaterialCategory,
  MaterialLine,
  OpeningFramingDetail,
  PlateBreakdown,
  SheathingBreakdown,
  SillBreakdown,
  StudBreakdown,
  StudStock,
} from '../types/estimate'
import type {
  CornerType,
  FramingSettings,
  HeaderSize,
  MaterialPrices,
  Opening,
  Project,
  Wall,
} from '../types/project'
import {
  DEFAULT_STUD_LENGTH_FT,
  END_STUDS_PER_WALL,
  FASTENER_PLATE_LBS_PER_FT,
  FASTENER_STUD_LBS,
  HEADER_LUMBER_PIECES,
  HEADER_ROUGH_OPENING_ALLOWANCE_IN,
  INCHES_PER_FOOT,
  SHEET_AREA_SQ_FT,
} from '../data/constants'
import {
  applyWaste,
  boardPurchaseQty,
  ceilDiv,
  roundTo,
  safeNumber,
} from '../utils/calculations'
import {
  areaToSqFeet,
  formatBoardLength,
  formatSmallLength,
  lengthToFeet,
  lengthToInches,
  smallLengthToInches,
  sqFeetToDisplayArea,
} from '../utils/units'
import {
  bestStockForPieces,
  boardsForPieces,
  computeOpeningGeometry,
  getStudLengthIn,
  openingQuantity,
  stockLengthForFt,
} from './openingFraming'

function getStudSpacingInches(settings: FramingSettings): number {
  const spacing =
    settings.studSpacing === 'custom'
      ? safeNumber(settings.customStudSpacing, 16)
      : Number(settings.studSpacing)
  // A zero or negative spacing would silently produce an estimate with no studs.
  return spacing > 0 ? spacing : 16
}

function getWallThicknessLabel(settings: FramingSettings): string {
  if (settings.wallThickness === 'custom') {
    return `Custom (${settings.customWallThickness}")`
  }
  return settings.wallThickness
}

function getStudMaterialKey(settings: FramingSettings): keyof MaterialPrices {
  return settings.wallThickness === '2x6' ? 'stud2x6' : 'stud2x4'
}

function getPlateMaterialKey(settings: FramingSettings): keyof MaterialPrices {
  return settings.wallThickness === '2x6' ? 'plate2x6' : 'plate2x4'
}

function getHeaderPriceKey(size: HeaderSize): keyof MaterialPrices {
  const map: Record<HeaderSize, keyof MaterialPrices> = {
    '2x4': 'header2x4',
    '2x6': 'header2x6',
    '2x8': 'header2x8',
    '2x10': 'header2x10',
    '2x12': 'header2x12',
    lvl: 'headerLvl',
  }
  return map[size]
}

function calculateBaseStudsForWall(
  wallLengthIn: number,
  studSpacingIn: number,
): number {
  if (wallLengthIn <= 0 || studSpacingIn <= 0) return 0
  const spaces = wallLengthIn / studSpacingIn
  // Tolerance so a length converted from metres (e.g. 480.0000001") does not
  // round up to an extra stud.
  return (Math.ceil(spaces - 1e-6) || 0) + 1
}

/** Stud and header prices are per 8 ft board; longer boards cost in proportion. */
function proRata(pricePer8Ft: number, stockLengthFt: number): number {
  return roundTo((pricePer8Ft * stockLengthFt) / DEFAULT_STUD_LENGTH_FT, 2)
}

function cornerStudsPerWall(wallCount: number, cornerType?: CornerType): number {
  if (wallCount < 2) return 0
  return cornerType === '2-stud' ? 1 : cornerType === 'california' ? 2 : 3
}

interface OpeningFraming {
  details: OpeningFramingDetail[]
  doorKing: number
  doorJack: number
  windowKing: number
  windowJack: number
  crippleStuds: number
  /** Full studs and short pieces each wall's openings add, for buying the right stock. */
  byWall: Map<string, { studs: number; shortIn: number[] }>
  sillsIn: number[]
}

function calculateOpeningFraming(
  openings: Opening[],
  project: Project,
  studSpacingIn: number,
): OpeningFraming {
  const wallMap = new Map(project.walls.map((w) => [w.id, w]))
  const result: OpeningFraming = {
    details: [],
    doorKing: 0,
    doorJack: 0,
    windowKing: 0,
    windowJack: 0,
    crippleStuds: 0,
    byWall: new Map(),
    sillsIn: [],
  }

  for (const opening of openings) {
    const wall = wallMap.get(opening.wallId)
    if (!wall) continue

    const quantity = openingQuantity(opening)
    const g = computeOpeningGeometry(opening, wall, project, studSpacingIn)
    const kingStuds = 2 * quantity
    const jackStuds = g.jackLengthIn > 0 ? 2 * quantity : 0
    const cripplesAbove = g.cripplesAbove * quantity
    const cripplesBelow = g.cripplesBelow * quantity

    if (opening.type === 'door') {
      result.doorKing += kingStuds
      result.doorJack += jackStuds
    } else {
      result.windowKing += kingStuds
      result.windowJack += jackStuds
      for (let i = 0; i < quantity; i++) result.sillsIn.push(g.sillLengthIn)
    }
    result.crippleStuds += cripplesAbove + cripplesBelow

    const onWall = result.byWall.get(wall.id) ?? { studs: 0, shortIn: [] }
    onWall.studs += kingStuds + jackStuds
    for (let i = 0; i < cripplesAbove; i++) onWall.shortIn.push(g.crippleAboveLengthIn)
    for (let i = 0; i < cripplesBelow; i++) onWall.shortIn.push(g.crippleBelowLengthIn)
    result.byWall.set(wall.id, onWall)

    const heightIn = smallLengthToInches(opening.height, project.measurementSystem)
    result.details.push({
      openingId: opening.id,
      openingName: opening.name,
      openingType: opening.type,
      roughOpeningWidth: roundTo(g.headerLengthIn, 1),
      roughOpeningHeight: roundTo(heightIn + HEADER_ROUGH_OPENING_ALLOWANCE_IN, 1),
      kingStuds,
      jackStuds,
      crippleStudsAbove: cripplesAbove,
      crippleStudsBelow: cripplesBelow,
      headerLength: roundTo((g.headerLengthIn / INCHES_PER_FOOT) * HEADER_LUMBER_PIECES * quantity, 2),
      headerSize: opening.headerSize.toUpperCase(),
    })
  }

  return result
}

/**
 * Groups studs by the stock length each wall's height needs. Cripples are short, so they
 * are cut several to a stud instead of being bought one stud each.
 */
function calculateStudStock(
  project: Project,
  openingFraming: OpeningFraming,
  studSpacingIn: number,
  additionalStuds: number,
  wastePercent: number,
): StudStock[] {
  const { walls, settings, measurementSystem: system } = project
  const perWall = END_STUDS_PER_WALL + cornerStudsPerWall(walls.length, settings.cornerType)
  const groups = new Map<number, { studs: number; shortIn: number[] }>()
  const group = (stockFt: number) => {
    const existing = groups.get(stockFt) ?? { studs: 0, shortIn: [] }
    groups.set(stockFt, existing)
    return existing
  }
  const stockOf = (wall: Wall): number =>
    stockLengthForFt(getStudLengthIn(lengthToInches(wall.height, system), settings))

  for (const wall of walls) {
    const target = group(stockOf(wall))
    const atOpenings = openingFraming.byWall.get(wall.id)
    target.studs +=
      calculateBaseStudsForWall(lengthToInches(wall.length, system), studSpacingIn) +
      perWall +
      (atOpenings?.studs ?? 0)
    if (atOpenings) target.shortIn.push(...atOpenings.shortIn)
  }
  if (additionalStuds > 0) {
    group(walls.length > 0 ? Math.max(...walls.map(stockOf)) : DEFAULT_STUD_LENGTH_FT).studs += additionalStuds
  }

  return [...groups]
    .map(([stockLengthFt, { studs, shortIn }]) => {
      const boardsRequired = Math.max(0, studs + boardsForPieces(shortIn, stockLengthFt))
      return { stockLengthFt, boardsRequired, boardsWithWaste: applyWaste(boardsRequired, wastePercent) }
    })
    .sort((a, b) => b.boardsRequired - a.boardsRequired || a.stockLengthFt - b.stockLengthFt)
}

function calculateSills(sillsIn: number[], wastePercent: number): SillBreakdown {
  const feet = sillsIn.reduce((sum, length) => sum + length, 0) / INCHES_PER_FOOT
  return {
    pieces: sillsIn.length,
    linearFeet: roundTo(feet, 2),
    ...bestStockForPieces(sillsIn, wastePercent),
  }
}

function calculateHeaders(
  openings: Opening[],
  system: Project['measurementSystem'],
  prices: MaterialPrices,
  wastePercent: number,
): HeaderBreakdown[] {
  const headerMap = new Map<HeaderSize, { quantity: number; piecesIn: number[] }>()

  for (const opening of openings) {
    const quantity = openingQuantity(opening)
    const pieceIn = smallLengthToInches(opening.width, system) + HEADER_ROUGH_OPENING_ALLOWANCE_IN
    const existing = headerMap.get(opening.headerSize) ?? { quantity: 0, piecesIn: [] }
    existing.quantity += quantity
    for (let i = 0; i < quantity * HEADER_LUMBER_PIECES; i++) existing.piecesIn.push(pieceIn)
    headerMap.set(opening.headerSize, existing)
  }

  return Array.from(headerMap.entries()).map(([size, { quantity, piecesIn }]) => {
    const linearFeet = piecesIn.reduce((sum, length) => sum + length, 0) / INCHES_PER_FOOT
    const { stockLengthFt, boardsRequired, boardsWithWaste } = bestStockForPieces(piecesIn, wastePercent)
    const unitCost = proRata(prices[getHeaderPriceKey(size)], stockLengthFt)
    return {
      size: size.toUpperCase(),
      quantity,
      linearFeet: roundTo(linearFeet, 2),
      linearFeetWithWaste: roundTo(linearFeet * (1 + wastePercent / 100), 2),
      stockLengthFt,
      boardsRequired,
      boardsWithWaste,
      unitCost,
      totalCost: roundTo(boardsWithWaste * unitCost, 2),
    }
  })
}

function calculateSheathing(
  walls: Wall[],
  openings: Opening[],
  system: Project['measurementSystem'],
  settings: FramingSettings,
  wastePercent: number,
): SheathingBreakdown {
  let totalWallArea = 0
  let openingArea = 0

  for (const wall of walls) {
    totalWallArea += areaToSqFeet(wall.length, wall.height, system)
  }

  for (const opening of openings) {
    const widthFt = smallLengthToInches(opening.width, system) / INCHES_PER_FOOT
    const heightFt =
      smallLengthToInches(opening.height, system) / INCHES_PER_FOOT
    openingArea += widthFt * heightFt * opening.quantity
  }

  const netArea = Math.max(0, totalWallArea - openingArea)
  const sheetsRequired = ceilDiv(netArea, SHEET_AREA_SQ_FT)
  const sheetsWithWaste = applyWaste(sheetsRequired, wastePercent)

  return {
    totalWallArea: roundTo(totalWallArea, 2),
    openingArea: roundTo(openingArea, 2),
    netArea: roundTo(netArea, 2),
    sheetsRequired,
    sheetsWithWaste,
    sheathingType: settings.sheathingType.toUpperCase(),
  }
}

function buildMaterialLines(
  project: Project,
  studBreakdown: StudBreakdown,
  plateBreakdown: PlateBreakdown,
  headerBreakdowns: HeaderBreakdown[],
  sheathing: SheathingBreakdown | null,
  blocking: BlockingBreakdown,
  sills: SillBreakdown,
  fasteners: FastenerBreakdown,
  wastePercent: number,
  totalWallLengthFt: number,
): MaterialLine[] {
  const { settings, materialPrices: prices, lineOverrides = {} } = project
  const topMultiplier = settings.topPlate === 'double' ? 2 : 1
  const studKey = getStudMaterialKey(settings)
  const plateKey = getPlateMaterialKey(settings)
  const studUnitCost = prices[studKey]
  const plateUnitCost = prices[plateKey]

  const lines: MaterialLine[] = [
    ...studBreakdown.stock.map((stock, index): MaterialLine => {
      const unitCost = proRata(studUnitCost, stock.stockLengthFt)
      return {
        // the main group keeps the plain id, so edits saved against it still apply
        id: index === 0 ? 'line-studs' : `line-studs-${stock.stockLengthFt}ft`,
        category: 'Framing',
        material: 'Wall Studs',
        size:
          studBreakdown.stock.length === 1 && stock.stockLengthFt === DEFAULT_STUD_LENGTH_FT
            ? getWallThicknessLabel(settings)
            : `${getWallThicknessLabel(settings)} × ${stock.stockLengthFt} ft`,
        quantity: stock.boardsRequired,
        quantityWithWaste: stock.boardsWithWaste,
        linearFeet: stock.boardsRequired * stock.stockLengthFt,
        unitCost,
        totalCost: roundTo(stock.boardsWithWaste * unitCost, 2),
      }
    }),
    {
      id: 'line-plate-bottom',
      category: 'Plates',
      material: 'Bottom Plate',
      size: getWallThicknessLabel(settings),
      quantity: plateBreakdown.bottomBoardsRequired,
      quantityWithWaste: applyWaste(
        plateBreakdown.bottomBoardsRequired,
        wastePercent,
      ),
      linearFeet: roundTo(totalWallLengthFt, 2),
      unitCost: plateUnitCost,
      totalCost: roundTo(
        applyWaste(plateBreakdown.bottomBoardsRequired, wastePercent) *
          plateUnitCost,
        2,
      ),
    },
    {
      id: 'line-plate-top',
      category: 'Plates',
      material: settings.topPlate === 'double' ? 'Top Plate (Double)' : 'Top Plate (Single)',
      size: getWallThicknessLabel(settings),
      quantity: plateBreakdown.topBoardsRequired,
      quantityWithWaste: applyWaste(
        plateBreakdown.topBoardsRequired,
        wastePercent,
      ),
      linearFeet: roundTo(totalWallLengthFt * topMultiplier, 2),
      unitCost: plateUnitCost,
      totalCost: roundTo(
        applyWaste(plateBreakdown.topBoardsRequired, wastePercent) *
          plateUnitCost,
        2,
      ),
    },
  ]

  if (sills.pieces > 0) {
    const unitCost = proRata(studUnitCost, sills.stockLengthFt)
    lines.push({
      id: 'line-sills',
      category: 'Framing',
      material: `Window Sills (${sills.pieces})`,
      size: `${getWallThicknessLabel(settings)} × ${sills.stockLengthFt} ft`,
      quantity: sills.boardsRequired,
      quantityWithWaste: sills.boardsWithWaste,
      linearFeet: sills.linearFeet,
      unitCost,
      totalCost: roundTo(sills.boardsWithWaste * unitCost, 2),
    })
  }

  if (blocking.boardsRequired > 0) {
    lines.push({
      id: 'line-blocking',
      category: 'Blocking',
      material: 'Fire Blocking',
      size: getWallThicknessLabel(settings),
      quantity: blocking.boardsRequired,
      quantityWithWaste: applyWaste(blocking.boardsRequired, wastePercent),
      linearFeet: blocking.linearFeet,
      unitCost: prices.blocking,
      totalCost: roundTo(
        applyWaste(blocking.boardsRequired, wastePercent) * prices.blocking,
        2,
      ),
    })
  }

  lines.push({
    id: 'line-fasteners',
    category: 'Fasteners',
    material: 'Nails / Screws',
    size: 'per lb',
    quantity: fasteners.estimatedPounds,
    quantityWithWaste: fasteners.estimatedPoundsWithWaste,
    linearFeet: 0,
    unitCost: prices.fasteners,
    totalCost: roundTo(
      fasteners.estimatedPoundsWithWaste * prices.fasteners,
      2,
    ),
  })

  for (const header of headerBreakdowns) {
    lines.push({
      id: `line-header-${header.size.toLowerCase()}`,
      category: 'Headers',
      material: `Header Lumber (${header.quantity} opening${header.quantity === 1 ? '' : 's'})`,
      size: `${header.size} × ${header.stockLengthFt} ft`,
      quantity: header.boardsRequired,
      quantityWithWaste: header.boardsWithWaste,
      linearFeet: header.linearFeet,
      unitCost: header.unitCost,
      totalCost: header.totalCost,
    })
  }

  if (sheathing) {
    const sheathingPrice =
      settings.sheathingType === 'osb' ? prices.osb4x8 : prices.plywood4x8
    lines.push({
      id: 'line-sheathing',
      category: 'Sheathing',
      material: settings.sheathingType === 'osb' ? 'OSB Sheathing' : 'Plywood Sheathing',
      size: '4x8',
      quantity: sheathing.sheetsRequired,
      quantityWithWaste: sheathing.sheetsWithWaste,
      linearFeet: 0,
      unitCost: sheathingPrice,
      totalCost: roundTo(sheathing.sheetsWithWaste * sheathingPrice, 2),
    })
  }

  for (const custom of project.customTakeoffLines) {
    lines.push({
      id: custom.id,
      category: custom.category as MaterialLine['category'],
      material: custom.material,
      size: custom.size,
      quantity: custom.quantity,
      quantityWithWaste: custom.quantity,
      linearFeet: custom.linearFeet,
      unitCost: custom.unitCost,
      totalCost: roundTo(custom.quantity * custom.unitCost, 2),
      isCustom: true,
    })
  }

  // Apply any line-level overrides (quantities and unit costs)
  return lines.map((line) => {
    const override = lineOverrides[line.id]
    if (!override) return line

    const updatedQty = override.quantity !== undefined ? override.quantity : line.quantityWithWaste
    const updatedCost = override.unitCost !== undefined ? override.unitCost : line.unitCost
    return {
      ...line,
      quantity: override.quantity !== undefined ? override.quantity : line.quantity,
      quantityWithWaste: updatedQty,
      unitCost: updatedCost,
      totalCost: roundTo(updatedQty * updatedCost, 2),
      isOverridden: true,
    }
  })
}

function buildAssumptions(
  settings: FramingSettings,
  studSpacingIn: number,
  system: Project['measurementSystem'],
): CalculationAssumptions {
  const metric = system === 'metric'
  const cornerLabel =
    settings.cornerType === '2-stud'
      ? '2-stud corner (energy-efficient)'
      : settings.cornerType === 'california'
      ? 'California corner (2 studs + backer)'
      : '3-stud corner (traditional framing)'

  const blockingLabel =
    settings.blockingType === 'none'
      ? 'No mid-wall blocking'
      : settings.blockingType === 'staggered'
      ? 'Staggered row blocking (1.15× wall length)'
      : 'Mid-height horizontal fire blocking run'

  return {
    studSpacing: metric
      ? `${formatSmallLength(studSpacingIn, system)} (${roundTo(studSpacingIn, 2)}") on center`
      : `${roundTo(studSpacingIn, 2)}" on center`,
    wallThickness: getWallThicknessLabel(settings),
    topPlate: settings.topPlate === 'double' ? 'Double top plate' : 'Single top plate',
    wastePercent: `${settings.wastePercent}%`,
    standardStudLength:
      'Bought in the shortest standard length that covers each wall height, priced in proportion to the 8 ft stud price',
    standardBoardLength: metric
      ? `${formatBoardLength(settings.boardLength, system)} (${settings.boardLength} ft)`
      : `${settings.boardLength} ft`,
    sheathingSheetSize: metric
      ? '1220 mm × 2440 mm (4 ft × 8 ft, 2.97 sq m per sheet)'
      : '4 ft × 8 ft (32 sq ft per sheet)',
    headerConstruction:
      '2 lumber pieces + plywood spacer per header, each cut from a single board; spacers are not in the material list',
    cornerFraming: cornerLabel,
    blocking: blockingLabel,
    fastenerEstimation: `${FASTENER_STUD_LBS} lb per stud + ${FASTENER_PLATE_LBS_PER_FT} lb per linear foot of plate`,
    baseStudFormula:
      'ceil(wall length ÷ stud spacing) + 1 per wall, plus end, corner, king and jack studs; cripples above headers and below sills are cut several to a stud',
    roughOpeningAllowance: metric
      ? `${formatSmallLength(HEADER_ROUGH_OPENING_ALLOWANCE_IN, system)} (${HEADER_ROUGH_OPENING_ALLOWANCE_IN}") added to opening width and height for the rough opening`
      : `${HEADER_ROUGH_OPENING_ALLOWANCE_IN}" added to opening width and height for the rough opening`,
  }
}

/**
 * Builds the full framing estimate for a project.
 *
 * Unit handling: every quantity is computed in feet/inches internally, so
 * metric projects (walls in metres, openings in millimetres) produce the same
 * board counts as the equivalent imperial project. See `types/estimate.ts`
 * for the unit of each reported field.
 */
export function calculateFramingEstimate(project: Project): FramingEstimate {
  const { walls, settings, materialPrices } = project
  const system = project.measurementSystem
  const studSpacingIn = getStudSpacingInches(settings)
  const wastePercent = Math.max(0, safeNumber(settings.wastePercent, 0))

  // Openings whose wall no longer exists cannot be framed; ignore them
  // everywhere (studs, headers and sheathing) so the estimate stays coherent.
  const wallIds = new Set(walls.map((w) => w.id))
  const openings = project.openings.filter((o) => wallIds.has(o.wallId))

  let baseStuds = 0
  let totalWallLengthFt = 0
  let totalWallLengthEntered = 0
  let totalWallAreaSqFt = 0

  for (const wall of walls) {
    const lengthIn = lengthToInches(wall.length, system)
    baseStuds += calculateBaseStudsForWall(lengthIn, studSpacingIn)
    totalWallLengthFt += lengthToFeet(wall.length, system)
    totalWallLengthEntered += wall.length
    totalWallAreaSqFt += areaToSqFeet(wall.length, wall.height, system)
  }

  const endStuds = walls.length * END_STUDS_PER_WALL
  const cornerStuds = walls.length * cornerStudsPerWall(walls.length, settings.cornerType)
  const additionalStuds = safeNumber(settings.additionalStuds ?? 0, 0)

  const openingFraming = calculateOpeningFraming(openings, project, studSpacingIn)
  const studStock = calculateStudStock(project, openingFraming, studSpacingIn, additionalStuds, wastePercent)
  const sills = calculateSills(openingFraming.sillsIn, wastePercent)

  const totalRequired = Math.max(
    0,
    baseStuds +
      endStuds +
      cornerStuds +
      openingFraming.doorKing +
      openingFraming.doorJack +
      openingFraming.windowKing +
      openingFraming.windowJack +
      openingFraming.crippleStuds +
      additionalStuds,
  )

  const studBreakdown: StudBreakdown = {
    baseStuds,
    endStuds,
    cornerStuds,
    doorKingStuds: openingFraming.doorKing,
    doorJackStuds: openingFraming.doorJack,
    windowKingStuds: openingFraming.windowKing,
    windowJackStuds: openingFraming.windowJack,
    crippleStuds: openingFraming.crippleStuds,
    additionalStuds,
    totalRequired,
    stock: studStock,
    toBuy: studStock.reduce((sum, stock) => sum + stock.boardsRequired, 0),
    totalWithWaste: studStock.reduce((sum, stock) => sum + stock.boardsWithWaste, 0),
  }

  const topMultiplier = settings.topPlate === 'double' ? 2 : 1
  // Reported plate lengths stay in the project's own length unit (ft or m).
  const bottomPlateLinearFeet = totalWallLengthEntered
  const topPlateLinearFeet = totalWallLengthEntered * topMultiplier
  const totalPlateLinearFeet = bottomPlateLinearFeet + topPlateLinearFeet
  // Board counts always divide feet by the board length, which is in feet.
  const totalPlateFeet = totalWallLengthFt * (1 + topMultiplier)

  const bottomBoardsRequired = boardPurchaseQty(
    totalWallLengthFt,
    settings.boardLength,
  )
  const topBoardsRequired = boardPurchaseQty(
    totalWallLengthFt * topMultiplier,
    settings.boardLength,
  )

  const plateBreakdown: PlateBreakdown = {
    bottomPlateLinearFeet: roundTo(bottomPlateLinearFeet, 2),
    topPlateLinearFeet: roundTo(topPlateLinearFeet, 2),
    totalLinearFeet: roundTo(totalPlateLinearFeet, 2),
    bottomBoardsRequired,
    topBoardsRequired,
    totalBoardsRequired: bottomBoardsRequired + topBoardsRequired,
    bottomWithWaste: applyWaste(bottomBoardsRequired, wastePercent),
    topWithWaste: applyWaste(topBoardsRequired, wastePercent),
    totalWithWaste:
      applyWaste(bottomBoardsRequired, wastePercent) +
      applyWaste(topBoardsRequired, wastePercent),
  }

  const headerBreakdowns = calculateHeaders(
    openings,
    system,
    materialPrices,
    wastePercent,
  )

  const sheathing = settings.includeSheathing
    ? calculateSheathing(walls, openings, system, settings, wastePercent)
    : null

  let blockingLinearFeet = 0
  if (settings.blockingType === 'staggered') {
    blockingLinearFeet = totalWallLengthFt * 1.15
  } else if (settings.blockingType === 'none') {
    blockingLinearFeet = 0
  } else {
    blockingLinearFeet = totalWallLengthFt
  }

  const blockingBoardsRequired = blockingLinearFeet > 0
    ? boardPurchaseQty(blockingLinearFeet, settings.boardLength)
    : 0

  const blocking: BlockingBreakdown = {
    linearFeet: roundTo(blockingLinearFeet, 2),
    linearFeetWithWaste: roundTo(
      applyWaste(blockingLinearFeet, wastePercent),
      2,
    ),
    boardsRequired: blockingBoardsRequired,
  }

  const estimatedPounds =
    studBreakdown.totalRequired * FASTENER_STUD_LBS +
    totalPlateFeet * FASTENER_PLATE_LBS_PER_FT

  const fasteners: FastenerBreakdown = {
    estimatedPounds: roundTo(estimatedPounds, 2),
    estimatedPoundsWithWaste: roundTo(
      applyWaste(estimatedPounds, wastePercent),
      2,
    ),
  }

  const materialLines = buildMaterialLines(
    project,
    studBreakdown,
    plateBreakdown,
    headerBreakdowns,
    sheathing,
    blocking,
    sills,
    fasteners,
    wastePercent,
    totalWallLengthFt,
  )

  const subtotal = roundTo(
    materialLines.reduce((sum, line) => sum + line.totalCost, 0),
    2,
  )
  const miscHardware = materialPrices.miscHardware
  const estimatedTotal = roundTo(subtotal + miscHardware, 2)

  const geometry: GeometryTotals = {
    totalWallLength: roundTo(totalWallLengthEntered, 2),
    totalWallLengthFt: roundTo(totalWallLengthFt, 2),
    totalWallArea: roundTo(totalWallAreaSqFt, 2),
    totalWallAreaDisplay: roundTo(sqFeetToDisplayArea(totalWallAreaSqFt, system), 2),
    wallCount: walls.length,
    openingCount: openings.length,
  }

  // Calculate costs by category
  const categoryMap = new Map<MaterialCategory, { cost: number; count: number }>()
  for (const line of materialLines) {
    const current = categoryMap.get(line.category) || { cost: 0, count: 0 }
    current.cost += line.totalCost
    current.count += 1
    categoryMap.set(line.category, current)
  }
  const categoryCosts: CategoryCost[] = Array.from(categoryMap.entries()).map(([category, data]) => ({
    category,
    cost: roundTo(data.cost, 2),
    itemCount: data.count,
  }))

  return {
    studBreakdown,
    plateBreakdown,
    headerBreakdowns,
    openingDetails: openingFraming.details,
    sheathing,
    blocking,
    sills,
    fasteners,
    materialLines,
    geometry,
    categoryCosts,
    subtotal,
    miscHardware,
    estimatedTotal,
    assumptions: buildAssumptions(settings, studSpacingIn, system),
  }
}

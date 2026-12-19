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
  StudBreakdown,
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

function calculateCrippleStuds(
  wallHeightIn: number,
  openingBottomIn: number,
  openingTopIn: number,
  openingWidthIn: number,
  studSpacingIn: number,
  quantity: number,
): { above: number; below: number } {
  if (studSpacingIn <= 0 || quantity <= 0) {
    return { above: 0, below: 0 }
  }

  const belowHeight = openingBottomIn
  const aboveHeight = wallHeightIn - openingTopIn

  let below = 0
  let above = 0

  if (belowHeight > studSpacingIn) {
    below = Math.max(0, Math.ceil(openingWidthIn / studSpacingIn) - 1)
  }

  if (aboveHeight > studSpacingIn) {
    above = Math.max(0, Math.ceil(openingWidthIn / studSpacingIn) - 1)
  }

  return {
    below: below * quantity,
    above: above * quantity,
  }
}

function calculateCornerStuds(wallCount: number, cornerType?: CornerType): number {
  if (wallCount < 2) return 0
  const perCorner = cornerType === '2-stud' ? 1 : cornerType === 'california' ? 2 : 3
  return wallCount * perCorner
}

function calculateOpeningFraming(
  openings: Opening[],
  walls: Wall[],
  system: Project['measurementSystem'],
  studSpacingIn: number,
): {
  details: OpeningFramingDetail[]
  doorKing: number
  doorJack: number
  windowKing: number
  windowJack: number
  crippleStuds: number
} {
  const wallMap = new Map(walls.map((w) => [w.id, w]))
  let doorKing = 0
  let doorJack = 0
  let windowKing = 0
  let windowJack = 0
  let crippleStuds = 0
  const details: OpeningFramingDetail[] = []

  for (const opening of openings) {
    const wall = wallMap.get(opening.wallId)
    if (!wall) continue

    const widthIn = smallLengthToInches(opening.width, system)
    const heightIn = smallLengthToInches(opening.height, system)
    const wallHeightIn = lengthToInches(wall.height, system)

    const roughWidth = widthIn + HEADER_ROUGH_OPENING_ALLOWANCE_IN
    const roughHeight = heightIn + HEADER_ROUGH_OPENING_ALLOWANCE_IN

    const kingStuds = 2 * opening.quantity
    const jackStuds = 2 * opening.quantity

    const openingBottom = 0
    const openingTop = heightIn
    const cripples = calculateCrippleStuds(
      wallHeightIn,
      openingBottom,
      openingTop,
      widthIn,
      studSpacingIn,
      opening.quantity,
    )

    const headerLengthFt =
      (roughWidth / INCHES_PER_FOOT) * HEADER_LUMBER_PIECES * opening.quantity

    if (opening.type === 'door') {
      doorKing += kingStuds
      doorJack += jackStuds
    } else {
      windowKing += kingStuds
      windowJack += jackStuds
      crippleStuds += cripples.below + cripples.above
    }

    details.push({
      openingId: opening.id,
      openingName: opening.name,
      openingType: opening.type,
      roughOpeningWidth: roundTo(roughWidth, 1),
      roughOpeningHeight: roundTo(roughHeight, 1),
      kingStuds,
      jackStuds,
      crippleStudsAbove: opening.type === 'window' ? cripples.above : 0,
      crippleStudsBelow: opening.type === 'window' ? cripples.below : 0,
      headerLength: roundTo(headerLengthFt, 2),
      headerSize: opening.headerSize.toUpperCase(),
    })
  }

  return {
    details,
    doorKing,
    doorJack,
    windowKing,
    windowJack,
    crippleStuds,
  }
}

function calculateHeaders(
  openings: Opening[],
  system: Project['measurementSystem'],
  prices: MaterialPrices,
  wastePercent: number,
): HeaderBreakdown[] {
  const headerMap = new Map<
    string,
    { quantity: number; linearFeet: number; unitCost: number }
  >()

  for (const opening of openings) {
    const widthIn = smallLengthToInches(opening.width, system)
    const roughWidth = widthIn + HEADER_ROUGH_OPENING_ALLOWANCE_IN
    const headerLengthFt =
      (roughWidth / INCHES_PER_FOOT) * HEADER_LUMBER_PIECES

    const sizeKey = opening.headerSize
    const priceKey = getHeaderPriceKey(sizeKey)
    const existing = headerMap.get(sizeKey) ?? {
      quantity: 0,
      linearFeet: 0,
      unitCost: prices[priceKey],
    }

    existing.quantity += opening.quantity
    existing.linearFeet += headerLengthFt * opening.quantity
    headerMap.set(sizeKey, existing)
  }

  return Array.from(headerMap.entries()).map(([size, data]) => {
    const linearFeetWithWaste = applyWaste(data.linearFeet, wastePercent)
    return {
      size: size.toUpperCase(),
      quantity: data.quantity,
      linearFeet: roundTo(data.linearFeet, 2),
      linearFeetWithWaste: roundTo(linearFeetWithWaste, 2),
      boardsRequired: boardPurchaseQty(data.linearFeet, DEFAULT_STUD_LENGTH_FT),
      boardsWithWaste: boardPurchaseQty(linearFeetWithWaste, DEFAULT_STUD_LENGTH_FT),
      unitCost: data.unitCost,
      totalCost: roundTo(
        boardPurchaseQty(linearFeetWithWaste, DEFAULT_STUD_LENGTH_FT) *
          data.unitCost,
        2,
      ),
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
    {
      id: 'line-studs',
      category: 'Framing',
      material: 'Wall Studs',
      size: getWallThicknessLabel(settings),
      quantity: studBreakdown.totalRequired,
      quantityWithWaste: studBreakdown.totalWithWaste,
      linearFeet: studBreakdown.totalRequired * DEFAULT_STUD_LENGTH_FT,
      unitCost: studUnitCost,
      totalCost: roundTo(studBreakdown.totalWithWaste * studUnitCost, 2),
    },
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
      // Header stock is bought as 8 ft boards; the opening count is in the name.
      material: `Header Lumber (${header.quantity} opening${header.quantity === 1 ? '' : 's'})`,
      size: `${header.size} × ${DEFAULT_STUD_LENGTH_FT} ft`,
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
    standardStudLength: metric
      ? `${formatBoardLength(DEFAULT_STUD_LENGTH_FT, system)} (${DEFAULT_STUD_LENGTH_FT} ft) — one stud per position; price taller studs accordingly`
      : `${DEFAULT_STUD_LENGTH_FT} ft — one stud per position; price taller studs accordingly`,
    standardBoardLength: metric
      ? `${formatBoardLength(settings.boardLength, system)} (${settings.boardLength} ft)`
      : `${settings.boardLength} ft`,
    sheathingSheetSize: metric
      ? '1220 mm × 2440 mm (4 ft × 8 ft, 2.97 sq m per sheet)'
      : '4 ft × 8 ft (32 sq ft per sheet)',
    headerConstruction:
      '2 lumber pieces + plywood spacer per header (standard header assembly)',
    cornerFraming: cornerLabel,
    blocking: blockingLabel,
    fastenerEstimation: `${FASTENER_STUD_LBS} lb per stud + ${FASTENER_PLATE_LBS_PER_FT} lb per linear foot of plate`,
    baseStudFormula:
      'ceil(wall length ÷ stud spacing) + 1 per wall, plus end, corner, king, jack, and cripple studs',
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
  const cornerStuds = calculateCornerStuds(walls.length, settings.cornerType)
  const additionalStuds = safeNumber(settings.additionalStuds ?? 0, 0)

  const openingFraming = calculateOpeningFraming(
    openings,
    walls,
    system,
    studSpacingIn,
  )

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
    totalWithWaste: applyWaste(totalRequired, wastePercent),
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

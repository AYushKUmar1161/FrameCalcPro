/**
 * Glue between the project, the piece derivation and the optimizer: settings
 * and their defaults, the per-size plans, the shopping list, the per-wall cut
 * tickets and the comparison against the plan the estimate implies.
 */
import { DEFAULT_STUD_LENGTH_FT, INCHES_PER_FOOT, MM_PER_INCH } from '../../../data/constants'
import type { FramingEstimate } from '../../../types/estimate'
import type { MaterialPrices, MeasurementSystem, Project } from '../../../types/project'
import { boardPurchaseQty, roundTo } from '../../../utils/calculations'
import {
  DEFAULT_KERF_IN,
  DEFAULT_MIN_REUSABLE_OFFCUT_IN,
  optimizeCuts,
  type BoardSource,
  type Objective,
  type OptimizeResult,
  type StockLength,
} from './optimize'
import {
  DEFAULT_MAX_PLATE_LENGTH_IN,
  LUMBER_SIZE_ORDER,
  derivePieces,
  getLumberSizeLabel,
  getWallLumberSize,
  reconcileWithEstimate,
  type CutPiece,
  type LumberSize,
  type PieceRole,
  type Reconciliation,
} from './pieces'

export interface StockRow {
  lengthIn: number
  enabled: boolean
  price: number
  /** True for lengths the user added; the standard lengths cannot be removed. */
  custom?: boolean
}

/** Leftover boards on hand: used before any stock is bought, at no cost. */
export interface InventoryRow {
  size: LumberSize
  lengthIn: number
  quantity: number
}

/** Shortest and longest board accepted as a stock length or an offcut on hand. */
export const MIN_BOARD_LENGTH_IN = 6
export const MAX_BOARD_LENGTH_IN = 720
export const MAX_INVENTORY_QUANTITY = 999
export const MAX_INVENTORY_ROWS = 40
export const MAX_CUSTOM_STOCK_ROWS = 8
export const MAX_KERF_IN = 1
export const MAX_TRIM_IN = 12
export const MAX_REUSABLE_OFFCUT_IN = 120
export const MAX_BOARD_PRICE = 10_000_000

export interface CutListSettings {
  kerfIn: number
  trimIn: number
  objective: Objective
  minReusableOffcutIn: number
  /** Include sills and cripples the estimate does not count. */
  includeUncounted: boolean
  stock: Record<LumberSize, StockRow[]>
  inventory: InventoryRow[]
}

const IMPERIAL_STOCK_FT = [8, 10, 12, 14, 16]
const METRIC_STOCK_MM = [2400, 3000, 3600, 4200, 4800]

export function defaultStockLengthsIn(system: MeasurementSystem): number[] {
  return system === 'metric'
    ? METRIC_STOCK_MM.map((mm) => mm / MM_PER_INCH)
    : IMPERIAL_STOCK_FT.map((ft) => ft * INCHES_PER_FOOT)
}

const HEADER_PRICE_KEY: Record<Exclude<LumberSize, 'custom'>, keyof MaterialPrices> = {
  '2x4': 'header2x4',
  '2x6': 'header2x6',
  '2x8': 'header2x8',
  '2x10': 'header2x10',
  '2x12': 'header2x12',
  lvl: 'headerLvl',
}

/**
 * Seed price per foot for a lumber size, from the project's material prices.
 * The estimator prices studs per 8 ft board and bills headers per 8 ft board
 * too (`boardPurchaseQty(linearFeet, 8) * unitCost`), so both are divided by 8.
 * The wall's own size uses the stud price, because studs and plates are cut
 * from the same stock here.
 */
export function seedPricePerFoot(size: LumberSize, project: Project): number {
  const prices = project.materialPrices
  const wallSize = getWallLumberSize(project.settings)
  let boardPrice: number
  if (size === wallSize || size === 'custom') {
    boardPrice = project.settings.wallThickness === '2x6' ? prices.stud2x6 : prices.stud2x4
  } else {
    boardPrice = prices[HEADER_PRICE_KEY[size]]
  }
  const perFoot = boardPrice / DEFAULT_STUD_LENGTH_FT
  return Number.isFinite(perFoot) && perFoot > 0 ? perFoot : 0
}

/** Starting price for a board of any length, pro rata from the project's prices. */
export function suggestStockPrice(size: LumberSize, lengthIn: number, project: Project): number {
  return roundTo((seedPricePerFoot(size, project) * lengthIn) / INCHES_PER_FOOT, 2)
}

function sameLength(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.01
}

function isBoardLength(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= MIN_BOARD_LENGTH_IN - 1e-9 &&
    value <= MAX_BOARD_LENGTH_IN + 1e-9
  )
}

/** Why a new stock length cannot be added, or null when it can. */
export function stockLengthError(rows: StockRow[], lengthIn: number): string | null {
  if (!Number.isFinite(lengthIn) || lengthIn <= 0) return 'Enter a length greater than zero.'
  if (!isBoardLength(lengthIn)) return 'That length is outside what a yard sells.'
  if (rows.some((row) => sameLength(row.lengthIn, lengthIn))) return 'That length is already in the list.'
  if (rows.filter((row) => row.custom).length >= MAX_CUSTOM_STOCK_ROWS) {
    return `Up to ${MAX_CUSTOM_STOCK_ROWS} custom lengths per size.`
  }
  return null
}

/** Adds a custom stock length, keeping the rows sorted shortest first. */
export function addStockRow(rows: StockRow[], lengthIn: number, price: number): StockRow[] {
  if (stockLengthError(rows, lengthIn) !== null) return rows
  const row: StockRow = { lengthIn, enabled: true, price: Math.max(0, roundTo(price, 2)), custom: true }
  return [...rows, row].sort((a, b) => a.lengthIn - b.lengthIn)
}

/** Why an offcut cannot be added to the inventory, or null when it can. */
export function inventoryRowError(lengthIn: number, quantity: number): string | null {
  if (!Number.isFinite(lengthIn) || lengthIn <= 0) return 'Enter the length of the board.'
  if (!isBoardLength(lengthIn)) return 'That length is out of range.'
  if (!Number.isInteger(quantity) || quantity < 1) return 'Quantity must be a whole number of at least 1.'
  if (quantity > MAX_INVENTORY_QUANTITY) return `Quantity can be at most ${MAX_INVENTORY_QUANTITY}.`
  return null
}

/** Adds boards on hand, merging with an existing row of the same size and length. */
export function addInventoryRow(rows: InventoryRow[], row: InventoryRow): InventoryRow[] {
  if (inventoryRowError(row.lengthIn, row.quantity) !== null) return rows
  const index = rows.findIndex((r) => r.size === row.size && sameLength(r.lengthIn, row.lengthIn))
  if (index >= 0) {
    return rows.map((r, i) =>
      i === index ? { ...r, quantity: Math.min(MAX_INVENTORY_QUANTITY, r.quantity + row.quantity) } : r,
    )
  }
  if (rows.length >= MAX_INVENTORY_ROWS) return rows
  return [...rows, row]
}

export function defaultStockRows(size: LumberSize, project: Project): StockRow[] {
  const perFoot = seedPricePerFoot(size, project)
  return defaultStockLengthsIn(project.measurementSystem).map((lengthIn) => ({
    lengthIn,
    enabled: true,
    price: roundTo((perFoot * lengthIn) / INCHES_PER_FOOT, 2),
  }))
}

export function defaultCutListSettings(project: Project): CutListSettings {
  const metric = project.measurementSystem === 'metric'
  const stock = {} as Record<LumberSize, StockRow[]>
  for (const size of LUMBER_SIZE_ORDER) stock[size] = defaultStockRows(size, project)
  return {
    kerfIn: metric ? 3 / MM_PER_INCH : DEFAULT_KERF_IN,
    trimIn: 0,
    objective: 'waste',
    minReusableOffcutIn: metric ? 300 / MM_PER_INCH : DEFAULT_MIN_REUSABLE_OFFCUT_IN,
    includeUncounted: true,
    stock,
    inventory: [],
  }
}

function finiteNonNegative(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Merges settings read back from storage onto the project's defaults. Anything
 * missing or malformed falls back to the default, and stock rows are matched by
 * length so a change of measurement system simply starts from fresh defaults.
 */
export function normalizeCutListSettings(stored: unknown, project: Project): CutListSettings {
  const defaults = defaultCutListSettings(project)
  if (!isRecord(stored)) return defaults
  const settings: CutListSettings = {
    kerfIn: finiteNonNegative(stored.kerfIn, defaults.kerfIn),
    trimIn: finiteNonNegative(stored.trimIn, defaults.trimIn),
    objective: stored.objective === 'cost' ? 'cost' : 'waste',
    minReusableOffcutIn: finiteNonNegative(stored.minReusableOffcutIn, defaults.minReusableOffcutIn),
    includeUncounted:
      typeof stored.includeUncounted === 'boolean' ? stored.includeUncounted : defaults.includeUncounted,
    stock: defaults.stock,
    inventory: [],
  }
  if (settings.kerfIn > MAX_KERF_IN) settings.kerfIn = defaults.kerfIn
  if (settings.trimIn > MAX_TRIM_IN) settings.trimIn = defaults.trimIn
  if (settings.minReusableOffcutIn > MAX_REUSABLE_OFFCUT_IN) {
    settings.minReusableOffcutIn = defaults.minReusableOffcutIn
  }
  if (Array.isArray(stored.inventory)) {
    for (const row of stored.inventory as unknown[]) {
      if (!isRecord(row)) continue
      const size = LUMBER_SIZE_ORDER.find((candidate) => candidate === row.size)
      if (!size || typeof row.lengthIn !== 'number' || typeof row.quantity !== 'number') continue
      settings.inventory = addInventoryRow(settings.inventory, {
        size,
        lengthIn: row.lengthIn,
        quantity: Math.floor(row.quantity),
      })
    }
  }
  const storedStock = isRecord(stored.stock) ? stored.stock : {}
  for (const size of LUMBER_SIZE_ORDER) {
    const rows = storedStock[size]
    if (!Array.isArray(rows)) continue
    settings.stock[size] = defaults.stock[size].map((row) => {
      const match = rows.find(
        (candidate: unknown) =>
          isRecord(candidate) &&
          typeof candidate.lengthIn === 'number' &&
          Math.abs(candidate.lengthIn - row.lengthIn) < 0.01,
      )
      if (!isRecord(match)) return row
      return {
        lengthIn: row.lengthIn,
        enabled: typeof match.enabled === 'boolean' ? match.enabled : row.enabled,
        price: finiteNonNegative(match.price, row.price),
      }
    })
    // Lengths the user added. A change of measurement system keeps them: they
    // are stored in inches and simply display in the other unit.
    for (const candidate of rows as unknown[]) {
      if (!isRecord(candidate) || candidate.custom !== true || typeof candidate.lengthIn !== 'number') continue
      const added = addStockRow(
        settings.stock[size],
        candidate.lengthIn,
        finiteNonNegative(candidate.price, suggestStockPrice(size, candidate.lengthIn, project)),
      )
      if (added === settings.stock[size]) continue
      settings.stock[size] = added.map((row) =>
        row.custom && sameLength(row.lengthIn, candidate.lengthIn as number) && candidate.enabled === false
          ? { ...row, enabled: false }
          : row,
      )
    }
  }
  return settings
}

export interface PlannedBoard {
  /** 1-based board number within its lumber size. */
  number: number
  /** 'inventory': an offcut on hand, not part of the order. */
  source: BoardSource
  stockLengthIn: number
  price: number
  cuts: CutPiece[]
  usedIn: number
  kerfLossIn: number
  trimIn: number
  offcutIn: number
  offcutReusable: boolean
}

export interface SizePlan {
  size: LumberSize
  label: string
  pieces: CutPiece[]
  stock: StockLength[]
  result: OptimizeResult
  boards: PlannedBoard[]
  /** Pieces that are on no board (no stock enabled, or too long for any board). */
  unplacedPieces: number
}

export interface ShoppingLine {
  size: LumberSize
  label: string
  stockLengthIn: number
  quantity: number
  unitPrice: number
  total: number
}

export interface NaiveLine {
  label: string
  size: LumberSize
  boards: number
  boardLengthIn: number
  unitPrice: number
  cost: number
}

/** What the estimate implies you would buy, before its waste allowance. */
export interface NaivePlan {
  lines: NaiveLine[]
  boards: number
  purchasedIn: number
  cost: number
  /** Share of the purchased length not accounted for by estimate-counted pieces. */
  wastePercent: number
  /**
   * True for metric projects: the estimator adds wall lengths as entered and
   * divides by a board length in feet, so its board counts are not comparable.
   */
  unitCaveat: boolean
}

export interface PlanTotalsSummary {
  boards: number
  pieces: number
  purchasedIn: number
  usedIn: number
  wasteIn: number
  wastePercent: number
  kerfLossIn: number
  offcutIn: number
  reusableOffcutIn: number
  reusableOffcuts: number
  cost: number
  /** Offcuts on hand the plan cuts from (not bought), and their total length. */
  inventoryBoards: number
  inventoryIn: number
  lowerBoundPurchasedIn: number
  lowerBoundCost: number
  /** How far above the lower bound the plan can be, for the chosen objective. */
  gapPercent: number
  provenOptimal: boolean
}

export interface TicketLine {
  /** Stable within a project: wall, size, role, length and opening. */
  key: string
  size: LumberSize
  sizeLabel: string
  role: PieceRole
  lengthIn: number
  openingName?: string
  quantity: number
  inEstimate: boolean
}

export interface WallTicket {
  wallId: string | null
  wallName: string
  pieces: number
  lines: TicketLine[]
}

export interface CutListPlan {
  sizes: SizePlan[]
  shopping: ShoppingLine[]
  totals: PlanTotalsSummary
  naive: NaivePlan
  reconciliation: Reconciliation
  notes: string[]
  tickets: WallTicket[]
  pieces: CutPiece[]
  hasErrors: boolean
}

const ROLE_ORDER: PieceRole[] = [
  'bottom-plate',
  'top-plate',
  'common-stud',
  'end-stud',
  'corner-stud',
  'additional-stud',
  'king-stud',
  'jack-stud',
  'header',
  'sill',
  'cripple-above',
  'cripple-below',
  'blocking',
]
const ROLE_RANK = new Map<PieceRole, number>(ROLE_ORDER.map((role, index) => [role, index]))
const SIZE_RANK = new Map<LumberSize, number>(LUMBER_SIZE_ORDER.map((size, index) => [size, index]))

function roleRank(role: PieceRole): number {
  return ROLE_RANK.get(role) ?? ROLE_ORDER.length
}

function enabledStock(rows: StockRow[] | undefined): StockLength[] {
  return (rows ?? [])
    .filter((row) => row.enabled && row.lengthIn > 0)
    .map((row) => ({ lengthIn: row.lengthIn, price: row.price }))
}

/** Price of a board of `lengthIn`: the user's stock price when listed, else pro rata. */
function priceForLength(size: LumberSize, lengthIn: number, project: Project, settings: CutListSettings): number {
  const row = (settings.stock[size] ?? []).find((r) => Math.abs(r.lengthIn - lengthIn) < 0.01)
  if (row) return row.price
  return roundTo((seedPricePerFoot(size, project) * lengthIn) / INCHES_PER_FOOT, 2)
}

/**
 * The purchase the estimate implies today: one 8 ft stud per stud, plates and
 * blocking as linear footage divided by the project's board length, headers as
 * linear footage divided by 8 ft boards. No waste allowance is added, so this
 * is the estimate's own best case. Priced with the same stock prices as the
 * optimized plan so the two are comparable.
 */
export function buildNaivePlan(
  project: Project,
  estimate: FramingEstimate,
  settings: CutListSettings,
  countedPieceLengthIn: number,
): NaivePlan {
  const wallSize = getWallLumberSize(project.settings)
  const studLengthIn = DEFAULT_STUD_LENGTH_FT * INCHES_PER_FOOT
  const boardLengthIn = project.settings.boardLength * INCHES_PER_FOOT
  const lines: NaiveLine[] = []
  const push = (label: string, size: LumberSize, boards: number, lengthIn: number) => {
    if (boards <= 0 || lengthIn <= 0) return
    const unitPrice = priceForLength(size, lengthIn, project, settings)
    lines.push({ label, size, boards, boardLengthIn: lengthIn, unitPrice, cost: roundTo(boards * unitPrice, 2) })
  }
  push('Studs', wallSize, estimate.studBreakdown.totalRequired, studLengthIn)
  push('Plates', wallSize, estimate.plateBreakdown.totalBoardsRequired, boardLengthIn)
  push('Blocking', wallSize, estimate.blocking.boardsRequired, boardLengthIn)
  for (const header of estimate.headerBreakdowns) {
    const size = header.size.toLowerCase() as Exclude<LumberSize, 'custom'>
    push(`${header.size} headers`, size, boardPurchaseQty(header.linearFeet, DEFAULT_STUD_LENGTH_FT), studLengthIn)
  }
  const boards = lines.reduce((sum, line) => sum + line.boards, 0)
  const purchasedIn = lines.reduce((sum, line) => sum + line.boards * line.boardLengthIn, 0)
  const cost = roundTo(lines.reduce((sum, line) => sum + line.cost, 0), 2)
  const wastePercent =
    purchasedIn > 0 ? Math.max(0, ((purchasedIn - countedPieceLengthIn) / purchasedIn) * 100) : 0
  return { lines, boards, purchasedIn, cost, wastePercent, unitCaveat: project.measurementSystem === 'metric' }
}

function buildTickets(pieces: CutPiece[], project: Project): WallTicket[] {
  const order: (string | null)[] = project.walls.map((wall) => wall.id)
  order.push(null)
  const byWall = new Map<string | null, CutPiece[]>()
  for (const piece of pieces) {
    const list = byWall.get(piece.wallId)
    if (list) list.push(piece)
    else byWall.set(piece.wallId, [piece])
  }
  const tickets: WallTicket[] = []
  for (const wallId of order) {
    const wallPieces = byWall.get(wallId)
    if (!wallPieces || wallPieces.length === 0) continue
    const lines = new Map<string, TicketLine>()
    for (const piece of wallPieces) {
      const key = `${piece.size}|${piece.role}|${piece.lengthIn.toFixed(4)}|${piece.openingName ?? ''}|${piece.inEstimate}`
      const line = lines.get(key)
      if (line) line.quantity++
      else {
        lines.set(key, {
          key: `${wallId ?? 'project'}|${key}`,
          size: piece.size,
          sizeLabel: getLumberSizeLabel(piece.size, project.settings),
          role: piece.role,
          lengthIn: piece.lengthIn,
          openingName: piece.openingName,
          quantity: 1,
          inEstimate: piece.inEstimate,
        })
      }
    }
    const sorted = Array.from(lines.values()).sort((a, b) => {
      const role = roleRank(a.role) - roleRank(b.role)
      if (role !== 0) return role
      if (a.lengthIn !== b.lengthIn) return b.lengthIn - a.lengthIn
      return (a.openingName ?? '').localeCompare(b.openingName ?? '')
    })
    tickets.push({
      wallId,
      wallName: wallPieces[0].wallName,
      pieces: wallPieces.length,
      lines: sorted,
    })
  }
  return tickets
}

export function buildCutListPlan(
  project: Project,
  estimate: FramingEstimate,
  settings: CutListSettings,
): CutListPlan {
  const wallSize = getWallLumberSize(project.settings)
  const wallStock = enabledStock(settings.stock[wallSize])
  const longestWallStockIn = wallStock.reduce((max, stock) => Math.max(max, stock.lengthIn), 0)
  const maxPlateLengthIn =
    longestWallStockIn - settings.trimIn > 0 ? longestWallStockIn - settings.trimIn : DEFAULT_MAX_PLATE_LENGTH_IN

  const derived = derivePieces(project, { maxPlateLengthIn, includeUncounted: settings.includeUncounted })
  const reconciliation = reconcileWithEstimate(derived.pieces, estimate, project)

  const bySize = new Map<LumberSize, CutPiece[]>()
  for (const piece of derived.pieces) {
    const list = bySize.get(piece.size)
    if (list) list.push(piece)
    else bySize.set(piece.size, [piece])
  }

  const sizes: SizePlan[] = []
  const shopping: ShoppingLine[] = []
  const orderedSizes = Array.from(bySize.keys()).sort(
    (a, b) => (SIZE_RANK.get(a) ?? 0) - (SIZE_RANK.get(b) ?? 0),
  )
  for (const size of orderedSizes) {
    const pieces = bySize.get(size) as CutPiece[]
    const stock = enabledStock(settings.stock[size])
    const byId = new Map<string, CutPiece>(pieces.map((piece) => [piece.id, piece]))
    const result = optimizeCuts(
      pieces.map((piece) => ({ id: piece.id, lengthIn: piece.lengthIn })),
      stock,
      {
        kerfIn: settings.kerfIn,
        trimIn: settings.trimIn,
        objective: settings.objective,
        minReusableOffcutIn: settings.minReusableOffcutIn,
        inventory: settings.inventory
          .filter((row) => row.size === size)
          .map((row) => ({ lengthIn: row.lengthIn, quantity: row.quantity })),
      },
    )
    const label = getLumberSizeLabel(size, project.settings)
    const boards: PlannedBoard[] = result.boards.map((board, index) => ({
      number: index + 1,
      source: board.source,
      stockLengthIn: board.stockLengthIn,
      price: board.price,
      cuts: board.cuts
        .map((cut) => byId.get(cut.id) as CutPiece)
        .sort((a, b) => b.lengthIn - a.lengthIn || roleRank(a.role) - roleRank(b.role)),
      usedIn: board.usedIn,
      kerfLossIn: board.kerfLossIn,
      trimIn: board.trimIn,
      offcutIn: board.offcutIn,
      offcutReusable: board.offcutReusable,
    }))
    const placed = boards.reduce((sum, board) => sum + board.cuts.length, 0)
    sizes.push({ size, label, pieces, stock, result, boards, unplacedPieces: pieces.length - placed })
    for (const entry of result.totals.boardsByLength.slice().sort((a, b) => b.lengthIn - a.lengthIn)) {
      shopping.push({
        size,
        label,
        stockLengthIn: entry.lengthIn,
        quantity: entry.count,
        unitPrice: entry.price,
        total: roundTo(entry.count * entry.price, 2),
      })
    }
  }

  const totals: PlanTotalsSummary = {
    boards: 0,
    pieces: derived.pieces.length,
    purchasedIn: 0,
    usedIn: 0,
    wasteIn: 0,
    wastePercent: 0,
    kerfLossIn: 0,
    offcutIn: 0,
    reusableOffcutIn: 0,
    reusableOffcuts: 0,
    cost: 0,
    inventoryBoards: 0,
    inventoryIn: 0,
    lowerBoundPurchasedIn: 0,
    lowerBoundCost: 0,
    gapPercent: 0,
    provenOptimal: true,
  }
  let hasErrors = false
  for (const plan of sizes) {
    const t = plan.result.totals
    totals.boards += t.boards
    totals.purchasedIn += t.purchasedIn
    totals.usedIn += t.usedIn
    totals.kerfLossIn += t.kerfLossIn
    totals.offcutIn += t.offcutIn
    totals.reusableOffcutIn += t.reusableOffcutIn
    totals.reusableOffcuts += t.reusableOffcuts
    totals.cost += t.cost
    totals.inventoryBoards += t.inventoryBoards
    totals.inventoryIn += t.inventoryIn
    totals.lowerBoundPurchasedIn += plan.result.lowerBound.purchasedIn
    totals.lowerBoundCost += plan.result.lowerBound.cost
    if (!plan.result.provenOptimal) totals.provenOptimal = false
    if (plan.result.errors.length > 0) hasErrors = true
  }
  totals.cost = roundTo(totals.cost, 2)
  totals.lowerBoundCost = roundTo(totals.lowerBoundCost, 2)
  const stockIn = totals.purchasedIn + totals.inventoryIn
  totals.wasteIn = Math.max(0, stockIn - totals.usedIn)
  totals.wastePercent = stockIn > 0 ? (totals.wasteIn / stockIn) * 100 : 0
  const achieved = settings.objective === 'cost' ? totals.cost : totals.purchasedIn
  const bound = settings.objective === 'cost' ? totals.lowerBoundCost : totals.lowerBoundPurchasedIn
  totals.gapPercent = bound > 0 ? Math.max(0, ((achieved - bound) / bound) * 100) : achieved > 0 ? 100 : 0

  const countedLengthIn = derived.pieces.reduce(
    (sum, piece) => (piece.inEstimate ? sum + piece.lengthIn : sum),
    0,
  )

  return {
    sizes,
    shopping,
    totals,
    naive: buildNaivePlan(project, estimate, settings, countedLengthIn),
    reconciliation,
    notes: derived.notes,
    tickets: buildTickets(derived.pieces, project),
    pieces: derived.pieces,
    hasErrors,
  }
}

export interface BoardGroupCut {
  lengthIn: number
  role: PieceRole
  /** True when a wall filter is active and this cut belongs to another wall. */
  dim: boolean
}

export interface BoardGroup {
  key: string
  source: BoardSource
  stockLengthIn: number
  cuts: BoardGroupCut[]
  count: number
  boardNumbers: number[]
  usedIn: number
  kerfLossIn: number
  trimIn: number
  offcutIn: number
  offcutReusable: boolean
}

/**
 * Collapses boards that are cut identically (same stock, same lengths and
 * roles). With `isHighlighted`, cuts that fail the test are marked `dim`, and
 * boards only group together when the same cuts are highlighted.
 */
export function groupBoards(
  boards: PlannedBoard[],
  isHighlighted?: (piece: CutPiece) => boolean,
): BoardGroup[] {
  const groups = new Map<string, BoardGroup>()
  for (const board of boards) {
    const cuts: BoardGroupCut[] = board.cuts.map((cut) => ({
      lengthIn: cut.lengthIn,
      role: cut.role,
      dim: isHighlighted ? !isHighlighted(cut) : false,
    }))
    const key = `${board.source}|${board.stockLengthIn.toFixed(3)}|${cuts
      .map((cut) => `${cut.lengthIn.toFixed(4)}:${cut.role}${cut.dim ? ':d' : ''}`)
      .join(',')}`
    const group = groups.get(key)
    if (group) {
      group.count++
      group.boardNumbers.push(board.number)
    } else {
      groups.set(key, {
        key,
        source: board.source,
        stockLengthIn: board.stockLengthIn,
        cuts,
        count: 1,
        boardNumbers: [board.number],
        usedIn: board.usedIn,
        kerfLossIn: board.kerfLossIn,
        trimIn: board.trimIn,
        offcutIn: board.offcutIn,
        offcutReusable: board.offcutReusable,
      })
    }
  }
  return Array.from(groups.values())
}

export interface CutRun {
  lengthIn: number
  role: PieceRole
  dim: boolean
  count: number
}

/** Run-length summary of a group's cuts: `2 x Stud 7' 7 1/2"`. */
export function summarizeGroupCuts(cuts: BoardGroupCut[]): CutRun[] {
  const runs: CutRun[] = []
  for (const cut of cuts) {
    const last = runs[runs.length - 1]
    if (last && last.role === cut.role && last.dim === cut.dim && Math.abs(last.lengthIn - cut.lengthIn) < 1e-6) {
      last.count++
    } else {
      runs.push({ lengthIn: cut.lengthIn, role: cut.role, dim: cut.dim, count: 1 })
    }
  }
  return runs
}

export interface BarSegment {
  startIn: number
  lengthIn: number
  role: PieceRole
  dim: boolean
}

export interface BarLayout {
  segments: BarSegment[]
  /** Positions of the saw cuts (start of each kerf), in inches from the left. */
  cutLinesIn: number[]
  offcutStartIn: number
  offcutIn: number
  trimStartIn: number
  trimIn: number
}

/** Positions of every cut along a board, to scale, for the diagrams. */
export function layoutBoard(group: BoardGroup, kerfIn: number): BarLayout {
  const usableIn = group.stockLengthIn - group.trimIn
  const segments: BarSegment[] = []
  const cutLinesIn: number[] = []
  let x = 0
  for (const cut of group.cuts) {
    segments.push({ startIn: x, lengthIn: cut.lengthIn, role: cut.role, dim: cut.dim })
    x += cut.lengthIn
    if (x < usableIn - 1e-6) {
      cutLinesIn.push(x)
      x = Math.min(usableIn, x + kerfIn)
    }
  }
  return {
    segments,
    cutLinesIn,
    offcutStartIn: usableIn - group.offcutIn,
    offcutIn: group.offcutIn,
    trimStartIn: usableIn,
    trimIn: group.trimIn,
  }
}

/** Board numbers as compact ranges: `1-12, 15`. */
export function formatBoardNumbers(numbers: number[]): string {
  const sorted = numbers.slice().sort((a, b) => a - b)
  const parts: string[] = []
  let start = sorted[0]
  let previous = sorted[0]
  for (let i = 1; i <= sorted.length; i++) {
    const current = sorted[i]
    if (current === previous + 1) {
      previous = current
      continue
    }
    if (start !== undefined) parts.push(start === previous ? `${start}` : `${start}-${previous}`)
    start = current
    previous = current
  }
  return parts.join(', ')
}

/**
 * Stored settings keep only what differs from the project defaults, so stock
 * prices the user never touched keep following the Material Prices page.
 */
export function diffCutListSettings(settings: CutListSettings, project: Project): Record<string, unknown> {
  const defaults = defaultCutListSettings(project)
  type StoredRow = { lengthIn: number; enabled?: boolean; price?: number; custom?: true }
  const stock: Record<string, StoredRow[]> = {}
  for (const size of LUMBER_SIZE_ORDER) {
    const rows: StoredRow[] = []
    for (const row of settings.stock[size]) {
      if (row.custom) {
        rows.push({ lengthIn: row.lengthIn, enabled: row.enabled, price: row.price, custom: true })
        continue
      }
      const base = defaults.stock[size].find((candidate) => sameLength(candidate.lengthIn, row.lengthIn))
      if (!base) continue
      const changed: StoredRow = { lengthIn: row.lengthIn }
      if (row.enabled !== base.enabled) changed.enabled = row.enabled
      if (row.price !== base.price) changed.price = row.price
      if (changed.enabled !== undefined || changed.price !== undefined) rows.push(changed)
    }
    if (rows.length > 0) stock[size] = rows
  }
  return {
    kerfIn: settings.kerfIn,
    trimIn: settings.trimIn,
    objective: settings.objective,
    minReusableOffcutIn: settings.minReusableOffcutIn,
    includeUncounted: settings.includeUncounted,
    stock,
    inventory: settings.inventory.map((row) => ({ ...row })),
  }
}

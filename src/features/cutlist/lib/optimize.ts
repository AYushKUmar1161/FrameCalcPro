/**
 * One-dimensional cutting-stock solver for a single lumber size.
 *
 * Given the pieces to cut and the stock lengths a yard sells (each with a
 * price), it decides which boards to buy and how to cut each one so that either
 * the wasted length or the total cost is as small as it can find.
 *
 * MODEL
 *   - A board of length L has `L - trim` usable length.
 *   - Every piece is followed by one saw kerf, except that the last piece may
 *     end flush with the board. So pieces fit when
 *         sum(lengths) + (n - 1) * kerf <= L - trim.
 *     Internally each piece is `length + kerf` and each board `usable + kerf`,
 *     which is the same inequality.
 *   - All arithmetic is done in integer ticks of 1/8128 in, a unit in which
 *     both 1/64 in and 1/320 mm are whole numbers, so imperial and metric
 *     lengths are exact (a 3600 mm plate is exactly a 3.6 m board). Piece
 *     lengths and the kerf round up, usable board length rounds down, so a plan
 *     can never over-fill a real board because of floating point.
 *
 * ALGORITHM (deterministic: no randomness, no wall-clock budgets)
 *   1. Baselines. First-Fit-Decreasing and Best-Fit-Decreasing, run once per
 *      stock length as the "preferred" board, each followed by downsizing every
 *      board to the cheapest stock that still holds its cuts.
 *   2. Pattern greedy. Repeatedly take the longest unplaced piece and search
 *      (bounded depth-first subset-sum) for the fill of each stock length that
 *      leaves the least waste per unit bought; apply the best pattern as many
 *      times as the remaining pieces allow.
 *   3. Exact search. For small instances a branch-and-bound over piece-to-board
 *      assignments, seeded with the best plan so far. If it finishes inside its
 *      node budget the plan is proven optimal for the chosen objective.
 *   The best plan found is returned, so the result is never worse than FFD.
 *
 * LOWER BOUND
 *   Every board's price (or length) can be shared out over its pieces in
 *   proportion to their length. A piece can never pay less per inch than in the
 *   fullest board that could contain it, so
 *       sum over pieces of length * (best achievable weight / load)
 *   is a valid lower bound. It is reported alongside the plan so the UI can say
 *   how far from optimal the plan can possibly be.
 */

export type Objective = 'waste' | 'cost'

export interface StockLength {
  lengthIn: number
  /** Price of one board of this length. */
  price: number
}

export interface OptimizePiece {
  id: string
  lengthIn: number
}

export interface OptimizeOptions {
  /** Saw kerf in inches. Default 1/8. */
  kerfIn?: number
  /** End-trim allowance per board in inches. Default 0. */
  trimIn?: number
  objective?: Objective
  /** Offcuts at least this long count as reusable. Default 12 in. */
  minReusableOffcutIn?: number
  /** Run the exact search when there are at most this many pieces. Default 40. */
  exactMaxPieces?: number
  /** Node budget for the exact search. Default 250,000. */
  exactNodeBudget?: number
  /**
   * Boards already on hand (leftover offcuts). They cost nothing and are filled
   * before any stock is bought. The end trim applies to them as well.
   */
  inventory?: InventoryBoard[]
}

export interface InventoryBoard {
  lengthIn: number
  quantity: number
}

export type BoardSource = 'purchased' | 'inventory'

export interface BoardCut {
  id: string
  lengthIn: number
}

export interface StockBoard {
  /** 'inventory' boards are offcuts on hand: price 0, not part of the order. */
  source: BoardSource
  stockLengthIn: number
  price: number
  /** Cuts in the order they come off the board (longest first). */
  cuts: BoardCut[]
  /** Sum of the piece lengths. */
  usedIn: number
  kerfLossIn: number
  trimIn: number
  offcutIn: number
  offcutReusable: boolean
}

export interface BoardsByLength {
  lengthIn: number
  price: number
  count: number
}

export interface PlanTotals {
  /** Boards to buy. Offcuts on hand are counted in `inventoryBoards`. */
  boards: number
  boardsByLength: BoardsByLength[]
  purchasedIn: number
  /** Offcuts on hand that the plan cuts from, and their total length. */
  inventoryBoards: number
  inventoryIn: number
  usedIn: number
  /** purchased + on hand - used: kerf + trim + every offcut. */
  wasteIn: number
  wastePercent: number
  kerfLossIn: number
  trimLossIn: number
  offcutIn: number
  reusableOffcutIn: number
  reusableOffcuts: number
  cost: number
}

export interface PlanBounds {
  boards: number
  purchasedIn: number
  cost: number
}

export type OptimizeError =
  | { kind: 'no-stock' }
  | { kind: 'over-length'; pieces: OptimizePiece[]; maxUsableIn: number }

export type OptimizeMethod = 'none' | 'first-fit' | 'best-fit' | 'pattern' | 'exact'

export interface OptimizeResult {
  boards: StockBoard[]
  totals: PlanTotals
  /** Nothing can beat these numbers; the plan is at or above them. */
  lowerBound: PlanBounds
  /** Plain First-Fit-Decreasing on the longest stock, then downsized. */
  ffdBaseline: PlanBounds
  /** True when the plan is proven optimal for the chosen objective. */
  provenOptimal: boolean
  method: OptimizeMethod
  errors: OptimizeError[]
}

/** 64 * 127: 1/64 in = 127 ticks and 1 mm = 320 ticks, both exact. */
export const TICKS_PER_INCH = 8128
export const DEFAULT_KERF_IN = 0.125
export const DEFAULT_MIN_REUSABLE_OFFCUT_IN = 12

interface Stock {
  lengthIn: number
  price: number
  /** Stock length in ticks (waste weight). */
  lenTicks: number
  /** Price in cents (cost weight). */
  cents: number
  /** Usable ticks + kerf ticks. */
  cap: number
}

/** One board layout, used `count` times. `items` are type indexes, longest first. */
interface Pattern {
  items: number[]
  load: number
  count: number
}

interface Score {
  primary: number
  secondary: number
  boards: number
}

interface Problem {
  stocks: Stock[]
  /** Effective (length + kerf) ticks per distinct length, descending. */
  eff: number[]
  demand: number[]
  objective: Objective
  capMax: number
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y > 0) {
    const t = x % y
    x = y
    y = t
  }
  return x
}

function primaryWeight(stock: Stock, objective: Objective): number {
  return objective === 'cost' ? stock.cents : stock.lenTicks
}

function secondaryWeight(stock: Stock, objective: Objective): number {
  return objective === 'cost' ? stock.lenTicks : stock.cents
}

/** Cheapest stock (by objective, then the other measure, then length) that holds `load`. */
function cheapestStock(stocks: Stock[], load: number, objective: Objective): number {
  let best = -1
  for (let s = 0; s < stocks.length; s++) {
    const stock = stocks[s]
    if (stock.cap < load) continue
    if (best < 0) {
      best = s
      continue
    }
    const current = stocks[best]
    const dp = primaryWeight(stock, objective) - primaryWeight(current, objective)
    if (dp < 0) best = s
    else if (dp === 0) {
      const ds = secondaryWeight(stock, objective) - secondaryWeight(current, objective)
      if (ds < 0 || (ds === 0 && stock.lenTicks < current.lenTicks)) best = s
    }
  }
  return best
}

function scorePatterns(problem: Problem, patterns: Pattern[]): Score {
  let primary = 0
  let secondary = 0
  let boards = 0
  for (const pattern of patterns) {
    const stock = problem.stocks[cheapestStock(problem.stocks, pattern.load, problem.objective)]
    primary += primaryWeight(stock, problem.objective) * pattern.count
    secondary += secondaryWeight(stock, problem.objective) * pattern.count
    boards += pattern.count
  }
  return { primary, secondary, boards }
}

function isBetter(a: Score, b: Score): boolean {
  if (a.primary !== b.primary) return a.primary < b.primary
  if (a.secondary !== b.secondary) return a.secondary < b.secondary
  return a.boards < b.boards
}

interface Bin {
  load: number
  cap: number
  items: number[]
}

function binsToPatterns(bins: Bin[]): Pattern[] {
  return bins.map((bin) => ({ items: bin.items, load: bin.load, count: 1 }))
}

/**
 * First-Fit-Decreasing. New boards open at `preferredCap` (or the longest
 * stock when the piece does not fit the preferred one). Identical pieces are
 * placed in one pass over the boards, which is exactly what piece-by-piece
 * first fit does.
 */
function firstFitDecreasing(problem: Problem, preferredCap: number): Pattern[] {
  const { eff, demand, capMax } = problem
  const bins: Bin[] = []
  for (let j = 0; j < eff.length; j++) {
    const size = eff[j]
    let need = demand[j]
    for (let b = 0; b < bins.length && need > 0; b++) {
      const bin = bins[b]
      const fit = Math.min(need, Math.floor((bin.cap - bin.load) / size))
      for (let k = 0; k < fit; k++) bin.items.push(j)
      bin.load += fit * size
      need -= fit
    }
    while (need > 0) {
      const cap = size <= preferredCap ? preferredCap : capMax
      const fit = Math.min(need, Math.floor(cap / size))
      const items: number[] = new Array<number>(fit).fill(j)
      bins.push({ load: fit * size, cap, items })
      need -= fit
    }
  }
  return binsToPatterns(bins)
}

/** Best-Fit-Decreasing: each piece goes to the board it fills most tightly. */
function bestFitDecreasing(problem: Problem, preferredCap: number): Pattern[] {
  const { eff, demand, capMax } = problem
  const bins: Bin[] = []
  for (let j = 0; j < eff.length; j++) {
    const size = eff[j]
    for (let copy = 0; copy < demand[j]; copy++) {
      let best = -1
      let bestSlack = Number.POSITIVE_INFINITY
      for (let b = 0; b < bins.length; b++) {
        const slack = bins[b].cap - bins[b].load - size
        if (slack >= 0 && slack < bestSlack) {
          bestSlack = slack
          best = b
          if (slack === 0) break
        }
      }
      if (best >= 0) {
        bins[best].items.push(j)
        bins[best].load += size
      } else {
        bins.push({ load: size, cap: size <= preferredCap ? preferredCap : capMax, items: [j] })
      }
    }
  }
  return binsToPatterns(bins)
}

interface FillResult {
  load: number
  counts: number[]
  /** False when the node budget ran out before the search finished. */
  exact: boolean
}

/**
 * Bounded subset-sum: the multiset of pieces (at most `avail[j]` of type j)
 * with the largest total that fits in `cap`. Depth-first, longest first.
 */
function maxFill(eff: number[], avail: number[], cap: number, budget: number): FillResult {
  const m = eff.length
  const suffix: number[] = new Array<number>(m + 1).fill(0)
  for (let j = m - 1; j >= 0; j--) suffix[j] = suffix[j + 1] + eff[j] * avail[j]
  const current: number[] = new Array<number>(m).fill(0)
  let best = 0
  let bestCounts: number[] = current.slice()
  let nodes = 0
  let stop = false

  const visit = (start: number, filled: number): void => {
    nodes++
    if (filled > best) {
      best = filled
      bestCounts = current.slice()
      if (best === cap) {
        stop = true
        return
      }
    }
    if (nodes > budget) {
      stop = true
      return
    }
    // Skip types that cannot fit at all; nothing to branch on there.
    let j = start
    const room = cap - filled
    while (j < m && (avail[j] === 0 || eff[j] > room)) j++
    if (j >= m) return
    if (filled + suffix[j] <= best) return
    const maxCount = Math.min(avail[j], Math.floor(room / eff[j]))
    for (let count = maxCount; count >= 0 && !stop; count--) {
      current[j] = count
      visit(j + 1, filled + count * eff[j])
    }
    current[j] = 0
  }

  visit(0, 0)
  return { load: best, counts: bestCounts, exact: nodes <= budget || best === cap }
}

/**
 * Pattern greedy: build one good board at a time around the longest remaining
 * piece and reuse the layout while the remaining pieces allow.
 */
function patternGreedy(problem: Problem, fillBudget: number): Pattern[] {
  const { eff, stocks, objective } = problem
  const remaining = problem.demand.slice()
  const patterns: Pattern[] = []
  let lead = 0
  for (;;) {
    while (lead < eff.length && remaining[lead] === 0) lead++
    if (lead >= eff.length) break

    let bestCounts: number[] | null = null
    let bestLoad = 0
    let bestWeight = 0
    remaining[lead]--
    for (const stock of stocks) {
      if (stock.cap < eff[lead]) continue
      const fill = maxFill(eff, remaining, stock.cap - eff[lead], fillBudget)
      const load = fill.load + eff[lead]
      const weight = primaryWeight(stock, objective)
      // Lowest weight per unit placed wins; ties go to the fuller board.
      const better =
        bestCounts === null ||
        weight * bestLoad < bestWeight * load ||
        (weight * bestLoad === bestWeight * load && load > bestLoad)
      if (better) {
        bestCounts = fill.counts
        bestLoad = load
        bestWeight = weight
      }
    }
    remaining[lead]++
    if (bestCounts === null) break // cannot happen: over-length pieces are removed first

    const counts = bestCounts.slice()
    counts[lead]++
    let repeat = Number.POSITIVE_INFINITY
    const items: number[] = []
    for (let j = 0; j < counts.length; j++) {
      if (counts[j] === 0) continue
      repeat = Math.min(repeat, Math.floor(remaining[j] / counts[j]))
      for (let k = 0; k < counts[j]; k++) items.push(j)
    }
    for (let j = 0; j < counts.length; j++) remaining[j] -= counts[j] * repeat
    patterns.push({ items, load: bestLoad, count: repeat })
  }
  return patterns
}

interface ExactOutcome {
  patterns: Pattern[] | null
  finished: boolean
}

/**
 * Branch-and-bound over piece-to-board assignments. A board's weight is the
 * cheapest stock that holds its load, so mixed stock lengths are handled
 * exactly. Boards with equal load are interchangeable, so only the first of
 * each load is tried. Returns a plan only when it beats `incumbent`.
 */
function exactSearch(
  problem: Problem,
  incumbent: number,
  globalLowerBound: number,
  nodeBudget: number,
): ExactOutcome {
  const { stocks, eff, demand, objective, capMax } = problem
  const items: number[] = []
  for (let j = 0; j < eff.length; j++) for (let k = 0; k < demand[j]; k++) items.push(j)
  const n = items.length
  const suffix: number[] = new Array<number>(n + 1).fill(0)
  for (let i = n - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + eff[items[i]]

  // weightOf(load): cheapest stock weight that holds the load.
  const byCap = stocks.slice().sort((a, b) => a.cap - b.cap)
  const minFrom: number[] = new Array<number>(byCap.length).fill(0)
  for (let s = byCap.length - 1; s >= 0; s--) {
    const w = primaryWeight(byCap[s], objective)
    minFrom[s] = s === byCap.length - 1 ? w : Math.min(w, minFrom[s + 1])
  }
  const weightOf = (load: number): number => {
    for (let s = 0; s < byCap.length; s++) if (byCap[s].cap >= load) return minFrom[s]
    return Number.POSITIVE_INFINITY
  }
  let ratio = Number.POSITIVE_INFINITY
  for (const stock of stocks) ratio = Math.min(ratio, primaryWeight(stock, objective) / stock.cap)

  const loads: number[] = []
  const assignment: number[] = new Array<number>(n).fill(-1)
  let best = incumbent
  const found: { assignment: number[] | null } = { assignment: null }
  let nodes = 0
  let aborted = false
  let done = false

  const visit = (i: number, sumWeight: number, freeSpace: number): void => {
    if (done || aborted) return
    nodes++
    if (nodes > nodeBudget) {
      aborted = true
      return
    }
    if (i === n) {
      if (sumWeight < best) {
        best = sumWeight
        found.assignment = assignment.slice()
        if (best <= globalLowerBound) done = true
      }
      return
    }
    // Existing boards never get cheaper; pieces that cannot fit in their free
    // space need new boards at no better than the best weight-per-tick.
    const overflow = suffix[i] - freeSpace
    const bound = sumWeight + (overflow > 0 ? Math.ceil(overflow * ratio * (1 - 1e-9) - 1e-6) : 0)
    if (bound >= best) return

    const size = eff[items[i]]
    for (let b = 0; b < loads.length; b++) {
      const load = loads[b]
      if (load + size > capMax) continue
      let duplicate = false
      for (let p = 0; p < b; p++) {
        if (loads[p] === load) {
          duplicate = true
          break
        }
      }
      if (duplicate) continue
      loads[b] = load + size
      assignment[i] = b
      visit(i + 1, sumWeight - weightOf(load) + weightOf(load + size), freeSpace - size)
      loads[b] = load
      if (done || aborted) return
    }
    loads.push(size)
    assignment[i] = loads.length - 1
    visit(i + 1, sumWeight + weightOf(size), freeSpace + capMax - size)
    loads.pop()
    assignment[i] = -1
  }

  visit(0, 0, 0)

  let patterns: Pattern[] | null = null
  if (found.assignment !== null) {
    const bins: Bin[] = []
    for (let i = 0; i < n; i++) {
      const b = found.assignment[i]
      while (bins.length <= b) bins.push({ load: 0, cap: capMax, items: [] })
      bins[b].items.push(items[i])
      bins[b].load += eff[items[i]]
    }
    patterns = binsToPatterns(bins)
  }
  return { patterns, finished: !aborted }
}

interface RawBounds {
  lenTicks: number
  cents: number
  boards: number
}

/**
 * Lower bounds on purchased length and on cost (see the file header). When a
 * fill search runs out of budget the bound falls back to a perfectly full
 * board for that case, which keeps it valid.
 */
function lowerBounds(problem: Problem): RawBounds {
  const { stocks, eff, demand, capMax } = problem
  const m = eff.length
  if (m === 0) return { lenTicks: 0, cents: 0, boards: 0 }
  const budget = Math.max(50, Math.min(20000, Math.floor(400000 / (m * stocks.length))))
  let lenBound = 0
  let centsBound = 0
  let total = 0
  const avail = demand.slice()
  for (let j = 0; j < m; j++) {
    total += eff[j] * demand[j]
    let lenRatio = Number.POSITIVE_INFINITY
    let centsRatio = Number.POSITIVE_INFINITY
    avail[j]--
    for (const stock of stocks) {
      if (stock.cap < eff[j]) continue
      const fill = maxFill(eff, avail, stock.cap - eff[j], budget)
      const load = fill.exact ? fill.load + eff[j] : stock.cap
      lenRatio = Math.min(lenRatio, stock.lenTicks / load)
      centsRatio = Math.min(centsRatio, stock.cents / load)
    }
    avail[j]++
    lenBound += eff[j] * demand[j] * lenRatio
    centsBound += eff[j] * demand[j] * centsRatio
  }
  let lenGcd = 0
  let centsGcd = 0
  for (const stock of stocks) {
    lenGcd = gcd(lenGcd, stock.lenTicks)
    centsGcd = gcd(centsGcd, stock.cents)
  }
  const roundUp = (value: number, step: number): number => {
    // Shave a hair off first so float noise can never round the bound up.
    const whole = Math.ceil(value * (1 - 1e-9) - 1e-6)
    return step > 1 ? Math.ceil(whole / step) * step : whole
  }
  return {
    lenTicks: roundUp(lenBound, lenGcd),
    cents: roundUp(centsBound, centsGcd),
    boards: Math.ceil(total / capMax),
  }
}

function emptyTotals(): PlanTotals {
  return {
    boards: 0,
    boardsByLength: [],
    purchasedIn: 0,
    inventoryBoards: 0,
    inventoryIn: 0,
    usedIn: 0,
    wasteIn: 0,
    wastePercent: 0,
    kerfLossIn: 0,
    trimLossIn: 0,
    offcutIn: 0,
    reusableOffcutIn: 0,
    reusableOffcuts: 0,
    cost: 0,
  }
}

export function summarizeBoards(boards: StockBoard[]): PlanTotals {
  const totals = emptyTotals()
  const byLength = new Map<number, BoardsByLength>()
  for (const board of boards) {
    totals.usedIn += board.usedIn
    totals.kerfLossIn += board.kerfLossIn
    totals.trimLossIn += board.trimIn
    totals.offcutIn += board.offcutIn
    if (board.offcutReusable) {
      totals.reusableOffcutIn += board.offcutIn
      totals.reusableOffcuts++
    }
    if (board.source === 'inventory') {
      totals.inventoryBoards++
      totals.inventoryIn += board.stockLengthIn
      continue
    }
    totals.boards++
    totals.purchasedIn += board.stockLengthIn
    totals.cost += board.price
    const entry = byLength.get(board.stockLengthIn)
    if (entry) entry.count++
    else byLength.set(board.stockLengthIn, { lengthIn: board.stockLengthIn, price: board.price, count: 1 })
  }
  totals.cost = Math.round(totals.cost * 100) / 100
  const stockIn = totals.purchasedIn + totals.inventoryIn
  totals.wasteIn = Math.max(0, stockIn - totals.usedIn)
  totals.wastePercent = stockIn > 0 ? (totals.wasteIn / stockIn) * 100 : 0
  totals.boardsByLength = Array.from(byLength.values()).sort((a, b) => a.lengthIn - b.lengthIn)
  return totals
}

/** Usable stock, shortest first, one entry per length (cheapest price wins). */
function usableStocks(stockLengths: StockLength[], trimIn: number, kerfTicks: number): Stock[] {
  const stockByLength = new Map<number, Stock>()
  for (const entry of stockLengths) {
    if (!Number.isFinite(entry.lengthIn) || !Number.isFinite(entry.price)) continue
    const usableTicks = Math.floor((entry.lengthIn - trimIn) * TICKS_PER_INCH + 1e-6)
    if (usableTicks <= 0) continue
    const lenTicks = Math.round(entry.lengthIn * TICKS_PER_INCH)
    const price = Math.max(0, entry.price)
    const stock: Stock = {
      lengthIn: entry.lengthIn,
      price,
      lenTicks,
      cents: Math.round(price * 100),
      cap: usableTicks + kerfTicks,
    }
    const existing = stockByLength.get(lenTicks)
    if (!existing || stock.cents < existing.cents) stockByLength.set(lenTicks, stock)
  }
  return Array.from(stockByLength.values()).sort((a, b) => a.lenTicks - b.lenTicks)
}

function pieceTicks(lengthIn: number): number {
  return Math.ceil(lengthIn * TICKS_PER_INCH - 1e-6)
}

/** The plan when every board has to be bought. */
function optimizePurchased(
  pieces: OptimizePiece[],
  stockLengths: StockLength[],
  options: OptimizeOptions = {},
): OptimizeResult {
  const kerfIn = Math.max(0, options.kerfIn ?? DEFAULT_KERF_IN)
  const trimIn = Math.max(0, options.trimIn ?? 0)
  const objective: Objective = options.objective ?? 'waste'
  const minReusable = Math.max(0, options.minReusableOffcutIn ?? DEFAULT_MIN_REUSABLE_OFFCUT_IN)
  const exactMaxPieces = options.exactMaxPieces ?? 40
  const exactNodeBudget = options.exactNodeBudget ?? 250000
  const kerfTicks = Math.ceil(kerfIn * TICKS_PER_INCH - 1e-6)

  const result: OptimizeResult = {
    boards: [],
    totals: emptyTotals(),
    lowerBound: { boards: 0, purchasedIn: 0, cost: 0 },
    ffdBaseline: { boards: 0, purchasedIn: 0, cost: 0 },
    provenOptimal: true,
    method: 'none',
    errors: [],
  }

  const stocks = usableStocks(stockLengths, trimIn, kerfTicks)

  const valid = pieces.filter((piece) => Number.isFinite(piece.lengthIn) && piece.lengthIn > 0)
  if (valid.length === 0) return result
  if (stocks.length === 0) {
    result.errors.push({ kind: 'no-stock' })
    result.provenOptimal = false
    return result
  }

  let capMax = 0
  for (const stock of stocks) capMax = Math.max(capMax, stock.cap)

  // Group pieces by tick length; over-length pieces are reported, not dropped.
  const queues = new Map<number, OptimizePiece[]>()
  const overLength: OptimizePiece[] = []
  for (const piece of valid) {
    const ticks = pieceTicks(piece.lengthIn)
    if (ticks + kerfTicks > capMax) {
      overLength.push(piece)
      continue
    }
    const queue = queues.get(ticks)
    if (queue) queue.push(piece)
    else queues.set(ticks, [piece])
  }
  if (overLength.length > 0) {
    result.errors.push({
      kind: 'over-length',
      pieces: overLength,
      maxUsableIn: (capMax - kerfTicks) / TICKS_PER_INCH,
    })
    result.provenOptimal = false
  }
  const lengths = Array.from(queues.keys()).sort((a, b) => b - a)
  if (lengths.length === 0) return result

  const problem: Problem = {
    stocks,
    eff: lengths.map((ticks) => ticks + kerfTicks),
    demand: lengths.map((ticks) => (queues.get(ticks) as OptimizePiece[]).length),
    objective,
    capMax,
  }
  const pieceCount = problem.demand.reduce((sum, d) => sum + d, 0)

  // 1. Baselines.
  const baseline = firstFitDecreasing(problem, capMax)
  const baselineScore = scorePatterns(problem, baseline)
  let bestPatterns = baseline
  let bestScore = baselineScore
  let method: OptimizeMethod = 'first-fit'
  const consider = (patterns: Pattern[], name: OptimizeMethod): void => {
    const score = scorePatterns(problem, patterns)
    if (isBetter(score, bestScore)) {
      bestPatterns = patterns
      bestScore = score
      method = name
    }
  }
  for (const stock of stocks) {
    if (stock.cap !== capMax) consider(firstFitDecreasing(problem, stock.cap), 'first-fit')
    consider(bestFitDecreasing(problem, stock.cap), 'best-fit')
  }

  // 2. Pattern greedy.
  // The fill search gets a smaller budget when there are very many distinct
  // lengths, so adversarial inputs stay fast; real framing has a few dozen.
  const fillBudget = Math.max(
    200,
    Math.min(4000, Math.floor(6000000 / (stocks.length * Math.max(lengths.length, 50)))),
  )
  consider(patternGreedy(problem, fillBudget), 'pattern')

  // 3. Bounds and exact search.
  const bounds = lowerBounds(problem)
  const primaryBound = objective === 'cost' ? bounds.cents : bounds.lenTicks
  let proven = bestScore.primary <= primaryBound
  if (!proven && pieceCount <= exactMaxPieces) {
    const outcome = exactSearch(problem, bestScore.primary, primaryBound, exactNodeBudget)
    if (outcome.patterns) consider(outcome.patterns, 'exact')
    proven = outcome.finished || bestScore.primary <= primaryBound
  }

  // Materialise boards: longest stock first, then by layout, so the plan and
  // the piece-to-board assignment are stable.
  interface Layout {
    stock: Stock
    items: number[]
    count: number
  }
  const layouts: Layout[] = bestPatterns.map((pattern) => ({
    stock: stocks[cheapestStock(stocks, pattern.load, objective)],
    items: pattern.items.slice().sort((a, b) => a - b),
    count: pattern.count,
  }))
  layouts.sort((a, b) => {
    if (a.stock.lenTicks !== b.stock.lenTicks) return b.stock.lenTicks - a.stock.lenTicks
    const shared = Math.min(a.items.length, b.items.length)
    for (let i = 0; i < shared; i++) if (a.items[i] !== b.items[i]) return a.items[i] - b.items[i]
    return b.items.length - a.items.length
  })

  const cursors: number[] = new Array<number>(lengths.length).fill(0)
  for (const layout of layouts) {
    for (let copy = 0; copy < layout.count; copy++) {
      const cuts: BoardCut[] = layout.items.map((j) => {
        const piece = (queues.get(lengths[j]) as OptimizePiece[])[cursors[j]++]
        return { id: piece.id, lengthIn: piece.lengthIn }
      })
      const usedIn = cuts.reduce((sum, cut) => sum + cut.lengthIn, 0)
      const usableIn = layout.stock.lengthIn - trimIn
      const offcutRaw = usableIn - usedIn - cuts.length * kerfIn
      const offcutIn = offcutRaw > 1e-9 ? offcutRaw : 0
      result.boards.push({
        source: 'purchased',
        stockLengthIn: layout.stock.lengthIn,
        price: layout.stock.price,
        cuts,
        usedIn,
        kerfLossIn: Math.max(0, usableIn - usedIn - offcutIn),
        trimIn,
        offcutIn,
        offcutReusable: offcutIn > 0 && offcutIn >= minReusable,
      })
    }
  }

  result.totals = summarizeBoards(result.boards)
  result.lowerBound = {
    boards: bounds.boards,
    purchasedIn: bounds.lenTicks / TICKS_PER_INCH,
    cost: bounds.cents / 100,
  }
  const baselinePurchased = objective === 'cost' ? baselineScore.secondary : baselineScore.primary
  const baselineCents = objective === 'cost' ? baselineScore.primary : baselineScore.secondary
  result.ffdBaseline = {
    boards: baselineScore.boards,
    purchasedIn: baselinePurchased / TICKS_PER_INCH,
    cost: baselineCents / 100,
  }
  result.provenOptimal = proven && overLength.length === 0
  result.method = method
  return result
}

interface InventorySlot {
  lengthIn: number
  /** Usable ticks + kerf ticks, the same convention as `Stock.cap`. */
  cap: number
  left: number
}

/** Valid inventory, one slot per distinct length, shortest first. */
function inventorySlots(inventory: InventoryBoard[] | undefined, trimIn: number, kerfTicks: number): InventorySlot[] {
  const byLength = new Map<number, InventorySlot>()
  for (const entry of inventory ?? []) {
    if (!Number.isFinite(entry.lengthIn) || !Number.isFinite(entry.quantity)) continue
    const quantity = Math.floor(entry.quantity)
    const usableTicks = Math.floor((entry.lengthIn - trimIn) * TICKS_PER_INCH + 1e-6)
    if (quantity <= 0 || usableTicks <= 0) continue
    const key = Math.round(entry.lengthIn * TICKS_PER_INCH)
    const slot = byLength.get(key)
    if (slot) slot.left += quantity
    else byLength.set(key, { lengthIn: entry.lengthIn, cap: usableTicks + kerfTicks, left: quantity })
  }
  return Array.from(byLength.values()).sort((a, b) => a.cap - b.cap)
}

interface Candidate {
  inventoryBoards: StockBoard[]
  purchased: OptimizeResult
}

function placedCount(candidate: Candidate): number {
  let count = 0
  for (const board of candidate.inventoryBoards) count += board.cuts.length
  for (const board of candidate.purchased.boards) count += board.cuts.length
  return count
}

/**
 * Cutting plan for one lumber size.
 *
 * With `options.inventory`, boards on hand are used first and at zero cost:
 *   A. Fill the inventory boards as tightly as possible (pieces too long for
 *      any stock length go first, then best-fit patterns), then plan the rest
 *      from purchased stock.
 *   B. Take the plan without inventory and move whole boards onto inventory
 *      boards that can hold them.
 * The better of the two is returned. B only ever removes purchased boards, so
 * the order is never larger or dearer than it would be without inventory.
 */
export function optimizeCuts(
  pieces: OptimizePiece[],
  stockLengths: StockLength[],
  options: OptimizeOptions = {},
): OptimizeResult {
  const base = optimizePurchased(pieces, stockLengths, options)
  const kerfIn = Math.max(0, options.kerfIn ?? DEFAULT_KERF_IN)
  const trimIn = Math.max(0, options.trimIn ?? 0)
  const objective: Objective = options.objective ?? 'waste'
  const minReusable = Math.max(0, options.minReusableOffcutIn ?? DEFAULT_MIN_REUSABLE_OFFCUT_IN)
  const kerfTicks = Math.ceil(kerfIn * TICKS_PER_INCH - 1e-6)

  const slots = inventorySlots(options.inventory, trimIn, kerfTicks)
  const valid = pieces.filter((piece) => Number.isFinite(piece.lengthIn) && piece.lengthIn > 0)
  if (slots.length === 0 || valid.length === 0) return base

  // Distinct piece lengths, longest first, each with its queue of pieces.
  const queues = new Map<number, OptimizePiece[]>()
  for (const piece of valid) {
    const ticks = pieceTicks(piece.lengthIn)
    const queue = queues.get(ticks)
    if (queue) queue.push(piece)
    else queues.set(ticks, [piece])
  }
  const lengths = Array.from(queues.keys()).sort((a, b) => b - a)
  const eff = lengths.map((ticks) => ticks + kerfTicks)
  const largestSlot = slots[slots.length - 1].cap
  if (eff[eff.length - 1] > largestSlot) return base // nothing fits on any board on hand

  const stocks = usableStocks(stockLengths, trimIn, kerfTicks)
  let capMax = 0
  for (const stock of stocks) capMax = Math.max(capMax, stock.cap)

  const makeBoard = (lengthIn: number, cuts: BoardCut[]): StockBoard => {
    const usedIn = cuts.reduce((sum, cut) => sum + cut.lengthIn, 0)
    const usableIn = lengthIn - trimIn
    const offcutRaw = usableIn - usedIn - cuts.length * kerfIn
    const offcutIn = offcutRaw > 1e-9 ? offcutRaw : 0
    return {
      source: 'inventory',
      stockLengthIn: lengthIn,
      price: 0,
      cuts,
      usedIn,
      kerfLossIn: Math.max(0, usableIn - usedIn - offcutIn),
      trimIn,
      offcutIn,
      offcutReusable: offcutIn > 0 && offcutIn >= minReusable,
    }
  }

  // Candidate A: inventory first, then buy for what is left.
  const candidateA = ((): Candidate => {
    const free = slots.map((slot) => ({ ...slot }))
    const avail = lengths.map((ticks) => (queues.get(ticks) as OptimizePiece[]).length)
    const cursors: number[] = new Array<number>(lengths.length).fill(0)
    const boards: StockBoard[] = []
    const fillBudget = 4000
    const apply = (slot: InventorySlot, counts: number[], times: number): void => {
      for (let copy = 0; copy < times; copy++) {
        const cuts: BoardCut[] = []
        for (let j = 0; j < counts.length; j++) {
          for (let k = 0; k < counts[j]; k++) {
            const piece = (queues.get(lengths[j]) as OptimizePiece[])[cursors[j]++]
            cuts.push({ id: piece.id, lengthIn: piece.lengthIn })
          }
        }
        boards.push(makeBoard(slot.lengthIn, cuts))
      }
      for (let j = 0; j < counts.length; j++) avail[j] -= counts[j] * times
      slot.left -= times
    }
    const repeats = (slot: InventorySlot, counts: number[]): number => {
      let times = slot.left
      for (let j = 0; j < counts.length; j++) {
        if (counts[j] > 0) times = Math.min(times, Math.floor(avail[j] / counts[j]))
      }
      return Math.max(1, times)
    }

    // Pieces no purchasable board can hold: the shortest board on hand that fits.
    for (let j = 0; j < eff.length && eff[j] > capMax; j++) {
      while (avail[j] > 0) {
        const slot = free.find((candidate) => candidate.left > 0 && candidate.cap >= eff[j])
        if (!slot) break
        avail[j]--
        const fill = maxFill(eff, avail, slot.cap - eff[j], fillBudget)
        avail[j]++
        const counts = fill.counts.slice()
        counts[j]++
        apply(slot, counts, 1)
      }
    }
    // Then the tightest fill of any remaining board, repeated while it lasts.
    for (;;) {
      let bestSlot: InventorySlot | null = null
      let bestCounts: number[] = []
      let bestSlack = Number.POSITIVE_INFINITY
      for (const slot of free) {
        if (slot.left <= 0) continue
        const fill = maxFill(eff, avail, slot.cap, fillBudget)
        if (fill.load <= 0) continue
        const slack = slot.cap - fill.load
        if (slack < bestSlack) {
          bestSlot = slot
          bestCounts = fill.counts
          bestSlack = slack
        }
      }
      if (!bestSlot) break
      apply(bestSlot, bestCounts, repeats(bestSlot, bestCounts))
    }

    const remaining: OptimizePiece[] = []
    for (let j = 0; j < lengths.length; j++) {
      remaining.push(...(queues.get(lengths[j]) as OptimizePiece[]).slice(cursors[j]))
    }
    return { inventoryBoards: boards, purchased: optimizePurchased(remaining, stockLengths, options) }
  })()

  // Candidate B: the plan without inventory, whole boards moved onto boards on hand.
  const candidateB = ((): Candidate => {
    const free = slots.map((slot) => ({ ...slot }))
    const weight = (board: StockBoard): number => (objective === 'cost' ? board.price : board.stockLengthIn)
    const order = base.boards
      .map((board, index) => ({ board, index }))
      .sort((a, b) => weight(b.board) - weight(a.board) || a.index - b.index)
    const moved = new Set<number>()
    const boards: StockBoard[] = []
    for (const { board, index } of order) {
      let load = 0
      for (const cut of board.cuts) load += pieceTicks(cut.lengthIn) + kerfTicks
      const slot = free.find((candidate) => candidate.left > 0 && candidate.cap >= load)
      if (!slot) continue
      slot.left--
      moved.add(index)
      boards.push(makeBoard(slot.lengthIn, board.cuts))
    }
    const kept = base.boards.filter((_, index) => !moved.has(index))
    return { inventoryBoards: boards, purchased: { ...base, boards: kept, totals: summarizeBoards(kept) } }
  })()

  const primary = (c: Candidate): number =>
    objective === 'cost' ? Math.round(c.purchased.totals.cost * 100) : c.purchased.totals.purchasedIn
  const secondary = (c: Candidate): number =>
    objective === 'cost' ? c.purchased.totals.purchasedIn : Math.round(c.purchased.totals.cost * 100)
  const aWins = ((): boolean => {
    const placed = placedCount(candidateA) - placedCount(candidateB)
    if (placed !== 0) return placed > 0
    if (Math.abs(primary(candidateA) - primary(candidateB)) > 1e-6) return primary(candidateA) < primary(candidateB)
    if (Math.abs(secondary(candidateA) - secondary(candidateB)) > 1e-6) {
      return secondary(candidateA) < secondary(candidateB)
    }
    return candidateA.purchased.totals.boards <= candidateB.purchased.totals.boards
  })()
  const chosen = aWins ? candidateA : candidateB
  const boards = [...chosen.inventoryBoards, ...chosen.purchased.boards]
  const totals = summarizeBoards(boards)

  // Lower bound: whatever does not fit on the boards on hand must be bought,
  // at no better than the best price (or length) per usable tick.
  let placedTicks = 0
  for (const board of boards) for (const cut of board.cuts) placedTicks += pieceTicks(cut.lengthIn) + kerfTicks
  let inventoryCap = 0
  for (const slot of slots) inventoryCap += slot.cap * slot.left
  const mustBuy = Math.max(0, placedTicks - inventoryCap)
  let lenRatio = 0
  let centsRatio = 0
  if (stocks.length > 0) {
    lenRatio = Number.POSITIVE_INFINITY
    centsRatio = Number.POSITIVE_INFINITY
    for (const stock of stocks) {
      lenRatio = Math.min(lenRatio, stock.lenTicks / stock.cap)
      centsRatio = Math.min(centsRatio, stock.cents / stock.cap)
    }
  }
  const shave = (value: number): number => Math.max(0, Math.ceil(value * (1 - 1e-9) - 1e-6))
  const lowerBound: PlanBounds = {
    boards: capMax > 0 ? Math.ceil(mustBuy / capMax) : 0,
    purchasedIn: shave(mustBuy * lenRatio) / TICKS_PER_INCH,
    cost: shave(mustBuy * centsRatio) / 100,
  }
  const errors = chosen.purchased.errors
  const achieved = objective === 'cost' ? totals.cost : totals.purchasedIn
  const bound = objective === 'cost' ? lowerBound.cost : lowerBound.purchasedIn
  return {
    boards,
    totals,
    lowerBound,
    ffdBaseline: base.ffdBaseline,
    provenOptimal: errors.length === 0 && achieved <= bound + 1e-9,
    method: chosen.purchased.method,
    errors,
  }
}

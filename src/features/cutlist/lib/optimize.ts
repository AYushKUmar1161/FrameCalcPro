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
}

export interface BoardCut {
  id: string
  lengthIn: number
}

export interface StockBoard {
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
  boards: number
  boardsByLength: BoardsByLength[]
  purchasedIn: number
  usedIn: number
  /** purchased - used: kerf + trim + every offcut. */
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
    totals.boards++
    totals.purchasedIn += board.stockLengthIn
    totals.usedIn += board.usedIn
    totals.kerfLossIn += board.kerfLossIn
    totals.trimLossIn += board.trimIn
    totals.offcutIn += board.offcutIn
    if (board.offcutReusable) {
      totals.reusableOffcutIn += board.offcutIn
      totals.reusableOffcuts++
    }
    totals.cost += board.price
    const entry = byLength.get(board.stockLengthIn)
    if (entry) entry.count++
    else byLength.set(board.stockLengthIn, { lengthIn: board.stockLengthIn, price: board.price, count: 1 })
  }
  totals.cost = Math.round(totals.cost * 100) / 100
  totals.wasteIn = Math.max(0, totals.purchasedIn - totals.usedIn)
  totals.wastePercent = totals.purchasedIn > 0 ? (totals.wasteIn / totals.purchasedIn) * 100 : 0
  totals.boardsByLength = Array.from(byLength.values()).sort((a, b) => a.lengthIn - b.lengthIn)
  return totals
}

export function optimizeCuts(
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

  // Usable stock, shortest first, one entry per length (cheapest price wins).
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
  const stocks = Array.from(stockByLength.values()).sort((a, b) => a.lenTicks - b.lenTicks)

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
    const ticks = Math.ceil(piece.lengthIn * TICKS_PER_INCH - 1e-6)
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

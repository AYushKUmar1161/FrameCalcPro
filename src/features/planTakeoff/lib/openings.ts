export interface PlacedSpan {
  centerIn: number
  widthIn: number
}

export interface ResolveOpeningInput {
  wallLengthIn: number
  widthIn: number
  /** Where the user wants the centre, measured from the wall's start. */
  desiredCenterIn: number
  /** Other openings already on the same wall. */
  others: readonly PlacedSpan[]
  /** Minimum gap kept to the wall ends and to other openings. */
  clearanceIn?: number
}

const EPSILON = 1e-6

/**
 * Returns the valid centre position closest to the desired one, so that the
 * opening stays inside the wall and does not overlap another opening. Returns
 * null when the opening cannot fit anywhere on the wall.
 */
export function resolveOpeningCenter(input: ResolveOpeningInput): number | null {
  const { wallLengthIn, widthIn, desiredCenterIn, others } = input
  const clearance = Math.max(0, input.clearanceIn ?? 0)
  if (!(widthIn > 0) || !(wallLengthIn > 0)) return null

  const lo = widthIn / 2 + clearance
  const hi = wallLengthIn - widthIn / 2 - clearance
  if (lo > hi + EPSILON) return null

  const blocked = others.map((other) => {
    const reach = (other.widthIn + widthIn) / 2 + clearance
    return { from: other.centerIn - reach, to: other.centerIn + reach }
  })
  const isFree = (c: number) =>
    c >= lo - EPSILON &&
    c <= hi + EPSILON &&
    blocked.every((b) => c <= b.from + EPSILON || c >= b.to - EPSILON)

  const clamped = Math.min(hi, Math.max(lo, desiredCenterIn))
  if (isFree(clamped)) return clamped

  let best: number | null = null
  const candidates = [lo, hi]
  for (const b of blocked) candidates.push(b.from, b.to)
  for (const candidate of candidates) {
    if (!isFree(candidate)) continue
    if (
      best === null ||
      Math.abs(candidate - desiredCenterIn) < Math.abs(best - desiredCenterIn)
    ) {
      best = candidate
    }
  }
  return best === null ? null : Math.min(hi, Math.max(lo, best))
}

export type OpeningIssue =
  | 'wider-than-wall'
  | 'past-wall-end'
  | 'overlaps-opening'
  | 'taller-than-wall'
  | 'missing-wall'

export const OPENING_ISSUE_LABELS: Record<OpeningIssue, string> = {
  'wider-than-wall': 'Wider than its wall',
  'past-wall-end': 'Extends past the wall end',
  'overlaps-opening': 'Overlaps another opening',
  'taller-than-wall': 'Taller than its wall',
  'missing-wall': 'Wall no longer exists',
}

export interface IssueWall {
  id: string
  lengthIn: number
  heightIn: number
}

export interface IssueOpening {
  id: string
  wallId: string
  /** Centre position as a fraction of the wall length. */
  t: number
  widthIn: number
  heightIn: number
}

/**
 * Reports openings that no longer fit, e.g. after an endpoint was dragged or
 * the plan was re-calibrated. Openings with an issue are left out of the
 * project when the takeoff is applied.
 */
export function findOpeningIssues(
  walls: readonly IssueWall[],
  openings: readonly IssueOpening[],
  toleranceIn = 0.01,
): Map<string, OpeningIssue> {
  const issues = new Map<string, OpeningIssue>()
  const wallById = new Map(walls.map((w) => [w.id, w]))
  const spansByWall = new Map<string, { id: string; from: number; to: number }[]>()

  for (const opening of openings) {
    const wall = wallById.get(opening.wallId)
    if (!wall) {
      issues.set(opening.id, 'missing-wall')
      continue
    }
    if (opening.widthIn >= wall.lengthIn) {
      issues.set(opening.id, 'wider-than-wall')
      continue
    }
    const center = opening.t * wall.lengthIn
    const from = center - opening.widthIn / 2
    const to = center + opening.widthIn / 2
    if (from < -toleranceIn || to > wall.lengthIn + toleranceIn) {
      issues.set(opening.id, 'past-wall-end')
      continue
    }
    if (opening.heightIn >= wall.heightIn) {
      issues.set(opening.id, 'taller-than-wall')
    }
    const list = spansByWall.get(wall.id) ?? []
    list.push({ id: opening.id, from, to })
    spansByWall.set(wall.id, list)
  }

  for (const spans of spansByWall.values()) {
    for (let i = 0; i < spans.length; i++) {
      for (let j = i + 1; j < spans.length; j++) {
        const overlap =
          Math.min(spans[i].to, spans[j].to) -
          Math.max(spans[i].from, spans[j].from)
        if (overlap > toleranceIn) {
          issues.set(spans[i].id, 'overlaps-opening')
          issues.set(spans[j].id, 'overlaps-opening')
        }
      }
    }
  }
  return issues
}

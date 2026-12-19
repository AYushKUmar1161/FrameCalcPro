/**
 * Pure timeline maths for the scroll-driven build story. Everything here is a plain
 * function of the scroll progress (0..1), so scrolling backwards replays the exact
 * same states in reverse.
 */

export interface BuildStage {
  id: string
  /** Short name of the stage. */
  label: string
}

/** The six equal stages of the build timeline. Stages 0 and 5 place nothing. */
export const BUILD_STAGES: readonly BuildStage[] = [
  { id: 'site', label: 'Site' },
  { id: 'foundation', label: 'Foundation' },
  { id: 'walls', label: 'Walls' },
  { id: 'roof', label: 'Roof' },
  { id: 'finish', label: 'Finish' },
  { id: 'home', label: 'Home' },
] as const

export const STAGE_COUNT = BUILD_STAGES.length

export const clamp01 = (v: number): number => (v > 0 ? (v > 1 ? 1 : v) : 0)

export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

export interface StagePosition {
  /** Index of the active stage. */
  index: number
  /** Progress inside the active stage, 0..1. */
  local: number
}


/** Maps overall progress to the active stage and the local progress within it. */
export function stageAt(progress: number, count = STAGE_COUNT): StagePosition {
  const p = clamp01(progress)
  const scaled = p * count
  const index = Math.min(count - 1, Math.floor(scaled))
  return { index, local: clamp01(scaled - index) }
}

/** Local progress (0..1) of one particular stage: 0 before it starts, 1 once it is over. */
export function stageLocal(index: number, progress: number, count = STAGE_COUNT): number {
  return clamp01(clamp01(progress) * count - index)
}

/** Fraction of a stage spent crossfading text at each end. */
export const TEXT_FADE = 0.16

/**
 * Opacity of a stage's text. Neighbouring stages never overlap: one fades fully out
 * before the next fades in. The first stage starts visible, the last one stays visible.
 */
export function stageTextOpacity(index: number, progress: number, count = STAGE_COUNT): number {
  const p = clamp01(progress) * count - index
  if (p < 0 || p > 1) return index === count - 1 && p > 1 ? 1 : 0
  const fadeIn = index === 0 ? 1 : smoothstep(TEXT_FADE, TEXT_FADE * 2.2, p)
  const fadeOut = index === count - 1 ? 1 : 1 - smoothstep(1 - TEXT_FADE * 1.4, 1 - TEXT_FADE * 0.2, p)
  return Math.min(fadeIn, fadeOut)
}

/**
 * Scroll progress a rail tick jumps to: a little way into the stage, where its text is
 * fully visible and its animation has visibly started.
 */
export function stageAnchorProgress(index: number, count = STAGE_COUNT): number {
  if (index <= 0) return 0
  if (index >= count - 1) return 1
  return (index + 0.5) / count
}

/** Critically damped approach of `current` towards `target` (frame-rate independent). */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  const next = target + (current - target) * Math.exp(-lambda * dt)
  return Math.abs(next - target) < 1e-5 ? target : next
}

/** Scroll progress of a tall wrapper: 0 when its top reaches the viewport top, 1 when its bottom reaches the viewport bottom. */
export function scrollProgress(wrapperTop: number, wrapperHeight: number, viewportHeight: number): number {
  const travel = wrapperHeight - viewportHeight
  if (travel <= 0) return 0
  return clamp01(-wrapperTop / travel)
}

/** One point of the page-to-scene mapping: at this page progress the scene shows this build progress. */
export interface ProgressAnchor {
  page: number
  scene: number
}

/**
 * Where each landing page section sits on the build timeline. `edge` says which point
 * of the section is meant: its centre passing the middle of the viewport, or its end.
 * Opening: the empty clearing behind the hero. Foundation with Plan Takeoff, walls with
 * the material takeoff, roof with the cut list, joinery with the 3D view, golden hour
 * over "how it works" and the scope note, dusk and lit windows at the final call to action.
 */
export const SECTION_TIMING: readonly { id: string; edge: 'centre' | 'end'; scene: number }[] = [
  { id: 'top', edge: 'end', scene: 0.14 },
  { id: 'features', edge: 'centre', scene: 0.19 },
  { id: 'plan-takeoff', edge: 'centre', scene: 0.27 },
  { id: 'material-takeoff', edge: 'centre', scene: 0.43 },
  { id: 'cut-list', edge: 'centre', scene: 0.6 },
  { id: 'model-3d', edge: 'centre', scene: 0.76 },
  { id: 'how-it-works', edge: 'centre', scene: 0.85 },
  { id: 'scope', edge: 'centre', scene: 0.92 },
  { id: 'get-started', edge: 'centre', scene: 0.985 },
]

/**
 * Turns measured anchors into a strictly usable mapping: starts at (0, 0), ends at
 * (1, 1), sorted by page progress, and never running backwards in either axis.
 */
export function normalizeAnchors(anchors: readonly ProgressAnchor[]): ProgressAnchor[] {
  const sorted = anchors
    .filter((a) => Number.isFinite(a.page) && Number.isFinite(a.scene))
    .map((a) => ({ page: clamp01(a.page), scene: clamp01(a.scene) }))
    .sort((a, b) => a.page - b.page || a.scene - b.scene)
  const out: ProgressAnchor[] = [{ page: 0, scene: 0 }]
  for (const anchor of sorted) {
    const last = out[out.length - 1]
    if (anchor.page <= last.page) {
      // two sections at the same place: keep the later point of the build
      if (anchor.page > 0 && anchor.page < 1) last.scene = Math.max(last.scene, anchor.scene)
      continue
    }
    if (anchor.page >= 1) break
    out.push({ page: anchor.page, scene: Math.max(last.scene, anchor.scene) })
  }
  out.push({ page: 1, scene: 1 })
  return out
}

/**
 * Maps page scroll progress to build progress through normalized anchors, linearly
 * between them. Pure and monotonic, so scrolling back replays the same frames.
 */
export function remapProgress(page: number, anchors: readonly ProgressAnchor[]): number {
  const p = clamp01(page)
  if (anchors.length < 2) return p
  let i = 0
  while (i < anchors.length - 2 && p > anchors[i + 1].page) i++
  const a = anchors[i]
  const b = anchors[i + 1]
  const span = b.page - a.page
  if (span <= 0) return b.scene
  return a.scene + (b.scene - a.scene) * clamp01((p - a.page) / span)
}

/** Inverse of {@link remapProgress}: the page progress at which a build progress is first reached. */
export function pageProgressFor(scene: number, anchors: readonly ProgressAnchor[]): number {
  const s = clamp01(scene)
  if (anchors.length < 2) return s
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i]
    const b = anchors[i + 1]
    if (s <= b.scene) {
      const span = b.scene - a.scene
      return span <= 0 ? a.page : a.page + (b.page - a.page) * clamp01((s - a.scene) / span)
    }
  }
  return 1
}

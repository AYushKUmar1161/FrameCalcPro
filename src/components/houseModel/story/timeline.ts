/**
 * Pure timeline maths for the scroll-driven build story. Everything here is a plain
 * function of the scroll progress (0..1), so scrolling backwards replays the exact
 * same states in reverse.
 */

export interface BuildStage {
  id: string
  /** Short label used on the progress rail. */
  label: string
  /** Main (upright serif) title line. */
  title: string
  /** Italic accent line. */
  accent: string
  /** One sentence tying the stage to what the estimator does. */
  caption: string
}

export const BUILD_STAGES: readonly BuildStage[] = [
  {
    id: 'site',
    label: 'Site',
    title: 'Before the first log,',
    accent: 'a clearing and a plan.',
    caption: 'Start a project from a plan takeoff, or enter your wall dimensions directly.',
  },
  {
    id: 'foundation',
    label: 'Foundation',
    title: 'A level start',
    accent: 'carries everything above it.',
    caption: 'Top and bottom plates are counted for every wall you add to the project.',
  },
  {
    id: 'walls',
    label: 'Walls',
    title: 'Course by course,',
    accent: 'the walls come up.',
    caption: 'Stud counts follow your wall lengths and spacing, with the assumptions listed beside the result.',
  },
  {
    id: 'roof',
    label: 'Roof',
    title: 'Openings framed,',
    accent: 'the roof closes in.',
    caption: 'Headers and opening framing are worked out per door and window, and sheathing joins the material list.',
  },
  {
    id: 'finish',
    label: 'Finish',
    title: 'Every piece',
    accent: 'cut to length.',
    caption: 'The cut list turns the estimate into pieces and lengths you can take to the saw.',
  },
  {
    id: 'home',
    label: 'Home',
    title: 'Lights on.',
    accent: 'The numbers are done too.',
    caption: 'Review materials and estimated cost in one place, then export the estimate.',
  },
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

/** Start of a stage on the 0..1 scroll timeline. */
export const stageStart = (index: number, count = STAGE_COUNT): number => index / count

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

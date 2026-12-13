import { distance } from './geometry'
import type { PlanScale, Point } from './types'

/** PDF user space is 72 points per inch. */
export const PDF_POINTS_PER_INCH = 72

/** Longest side, in pixels, a plan raster is allowed to have. */
export const MAX_PLAN_DIMENSION = 4096

/** Two calibration clicks closer than this are treated as a mistake. */
export const MIN_CALIBRATION_PIXELS = 8

/**
 * Pixels per real-world inch from two clicked points and the real distance
 * between them. Returns null when the points coincide or the length is not a
 * positive number.
 */
export function calibratePixelsPerInch(
  a: Point,
  b: Point,
  realInches: number,
): number | null {
  const pixels = distance(a, b)
  if (!Number.isFinite(realInches) || realInches <= 0) return null
  if (!Number.isFinite(pixels) || pixels < MIN_CALIBRATION_PIXELS) return null
  return pixels / realInches
}

export function pixelsToInches(pixels: number, scale: PlanScale): number {
  return pixels / scale.pixelsPerInch
}

export function inchesToPixels(inches: number, scale: PlanScale): number {
  return inches * scale.pixelsPerInch
}

export function squarePixelsToSquareInches(
  squarePixels: number,
  scale: PlanScale,
): number {
  return squarePixels / (scale.pixelsPerInch * scale.pixelsPerInch)
}

export interface ScalePreset {
  id: string
  label: string
  /** Real-world units per one paper unit, e.g. 48 for 1/4" = 1'-0". */
  ratio: number
}

export const ARCH_SCALE_PRESETS: readonly ScalePreset[] = [
  { id: 'eighth', label: '1/8" = 1\'-0"', ratio: 96 },
  { id: 'quarter', label: '1/4" = 1\'-0"', ratio: 48 },
  { id: '1-50', label: '1:50', ratio: 50 },
  { id: '1-100', label: '1:100', ratio: 100 },
]

/**
 * Pixels per real inch for a drawing printed at `ratio`, given how many
 * raster pixels one inch of paper occupies.
 */
export function presetPixelsPerInch(
  pixelsPerPaperInch: number,
  ratio: number,
): number | null {
  if (!(pixelsPerPaperInch > 0) || !(ratio > 0)) return null
  return pixelsPerPaperInch / ratio
}

export interface FittedSize {
  width: number
  height: number
  /** Multiplier applied to the original size; 1 when nothing changed. */
  factor: number
}

/** Shrinks a raster so its longest side is at most `maxDimension`. */
export function fitWithin(
  width: number,
  height: number,
  maxDimension = MAX_PLAN_DIMENSION,
): FittedSize {
  const longest = Math.max(width, height)
  if (!(longest > 0) || longest <= maxDimension) {
    return { width, height, factor: 1 }
  }
  const factor = maxDimension / longest
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
    factor,
  }
}

/**
 * Render scale for a PDF page: aim for `targetDpi`, but never exceed
 * `maxDimension` on the longest side. The returned value multiplies PDF
 * points, so pixels per paper inch is `72 * scale`.
 */
export function pdfRenderScale(
  pageWidthPt: number,
  pageHeightPt: number,
  targetDpi = 150,
  maxDimension = MAX_PLAN_DIMENSION,
): number {
  const preferred = targetDpi / PDF_POINTS_PER_INCH
  const longest = Math.max(pageWidthPt, pageHeightPt)
  if (!(longest > 0)) return preferred
  return Math.min(preferred, maxDimension / longest)
}

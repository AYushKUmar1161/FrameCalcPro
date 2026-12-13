import { describe, expect, it } from 'vitest'
import {
  ARCH_SCALE_PRESETS,
  MAX_PLAN_DIMENSION,
  calibratePixelsPerInch,
  fitWithin,
  inchesToPixels,
  pdfRenderScale,
  pixelsToInches,
  presetPixelsPerInch,
  squarePixelsToSquareInches,
} from './scale'
import type { PlanScale } from './types'

describe('calibration', () => {
  it('derives pixels per inch from two points and a real length', () => {
    // 600 px represents 25 ft (300 in).
    expect(calibratePixelsPerInch({ x: 100, y: 50 }, { x: 700, y: 50 }, 300)).toBe(2)
  })

  it('works for a diagonal reference', () => {
    expect(calibratePixelsPerInch({ x: 0, y: 0 }, { x: 300, y: 400 }, 100)).toBe(5)
  })

  it('rejects coincident points and non-positive lengths', () => {
    expect(calibratePixelsPerInch({ x: 5, y: 5 }, { x: 5, y: 5 }, 120)).toBeNull()
    expect(calibratePixelsPerInch({ x: 5, y: 5 }, { x: 8, y: 5 }, 120)).toBeNull()
    expect(calibratePixelsPerInch({ x: 0, y: 0 }, { x: 100, y: 0 }, 0)).toBeNull()
    expect(calibratePixelsPerInch({ x: 0, y: 0 }, { x: 100, y: 0 }, -4)).toBeNull()
    expect(calibratePixelsPerInch({ x: 0, y: 0 }, { x: 100, y: 0 }, Number.NaN)).toBeNull()
  })

  it('converts between pixels and real units', () => {
    const scale: PlanScale = { pixelsPerInch: 2, source: 'calibration', label: '' }
    expect(pixelsToInches(600, scale)).toBe(300)
    expect(inchesToPixels(300, scale)).toBe(600)
    expect(squarePixelsToSquareInches(400, scale)).toBe(100)
  })
})

describe('preset architectural scales', () => {
  it('offers the four common scales', () => {
    expect(ARCH_SCALE_PRESETS.map((p) => p.ratio)).toEqual([96, 48, 50, 100])
  })

  it('maps paper inches to real inches', () => {
    // A PDF rendered at 144 px per paper inch, drawn at 1/4" = 1'-0":
    // one real foot is a quarter paper inch = 36 px, so 3 px per real inch.
    expect(presetPixelsPerInch(144, 48)).toBe(3)
    expect(presetPixelsPerInch(144, 96)).toBe(1.5)
    expect(presetPixelsPerInch(150, 50)).toBe(3)
    expect(presetPixelsPerInch(0, 50)).toBeNull()
    expect(presetPixelsPerInch(150, 0)).toBeNull()
  })
})

describe('raster sizing', () => {
  it('leaves small images alone', () => {
    expect(fitWithin(1200, 800)).toEqual({ width: 1200, height: 800, factor: 1 })
  })

  it('downscales huge images and reports the factor', () => {
    const fitted = fitWithin(12000, 9000, 4000)
    expect(fitted.width).toBe(4000)
    expect(fitted.height).toBe(3000)
    expect(fitted.factor).toBeCloseTo(1 / 3)
  })

  it('keeps the scale maths right after a downscale', () => {
    // 12000 px wide scan showing 100 ft: 10 px per inch at full resolution.
    const original = calibratePixelsPerInch({ x: 0, y: 0 }, { x: 12000, y: 0 }, 1200)
    const fitted = fitWithin(12000, 9000, 4000)
    // The user calibrates on the downscaled raster over the same dimension.
    const scaled = calibratePixelsPerInch({ x: 0, y: 0 }, { x: 12000 * fitted.factor, y: 0 }, 1200)
    expect(original).toBe(10)
    expect(scaled).toBeCloseTo(10 * fitted.factor)
    // A 30 ft wall measures the same either way.
    expect((3600 * fitted.factor) / (scaled ?? 1)).toBeCloseTo(3600 / (original ?? 1))
  })

  it('caps PDF render scale by the largest allowed dimension', () => {
    // US Letter fits comfortably at the target 150 dpi.
    expect(pdfRenderScale(612, 792)).toBeCloseTo(150 / 72)
    // Arch E (36 x 48 in) must be reduced to stay within the cap.
    const scale = pdfRenderScale(2592, 3456)
    expect(3456 * scale).toBeCloseTo(MAX_PLAN_DIMENSION)
    expect(scale).toBeLessThan(150 / 72)
  })
})

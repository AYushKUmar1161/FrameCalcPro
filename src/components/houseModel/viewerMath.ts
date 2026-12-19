import type { CameraPreset } from './types'

/** Pure helpers for the house viewer UI and camera. No three.js, no DOM. */

export type Vec3Tuple = [number, number, number]

export const HOUSE_TARGET: Readonly<Vec3Tuple> = [0, 3.9, 0]
export const DEFAULT_CAMERA_POSITION: Readonly<Vec3Tuple> = [15.5, 3.2, 21.5]
/** ~40mm full-frame equivalent on a landscape frame. */
export const BASE_CAMERA_FOV = 34
/** Radius of a sphere around the whole house including porch and chimney, in metres. */
export const HOUSE_FIT_RADIUS = 9.2
export const MAX_CAMERA_DISTANCE = 95
export const MIN_CAMERA_DISTANCE = 4

const DEG = Math.PI / 180

/** Vertical field of view for a frame: widens on portrait frames so the house stays a usable size. */
export function viewerFovForAspect(aspect: number, base = BASE_CAMERA_FOV, designAspect = 1.25, maxFov = 52): number {
  if (!(aspect > 0) || aspect >= designAspect) return base
  const half = Math.atan(Math.tan((base * DEG) / 2) * (designAspect / Math.max(aspect, 0.2)))
  return Math.min(maxFov, (half * 2) / DEG)
}

/** Distance at which a sphere of `radius` fits inside both the vertical and horizontal field of view. */
export function fitDistance(radius: number, vFovDeg: number, aspect: number): number {
  const vFov = vFovDeg * DEG
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(aspect, 0.05))
  return radius / Math.sin(Math.min(vFov, hFov) / 2)
}

export interface CameraPose {
  position: Vec3Tuple
  target: Vec3Tuple
}

const PRESET_DIRECTIONS: Record<Exclude<CameraPreset, 'fit' | 'underneath'>, Vec3Tuple> = {
  perspective: [
    DEFAULT_CAMERA_POSITION[0] - HOUSE_TARGET[0],
    DEFAULT_CAMERA_POSITION[1] - HOUSE_TARGET[1],
    DEFAULT_CAMERA_POSITION[2] - HOUSE_TARGET[2],
  ],
  front: [0, 0.1, 28],
  rear: [0, 0.1, -28],
  left: [-28, 0.1, 0],
  right: [28, 0.1, 0],
  'front-left': [-18, 3.1, 20],
  'front-right': [18, 3.1, 20],
  top: [0, 32.1, 0.02],
}

/**
 * Camera position and target for a preset. Elevation and three-quarter views back off far
 * enough for the whole house to fit the frame, so they also work on portrait phones.
 * `currentDirection` (camera minus target) is only used by `fit`, which keeps the viewing direction.
 */
export function cameraPresetPose(
  preset: CameraPreset,
  aspect: number,
  vFovDeg: number,
  currentDirection?: Readonly<Vec3Tuple>,
): CameraPose {
  const fit = Math.min(MAX_CAMERA_DISTANCE, fitDistance(HOUSE_FIT_RADIUS, vFovDeg, aspect))
  if (preset === 'underneath') {
    // low eye-level look under the deck at the piers, girders and joists
    return { position: [7.5, 0.9, 12.5], target: [0, 1.5, 0] }
  }
  if (preset === 'fit') {
    let d: Vec3Tuple = currentDirection ? [currentDirection[0], currentDirection[1], currentDirection[2]] : [0.5, 0.1, 0.8]
    let len = Math.hypot(d[0], d[1], d[2])
    if (len < 1e-3) {
      d = [0.5, 0.1, 0.8]
      len = Math.hypot(d[0], d[1], d[2])
    }
    const target: Vec3Tuple = [0, 4.6, 0.4]
    return {
      target,
      position: [target[0] + (d[0] / len) * fit, target[1] + (d[1] / len) * fit, target[2] + (d[2] / len) * fit],
    }
  }
  const d = PRESET_DIRECTIONS[preset]
  const len = Math.hypot(d[0], d[1], d[2])
  const dist = Math.max(len, fit)
  return {
    target: [HOUSE_TARGET[0], HOUSE_TARGET[1], HOUSE_TARGET[2]],
    position: [HOUSE_TARGET[0] + (d[0] / len) * dist, HOUSE_TARGET[1] + (d[1] / len) * dist, HOUSE_TARGET[2] + (d[2] / len) * dist],
  }
}

export type SectionAxis = 'off' | 'x' | 'y' | 'z'

export interface SectionRange {
  min: number
  max: number
  /** Offset used when the axis is first switched on. */
  initial: number
  /** What the cut removes, in plain words. */
  label: string
}

/** Slider range of the section plane per axis, covering the house with a small margin. */
export const SECTION_RANGES: Record<Exclude<SectionAxis, 'off'>, SectionRange> = {
  x: { min: -7.5, max: 7.5, initial: 0, label: 'Cuts across the width: everything to the right of the plane is hidden.' },
  y: { min: 0.5, max: 10.5, initial: 4.2, label: 'Cuts at a height: everything above the plane is hidden.' },
  z: { min: -6.5, max: 6.5, initial: 0, label: 'Cuts front to back: everything in front of the plane is hidden.' },
}

export interface SectionPlane {
  normal: Vec3Tuple
  constant: number
}

/** Clipping plane (three.js convention: points with normal·p + constant < 0 are clipped). */
export function sectionPlaneFor(axis: SectionAxis, offset: number): SectionPlane {
  if (axis === 'off') return { normal: [0, -1, 0], constant: 1000 }
  const range = SECTION_RANGES[axis]
  const clamped = Math.min(range.max, Math.max(range.min, offset))
  if (axis === 'x') return { normal: [-1, 0, 0], constant: clamped }
  if (axis === 'z') return { normal: [0, 0, -1], constant: clamped }
  return { normal: [0, -1, 0], constant: clamped }
}

/** "3.42 m (11 ft 3 in)" */
export function formatMeasuredDistance(metres: number): string {
  const safe = Number.isFinite(metres) && metres > 0 ? metres : 0
  const totalInches = Math.round(safe * 39.3700787)
  const feet = Math.floor(totalInches / 12)
  const inches = totalInches - feet * 12
  return `${safe.toFixed(2)} m (${feet} ft ${inches} in)`
}

/** Vertical offsets of the explode assemblies for a factor of 0..1.5. */
export function explodeOffsets(factor: number): { foundation: number; porch: number; mainHouse: number; roof: number } {
  const f = Math.min(1.5, Math.max(0, factor))
  return { foundation: -f * 2.2, porch: -f * 0.8, mainHouse: 0, roof: f * 4.5 }
}

/**
 * One keyboard orbit step applied to a spherical camera offset.
 * Returns the new angles and radius, clamped to the viewer's limits.
 */
export function orbitStep(
  current: { theta: number; phi: number; radius: number },
  key: string,
  maxPolar: number,
): { theta: number; phi: number; radius: number } | null {
  const next = { ...current }
  switch (key) {
    case 'ArrowLeft':
      next.theta -= 10 * DEG
      break
    case 'ArrowRight':
      next.theta += 10 * DEG
      break
    case 'ArrowUp':
      next.phi -= 6 * DEG
      break
    case 'ArrowDown':
      next.phi += 6 * DEG
      break
    case '+':
    case '=':
      next.radius *= 0.88
      break
    case '-':
    case '_':
      next.radius /= 0.88
      break
    default:
      return null
  }
  next.phi = Math.min(maxPolar, Math.max(0.05, next.phi))
  next.radius = Math.min(MAX_CAMERA_DISTANCE, Math.max(MIN_CAMERA_DISTANCE, next.radius))
  return next
}

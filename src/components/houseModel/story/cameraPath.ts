import { clamp01 } from './timeline'

export type Vec3 = readonly [number, number, number]

export interface CameraKey {
  /** Scroll progress of the key, 0..1 (strictly increasing). */
  t: number
  position: Vec3
  target: Vec3
  /** Vertical field of view in degrees (for a landscape frame). */
  fov: number
}

export interface CameraSample {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
}

/**
 * Camera keys across the six stages: wide establishing shot towards the sunrise, low
 * push-in on the piers, slow arc across the front while the walls rise, crane up for
 * the roof, close on the porch, then pull back to the three-quarter view.
 */
export const CAMERA_KEYS: readonly CameraKey[] = [
  { t: 0.0, position: [-21, 3.4, 16], target: [3, 3.4, -2], fov: 40 },
  { t: 0.14, position: [-17, 2.6, 15], target: [1.5, 2.4, -1], fov: 39 },
  { t: 0.25, position: [-10, 1.45, 11], target: [0, 0.9, 0.5], fov: 37 },
  { t: 0.36, position: [-3.5, 2.3, 16.5], target: [0, 2.2, 0], fov: 37 },
  { t: 0.5, position: [10.5, 3.4, 15.5], target: [0, 3.5, 0], fov: 37 },
  { t: 0.62, position: [17.5, 10.5, 13.5], target: [0, 5.6, 0], fov: 38 },
  { t: 0.75, position: [6.2, 2.75, 10.6], target: [0.4, 2.95, 3], fov: 35 },
  { t: 0.83, position: [4.2, 2.65, 9.6], target: [-0.4, 2.95, 3], fov: 35 },
  { t: 1.0, position: [15.5, 3.2, 21.5], target: [0, 3.9, 0], fov: 34 },
]

function tangent(keys: readonly number[], times: readonly number[], i: number): number {
  const last = keys.length - 1
  // come to rest at both ends of the path
  if (i === 0 || i === last) return 0
  return (keys[i + 1] - keys[i - 1]) / (times[i + 1] - times[i - 1])
}

/** Cubic Hermite interpolation with time-aware tangents: C1-continuous in `t`. */
export function hermite(values: readonly number[], times: readonly number[], t: number): number {
  const last = values.length - 1
  if (t <= times[0]) return values[0]
  if (t >= times[last]) return values[last]
  let i = 0
  while (i < last - 1 && t > times[i + 1]) i++
  const dt = times[i + 1] - times[i]
  const u = (t - times[i]) / dt
  const u2 = u * u
  const u3 = u2 * u
  const m0 = tangent(values, times, i) * dt
  const m1 = tangent(values, times, i + 1) * dt
  return (
    (2 * u3 - 3 * u2 + 1) * values[i] +
    (u3 - 2 * u2 + u) * m0 +
    (-2 * u3 + 3 * u2) * values[i + 1] +
    (u3 - u2) * m1
  )
}

/** Samples the camera path at a scroll progress. Pure: same input, same output. */
export function sampleCameraPath(progress: number, keys: readonly CameraKey[] = CAMERA_KEYS): CameraSample {
  const t = clamp01(progress)
  const times = keys.map((k) => k.t)
  const axis = (pick: (k: CameraKey) => number): number =>
    hermite(
      keys.map(pick),
      times,
      t,
    )
  return {
    position: [axis((k) => k.position[0]), axis((k) => k.position[1]), axis((k) => k.position[2])],
    target: [axis((k) => k.target[0]), axis((k) => k.target[1]), axis((k) => k.target[2])],
    fov: axis((k) => k.fov),
  }
}

/**
 * Widens the vertical field of view on narrow (portrait) frames so the horizontal
 * coverage stays close to what the path was composed for.
 */
export function fovForAspect(fov: number, aspect: number, designAspect = 1.6, maxFov = 68): number {
  if (aspect >= designAspect) return fov
  const half = Math.atan(Math.tan((fov * Math.PI) / 360) * (designAspect / Math.max(aspect, 0.2)))
  return Math.min(maxFov, (half * 360) / Math.PI)
}

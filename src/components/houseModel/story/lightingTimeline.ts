import { LIGHTING_PRESETS, type LightingPresetConfig } from '../environment/LightingRig'
import { clamp01 } from './timeline'

/**
 * Misty sunrise: low sun behind the conifers on the right, ground haze. The scatter,
 * haze and bloom are held back on purpose: the camera opens looking towards the sun,
 * and a stronger halo washes out the frame behind the first heading.
 */
export const SUNRISE_LIGHTING: LightingPresetConfig = {
  skyElevation: 5.5,
  skyAzimuth: 124,
  keyElevation: 7,
  keyAzimuth: 124,
  keyColor: 0xffc79c,
  keyIntensity: 3.4,
  turbidity: 4.6,
  rayleigh: 2.0,
  mieCoefficient: 0.0042,
  mieDirectionalG: 0.86,
  cloudCoverage: 0.3,
  cloudDensity: 0.4,
  exposure: 0.52,
  environmentIntensity: 1.0,
  fogDensity: 0.0088,
  groundRadiance: [0.1, 0.1, 0.06],
  interiorGlow: 0.05,
  lanternGlow: 0.3,
  lanternLight: 0,
  windowLight: 0,
  bloomStrength: 0.07,
  shadowRadius: 3.2,
  studioBackground: 0xede0d4,
}

export interface LightingKey {
  t: number
  config: LightingPresetConfig
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

/** Interpolates in log space; suits quantities spanning orders of magnitude (exposure, intensity). */
const lerpLog = (a: number, b: number, t: number): number => {
  const floor = 1e-4
  return Math.exp(lerp(Math.log(Math.max(a, floor)), Math.log(Math.max(b, floor)), t))
}

function lerpHex(a: number, b: number, t: number): number {
  const ch = (shift: number): number =>
    Math.round(lerp((a >> shift) & 0xff, (b >> shift) & 0xff, t)) & 0xff
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

export function mixLighting(a: LightingPresetConfig, b: LightingPresetConfig, t: number): LightingPresetConfig {
  if (t <= 0) return a
  if (t >= 1) return b
  return {
    skyElevation: lerp(a.skyElevation, b.skyElevation, t),
    skyAzimuth: lerp(a.skyAzimuth, b.skyAzimuth, t),
    keyElevation: lerp(a.keyElevation, b.keyElevation, t),
    keyAzimuth: lerp(a.keyAzimuth, b.keyAzimuth, t),
    keyColor: lerpHex(a.keyColor, b.keyColor, t),
    keyIntensity: lerpLog(a.keyIntensity, b.keyIntensity, t),
    turbidity: lerp(a.turbidity, b.turbidity, t),
    rayleigh: lerp(a.rayleigh, b.rayleigh, t),
    mieCoefficient: lerp(a.mieCoefficient, b.mieCoefficient, t),
    mieDirectionalG: lerp(a.mieDirectionalG, b.mieDirectionalG, t),
    cloudCoverage: lerp(a.cloudCoverage, b.cloudCoverage, t),
    cloudDensity: lerp(a.cloudDensity, b.cloudDensity, t),
    exposure: lerpLog(a.exposure, b.exposure, t),
    environmentIntensity: lerp(a.environmentIntensity, b.environmentIntensity, t),
    fogDensity: lerpLog(a.fogDensity, b.fogDensity, t),
    groundRadiance: [
      lerpLog(a.groundRadiance[0], b.groundRadiance[0], t),
      lerpLog(a.groundRadiance[1], b.groundRadiance[1], t),
      lerpLog(a.groundRadiance[2], b.groundRadiance[2], t),
    ],
    interiorGlow: lerp(a.interiorGlow, b.interiorGlow, t),
    lanternGlow: lerp(a.lanternGlow, b.lanternGlow, t),
    lanternLight: lerp(a.lanternLight, b.lanternLight, t),
    windowLight: lerp(a.windowLight, b.windowLight, t),
    bloomStrength: lerp(a.bloomStrength, b.bloomStrength, t),
    shadowRadius: lerp(a.shadowRadius, b.shadowRadius, t),
    studioBackground: lerpHex(a.studioBackground, b.studioBackground, t),
  }
}

/** Mid-morning: the mist has mostly burnt off while the sun is still fairly low. */
export const MORNING_LIGHTING: LightingPresetConfig = {
  ...mixLighting(SUNRISE_LIGHTING, LIGHTING_PRESETS.daylight, 0.4),
  fogDensity: 0.0056,
}

/** Sunrise -> clear day -> golden hour -> dusk along the scroll. */
export const LIGHTING_KEYS: readonly LightingKey[] = [
  { t: 0.0, config: SUNRISE_LIGHTING },
  { t: 0.1, config: SUNRISE_LIGHTING },
  { t: 0.25, config: MORNING_LIGHTING },
  { t: 0.46, config: LIGHTING_PRESETS.daylight },
  { t: 0.6, config: LIGHTING_PRESETS.daylight },
  { t: 0.82, config: LIGHTING_PRESETS.goldenHour },
  { t: 0.97, config: LIGHTING_PRESETS.dusk },
  { t: 1.0, config: LIGHTING_PRESETS.dusk },
]

/** Lighting for a scroll progress. Pure: the same progress always gives the same light. */
export function sampleLighting(progress: number, keys: readonly LightingKey[] = LIGHTING_KEYS): LightingPresetConfig {
  const t = clamp01(progress)
  if (t <= keys[0].t) return keys[0].config
  const last = keys.length - 1
  if (t >= keys[last].t) return keys[last].config
  let i = 0
  while (i < last - 1 && t > keys[i + 1].t) i++
  const u = (t - keys[i].t) / (keys[i + 1].t - keys[i].t)
  // ease each leg so the light settles at the keys instead of changing speed abruptly
  const eased = u * u * (3 - 2 * u)
  return mixLighting(keys[i].config, keys[i + 1].config, eased)
}

/** Number of discrete steps at which the (expensive) sky probe is refreshed. */
export const ENVIRONMENT_STEPS = 60

/** Progress snapped to the environment refresh grid. */
export const environmentStep = (progress: number): number => Math.round(clamp01(progress) * ENVIRONMENT_STEPS)

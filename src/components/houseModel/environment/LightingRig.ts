import * as THREE from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import type { HouseMaterialSet } from '../materials/HouseMaterials'
import type { LightingPreset } from '../types'

export interface LightingPresetConfig {
  /** Sun position used by the sky model (degrees). Azimuth 0 = +Z (front), 90 = +X (right). */
  skyElevation: number
  skyAzimuth: number
  /** Direction of the key light (degrees). Usually the sun; at dusk a dim sky/moon key. */
  keyElevation: number
  keyAzimuth: number
  keyColor: number
  keyIntensity: number
  turbidity: number
  rayleigh: number
  mieCoefficient: number
  mieDirectionalG: number
  cloudCoverage: number
  cloudDensity: number
  exposure: number
  environmentIntensity: number
  fogDensity: number
  /** Linear radiance of the ground seen by the reflection probe. */
  groundRadiance: [number, number, number]
  interiorGlow: number
  lanternGlow: number
  lanternLight: number
  windowLight: number
  bloomStrength: number
  shadowRadius: number
  studioBackground: number
}

export const LIGHTING_PRESETS: Record<LightingPreset, LightingPresetConfig> = {
  daylight: {
    skyElevation: 41,
    skyAzimuth: -52,
    keyElevation: 41,
    keyAzimuth: -52,
    keyColor: 0xfff2df,
    keyIntensity: 42,
    turbidity: 2.6,
    rayleigh: 1.15,
    mieCoefficient: 0.004,
    mieDirectionalG: 0.8,
    cloudCoverage: 0.36,
    cloudDensity: 0.45,
    exposure: 0.17,
    environmentIntensity: 1.0,
    fogDensity: 0.0038,
    groundRadiance: [1.2, 1.45, 0.65],
    interiorGlow: 0.12,
    lanternGlow: 0.3,
    lanternLight: 0,
    windowLight: 0,
    bloomStrength: 0,
    shadowRadius: 2.2,
    studioBackground: 0xf1f3f5,
  },
  goldenHour: {
    skyElevation: 7,
    skyAzimuth: -64,
    keyElevation: 10,
    keyAzimuth: -64,
    keyColor: 0xffd3a6,
    keyIntensity: 4.0,
    turbidity: 5.5,
    rayleigh: 2.4,
    mieCoefficient: 0.006,
    mieDirectionalG: 0.86,
    cloudCoverage: 0.3,
    cloudDensity: 0.4,
    exposure: 0.68,
    environmentIntensity: 1.0,
    fogDensity: 0.0046,
    groundRadiance: [0.12, 0.11, 0.055],
    interiorGlow: 1.1,
    lanternGlow: 2.2,
    lanternLight: 1.2,
    windowLight: 0.6,
    bloomStrength: 0.14,
    shadowRadius: 3.2,
    studioBackground: 0xede0d4,
  },
  dusk: {
    skyElevation: -1.0,
    skyAzimuth: -148,
    keyElevation: 48,
    keyAzimuth: -30,
    keyColor: 0x8ea8dc,
    keyIntensity: 0.14,
    turbidity: 3.5,
    rayleigh: 2.2,
    mieCoefficient: 0.004,
    mieDirectionalG: 0.82,
    cloudCoverage: 0.26,
    cloudDensity: 0.35,
    exposure: 3.4,
    environmentIntensity: 1.0,
    fogDensity: 0.0052,
    groundRadiance: [0.006, 0.008, 0.008],
    interiorGlow: 2.4,
    lanternGlow: 5,
    lanternLight: 2.6,
    windowLight: 1.8,
    bloomStrength: 0.3,
    shadowRadius: 4,
    studioBackground: 0x181a20,
  },
}

const DEG = Math.PI / 180

function direction(elevationDeg: number, azimuthDeg: number, out: THREE.Vector3): THREE.Vector3 {
  const el = elevationDeg * DEG
  const az = azimuthDeg * DEG
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
}

export interface LightingRig {
  sky: Sky
  sun: THREE.DirectionalLight
  practicals: THREE.Group
  /** Applies a preset. `landscape` false = neutral studio backdrop (IBL still comes from the sky). */
  apply: (preset: LightingPreset, landscape: boolean) => LightingPresetConfig
  /**
   * Applies an arbitrary (e.g. interpolated) configuration. Pass `environment: false` to
   * skip the comparatively expensive IBL probe and horizon sampling for in-between frames.
   */
  applyConfig: (
    cfg: LightingPresetConfig,
    landscape: boolean,
    options?: { environment?: boolean; haze?: THREE.Color },
  ) => void
  /**
   * Measures the horizon colour a configuration would give, without touching the IBL
   * probe. Lets callers measure ahead of time and pass the result back as `haze`, so no
   * frame has to wait on a GPU read-back.
   */
  measureHaze: (cfg: LightingPresetConfig) => THREE.Color
  setShadowMapSize: (size: number) => void
  /** Averaged horizon colour of the current sky (linear), used for fog and distant haze. */
  haze: THREE.Color
  dispose: () => void
}

/**
 * Physically based sky + sun. The visible sky dome, the image-based lighting (a PMREM
 * of the same sky) and the directional key light are all driven from one sun direction
 * per preset, so reflections, ambient light and shadows agree with what is on screen.
 */
export function createLightingRig(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  materials: HouseMaterialSet,
  anchors: { lanterns: THREE.Vector3[]; windows: THREE.Vector3[] },
): LightingRig {
  const sky = new Sky()
  sky.name = 'SkyDome'
  sky.scale.setScalar(20000)
  sky.frustumCulled = false
  scene.add(sky)

  // Off-screen copy of the sky (no sun disc) plus a ground plane, used for the IBL probe.
  const envScene = new THREE.Scene()
  const envSky = new Sky()
  envSky.scale.setScalar(20000)
  envSky.material.uniforms.showSunDisc.value = 0
  envScene.add(envSky)
  const envGroundMat = new THREE.MeshBasicMaterial({ color: 0x202020, side: THREE.DoubleSide })
  const envGroundGeo = new THREE.CircleGeometry(9000, 48)
  const envGround = new THREE.Mesh(envGroundGeo, envGroundMat)
  envGround.rotation.x = -Math.PI / 2
  envGround.position.y = -6
  envScene.add(envGround)

  const pmrem = new THREE.PMREMGenerator(renderer)
  let envTarget: THREE.WebGLRenderTarget | null = null

  const probeTarget = new THREE.WebGLRenderTarget(8, 8, { type: THREE.FloatType, depthBuffer: false })
  const probeCamera = new THREE.PerspectiveCamera(5, 1, 1, 40000)
  const probePixels = new Float32Array(8 * 8 * 4)

  const sun = new THREE.DirectionalLight(0xffffff, 3)
  sun.name = 'SunKeyLight'
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  // Frustum fitted to the house and the trees that can shade it.
  sun.shadow.camera.left = -24
  sun.shadow.camera.right = 24
  sun.shadow.camera.top = 24
  sun.shadow.camera.bottom = -24
  sun.shadow.camera.near = 10
  sun.shadow.camera.far = 170
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.028
  sun.shadow.radius = 2.2
  sun.target.position.set(0, 3, 0)
  scene.add(sun)
  scene.add(sun.target)

  // Practical fixtures: wall lanterns and warm light spilling from the windows.
  const practicals = new THREE.Group()
  practicals.name = 'PracticalLights'
  const lanternLights: THREE.PointLight[] = anchors.lanterns.map((p) => {
    const l = new THREE.PointLight(0xffa85a, 0, 9, 2)
    l.position.copy(p)
    practicals.add(l)
    return l
  })
  const windowLights: THREE.PointLight[] = anchors.windows.map((p) => {
    const l = new THREE.PointLight(0xffb672, 0, 8, 2)
    l.position.copy(p)
    practicals.add(l)
    return l
  })
  scene.add(practicals)

  const fog = new THREE.FogExp2(0xbfd0e0, 0.004)
  const haze = new THREE.Color(0xbfd0e0)
  const sunDir = new THREE.Vector3()
  const keyDir = new THREE.Vector3()
  const tmp = new THREE.Vector3()

  const setSkyUniforms = (target: Sky, cfg: LightingPresetConfig): void => {
    const u = target.material.uniforms
    u.turbidity.value = cfg.turbidity
    u.rayleigh.value = cfg.rayleigh
    u.mieCoefficient.value = cfg.mieCoefficient
    u.mieDirectionalG.value = cfg.mieDirectionalG
    u.cloudCoverage.value = cfg.cloudCoverage
    u.cloudDensity.value = cfg.cloudDensity
    u.cloudScale.value = 0.00022
    u.cloudElevation.value = 0.45
    u.time.value = 120
    ;(u.sunPosition.value as THREE.Vector3).copy(sunDir)
  }

  const sampleHorizon = (): void => {
    const prevTarget = renderer.getRenderTarget()
    envGround.visible = false
    const samples: [number, number, number][] = []
    try {
      for (let i = 0; i < 8; i++) {
        direction(2.6, i * 45 + 20, tmp)
        probeCamera.position.set(0, 0, 0)
        probeCamera.lookAt(tmp)
        probeCamera.updateMatrixWorld()
        renderer.setRenderTarget(probeTarget)
        renderer.clear()
        renderer.render(envScene, probeCamera)
        renderer.readRenderTargetPixels(probeTarget, 0, 0, 8, 8, probePixels)
        let r = 0
        let g = 0
        let b = 0
        for (let p = 0; p < 64; p++) {
          r += probePixels[p * 4]
          g += probePixels[p * 4 + 1]
          b += probePixels[p * 4 + 2]
        }
        if (Number.isFinite(r + g + b)) samples.push([r / 64, g / 64, b / 64])
      }
    } catch {
      samples.length = 0
    }
    envGround.visible = true
    renderer.setRenderTarget(prevTarget)
    if (samples.length >= 4) {
      // drop the two brightest directions (towards the sun) so the haze is not blown out
      samples.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]))
      const used = samples.slice(0, samples.length - 2)
      let r = 0
      let g = 0
      let b = 0
      for (const s of used) {
        r += s[0]
        g += s[1]
        b += s[2]
      }
      haze.setRGB(r / used.length, g / used.length, b / used.length)
    }
  }

  const measureHaze = (cfg: LightingPresetConfig): THREE.Color => {
    const kept = haze.clone()
    direction(cfg.skyElevation, cfg.skyAzimuth, sunDir)
    setSkyUniforms(envSky, cfg)
    envSky.material.uniforms.showSunDisc.value = 0
    sampleHorizon()
    const measured = haze.clone()
    haze.copy(kept)
    return measured
  }

  const keyColor = new THREE.Color()
  const applyConfig = (
    cfg: LightingPresetConfig,
    landscape: boolean,
    options: { environment?: boolean; haze?: THREE.Color } = {},
  ): void => {
    const updateEnvironment = options.environment !== false
    direction(cfg.skyElevation, cfg.skyAzimuth, sunDir)
    direction(cfg.keyElevation, cfg.keyAzimuth, keyDir)

    setSkyUniforms(sky, cfg)
    setSkyUniforms(envSky, cfg)
    envSky.material.uniforms.showSunDisc.value = 0
    envGroundMat.color.setRGB(cfg.groundRadiance[0], cfg.groundRadiance[1], cfg.groundRadiance[2])

    if (updateEnvironment || !envTarget) {
      // Image-based lighting from the same sky
      const next = pmrem.fromScene(envScene, 0, 1, 30000)
      scene.environment = next.texture
      if (envTarget) envTarget.dispose()
      envTarget = next
      if (options.haze) haze.copy(options.haze)
      else sampleHorizon()
      fog.color.copy(haze)
    }
    scene.environmentIntensity = cfg.environmentIntensity
    fog.density = cfg.fogDensity

    sky.visible = landscape
    if (landscape) {
      scene.background = null
      scene.fog = fog
    } else {
      // the backdrop is tone mapped with everything else, so pre-divide by the exposure
      scene.background = new THREE.Color(cfg.studioBackground).multiplyScalar(1.6 / cfg.exposure)
      scene.fog = null
    }

    sun.color.copy(keyColor.setHex(cfg.keyColor))
    sun.intensity = cfg.keyIntensity
    sun.position.copy(sun.target.position).addScaledVector(keyDir, 80)
    sun.shadow.radius = cfg.shadowRadius
    sun.updateMatrixWorld()
    sun.target.updateMatrixWorld()

    for (const l of lanternLights) l.intensity = cfg.lanternLight
    for (const l of windowLights) l.intensity = cfg.windowLight
    materials.interiorBackdrop.emissiveIntensity = cfg.interiorGlow
    materials.lanternGlow.emissiveIntensity = cfg.lanternGlow

    renderer.toneMappingExposure = cfg.exposure
    renderer.shadowMap.needsUpdate = true
  }

  const apply = (preset: LightingPreset, landscape: boolean): LightingPresetConfig => {
    const cfg = LIGHTING_PRESETS[preset]
    applyConfig(cfg, landscape)
    return cfg
  }

  const setShadowMapSize = (size: number): void => {
    if (sun.shadow.mapSize.x === size) return
    sun.shadow.mapSize.set(size, size)
    if (sun.shadow.map) {
      sun.shadow.map.dispose()
      sun.shadow.map = null
    }
    renderer.shadowMap.needsUpdate = true
  }

  return {
    sky,
    sun,
    practicals,
    apply,
    applyConfig,
    measureHaze,
    setShadowMapSize,
    haze,
    dispose: () => {
      scene.remove(sky, sun, sun.target, practicals)
      scene.environment = null
      scene.fog = null
      if (envTarget) envTarget.dispose()
      pmrem.dispose()
      probeTarget.dispose()
      sky.geometry.dispose()
      sky.material.dispose()
      envSky.geometry.dispose()
      envSky.material.dispose()
      envGroundGeo.dispose()
      envGroundMat.dispose()
      sun.shadow.dispose()
      for (const l of [...lanternLights, ...windowLights]) l.dispose()
    },
  }
}

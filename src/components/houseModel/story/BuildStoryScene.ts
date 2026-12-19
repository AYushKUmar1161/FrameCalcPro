import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { bakeHouseTexturesAsync, createHouseMaterials, disposeHouseMaterials } from '../materials/HouseMaterials'
import { buildRusticLogHouse, disposeHouseModel } from '../geometry/RusticLogHouseModel'
import { buildSite } from '../environment/Site'
import { createLightingRig } from '../environment/LightingRig'
import { detectDefaultQuality } from '../quality'
import type { RenderQuality } from '../types'
import { assignBuildOrder, type BuildOrderSummary } from './buildOrder'
import { applyBuildReveal, createBuildRevealDepthMaterial, createBuildRevealUniforms } from './buildReveal'
import { fovForAspect, sampleCameraPath } from './cameraPath'
import { ENVIRONMENT_STEPS, environmentStep, sampleLighting } from './lightingTimeline'
import { clamp01 } from './timeline'

export interface BuildStoryRenderOptions {
  /** Progress used for the camera instead of the build progress. */
  camera?: number
  /** Progress used for the lighting instead of the build progress. */
  light?: number
}

export interface BuildStoryScene {
  readonly quality: RenderQuality
  readonly buildOrder: BuildOrderSummary
  /** Draws the scene for a scroll progress. Purely a function of its arguments. */
  render: (progress: number, options?: BuildStoryRenderOptions) => void
  resize: (width: number, height: number) => void
  dispose: () => void
  /** Rolling statistics for diagnostics. */
  stats: { frames: number; lastFrameMs: number; setupMs: number; phases: Record<string, number> }
}

export interface BuildStorySceneOptions {
  width: number
  height: number
  /** Forces the light pipeline (e.g. on small screens). */
  forceLow?: boolean
  onContextLost?: () => void
  /** Polled between setup phases; return true to abandon the setup (e.g. after unmount). */
  isCancelled?: () => boolean
}

/** Lets the browser paint and handle input between the heavy setup phases. */
const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0))
  })

/**
 * The real-time scene behind the landing page build story: the procedural log house on
 * its site, with every piece revealed by a shader according to the scroll progress.
 * Setup is split into phases with a yield in between so it never blocks the page for
 * long. Rejects if WebGL is unavailable; resolves to null if the setup was cancelled.
 */
export async function createBuildStoryScene(
  canvas: HTMLCanvasElement,
  options: BuildStorySceneOptions,
): Promise<BuildStoryScene | null> {
  const setupStart = performance.now()
  const phases: Record<string, number> = {}
  let phaseStart = setupStart
  const cleanups: (() => void)[] = []
  let disposed = false
  const dispose = (): void => {
    if (disposed) return
    disposed = true
    for (let i = cleanups.length - 1; i >= 0; i--) cleanups[i]()
    cleanups.length = 0
  }
  /** Ends a phase: records its duration, yields, and reports whether to carry on. */
  const phaseDone = async (name: string): Promise<boolean> => {
    phases[name] = Math.round(performance.now() - phaseStart)
    await nextFrame()
    phaseStart = performance.now()
    if (options.isCancelled?.()) {
      dispose()
      return false
    }
    return true
  }

  let width = Math.max(1, options.width)
  let height = Math.max(1, options.height)

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  cleanups.push(() => {
    renderer.renderLists.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  })

  const quality: RenderQuality = options.forceLow ? 'low' : detectDefaultQuality(renderer)
  const pixelRatio = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.5 : 1.25)
  renderer.setPixelRatio(pixelRatio)
  renderer.setSize(width, height, false)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(36, width / height, 0.25, 6000)

  const materialOptions = {
    textureSize: quality === 'high' ? 512 : 256,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  }
  // textures are baked one per frame so no single step blocks the page for long
  const textures = await bakeHouseTexturesAsync(materialOptions, nextFrame, options.isCancelled)
  if (!textures) {
    dispose()
    return null
  }
  const materials = createHouseMaterials(materialOptions, textures)
  cleanups.push(() => disposeHouseMaterials(materials))
  if (!(await phaseDone('materials'))) return null

  const house = buildRusticLogHouse(materials)
  cleanups.push(() => disposeHouseModel(house))
  const buildOrder = assignBuildOrder(house)

  // Reveal shader on every material the house uses, plus a matching shadow depth material.
  const uniforms = createBuildRevealUniforms()
  const depthMaterial = createBuildRevealDepthMaterial(uniforms)
  cleanups.push(() => depthMaterial.dispose())
  const patched = new Set<THREE.Material>()
  house.rootGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of list) {
      if (!patched.has(m)) {
        patched.add(m)
        applyBuildReveal(m, uniforms)
      }
    }
    mesh.customDepthMaterial = depthMaterial
    // pieces travel a little outside their resting bounds while settling
    mesh.frustumCulled = false
  })
  scene.add(house.rootGroup)
  cleanups.push(() => scene.clear())
  if (!(await phaseDone('house'))) return null

  const site = buildSite(materials)
  site.setQuality(quality)
  scene.add(site.group)
  cleanups.push(() => site.dispose())
  if (!(await phaseDone('site'))) return null

  const rig = createLightingRig(renderer, scene, materials, house.lightAnchors)
  rig.setShadowMapSize(quality === 'high' ? 2048 : 1024)
  cleanups.push(() => rig.dispose())

  let composer: EffectComposer | null = null
  let bloom: UnrealBloomPass | null = null
  if (quality === 'high') {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
    composer = new EffectComposer(renderer, target)
    composer.setPixelRatio(pixelRatio)
    composer.setSize(width, height)
    composer.addPass(new RenderPass(scene, camera))
    const gtao = new GTAOPass(scene, camera, width, height)
    gtao.blendIntensity = 1
    gtao.updateGtaoMaterial({
      radius: 0.7,
      distanceExponent: 1.4,
      thickness: 1.6,
      distanceFallOff: 1,
      scale: 1.15,
      samples: 12,
      screenSpaceRadius: false,
    })
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 2, rings: 2, samples: 12 })
    // the AO G-buffer must see the same partially built house
    applyBuildReveal(gtao.normalMaterial, uniforms)
    composer.addPass(gtao)
    bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.2, 0.55, 1.15)
    bloom.enabled = false
    composer.addPass(bloom)
    composer.addPass(new OutputPass())
    const built = composer
    cleanups.push(() => {
      for (const pass of built.passes) pass.dispose()
      built.renderTarget1.dispose()
      built.renderTarget2.dispose()
      built.dispose()
    })
  }

  const lookTarget = new THREE.Vector3()
  let lastEnvironmentStep = -1
  const stats = { frames: 0, lastFrameMs: 0, setupMs: 0, phases }

  const render = (progress: number, renderOptions: BuildStoryRenderOptions = {}): void => {
    if (disposed) return
    const t0 = performance.now()
    const p = clamp01(progress)
    const cameraP = clamp01(renderOptions.camera ?? p)
    const lightP = clamp01(renderOptions.light ?? p)

    uniforms.uBuild.value = p

    const cam = sampleCameraPath(cameraP)
    camera.position.set(cam.position[0], cam.position[1], cam.position[2])
    const ground = site.heightAt(camera.position.x, camera.position.z)
    if (camera.position.y < ground + 0.6) camera.position.y = ground + 0.6
    lookTarget.set(cam.target[0], cam.target[1], cam.target[2])
    camera.lookAt(lookTarget)
    camera.fov = fovForAspect(cam.fov, width / height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()

    // The sky probe (IBL + haze colour) refreshes on a fixed grid of the progress, so the
    // result depends only on where you are, never on the direction you scrolled from.
    const step = environmentStep(lightP)
    if (step !== lastEnvironmentStep) {
      lastEnvironmentStep = step
      rig.applyConfig(sampleLighting(step / ENVIRONMENT_STEPS), true)
      site.setAtmosphere(rig.haze)
    }
    const light = sampleLighting(lightP)
    rig.applyConfig(light, true, { environment: false })
    if (bloom) {
      bloom.enabled = light.bloomStrength > 0.01
      bloom.strength = light.bloomStrength
    }

    renderer.shadowMap.needsUpdate = true
    if (composer) composer.render()
    else renderer.render(scene, camera)

    stats.frames++
    stats.lastFrameMs = performance.now() - t0
  }

  const resize = (w: number, h: number): void => {
    if (disposed || w <= 0 || h <= 0) return
    width = w
    height = h
    renderer.setSize(w, h, false)
    if (composer) composer.setSize(w, h)
  }

  const onLost = (event: Event): void => {
    event.preventDefault()
    if (!disposed) options.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  cleanups.push(() => canvas.removeEventListener('webglcontextlost', onLost))

  // Light the scene for the opening frame, then compile every shader off the main thread
  // where the driver allows it, so the first visible frame does not stall.
  rig.applyConfig(sampleLighting(0), true)
  site.setAtmosphere(rig.haze)
  lastEnvironmentStep = 0
  if (!(await phaseDone('lighting'))) return null
  try {
    await renderer.compileAsync(scene, camera)
  } catch {
    // compilation simply happens on first render instead
  }
  if (!(await phaseDone('shaders'))) return null

  stats.setupMs = performance.now() - setupStart
  return { quality, buildOrder, render, resize, dispose, stats }
}

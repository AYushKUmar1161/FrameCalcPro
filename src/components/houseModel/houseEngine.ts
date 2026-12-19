import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import {
  bakeHouseTexturesAsync,
  createHouseMaterials,
  disposeHouseMaterials,
  listHouseMaterials,
} from './materials/HouseMaterials'
import { buildRusticLogHouse, disposeHouseModel } from './geometry/RusticLogHouseModel'
import { buildSite } from './environment/Site'
import { createLightingRig } from './environment/LightingRig'
import { detectDefaultQuality } from './quality'
import type {
  CameraPreset,
  HouseLayers,
  HouseObjectMetadata,
  LightingPreset,
  RenderMode,
  RenderQuality,
} from './types'
import {
  DEFAULT_CAMERA_POSITION,
  HOUSE_TARGET,
  MAX_CAMERA_DISTANCE,
  MIN_CAMERA_DISTANCE,
  cameraPresetPose,
  explodeOffsets,
  orbitStep,
  sectionPlaneFor,
  viewerFovForAspect,
  type SectionAxis,
} from './viewerMath'

const MAX_POLAR = Math.PI * 0.56

export interface HouseEngineCallbacks {
  /** Setup progress, 0..1, with a short label for the current phase. */
  onProgress: (fraction: number, label: string) => void
  onHover: (meta: HouseObjectMetadata | null) => void
  onSelect: (meta: HouseObjectMetadata | null) => void
  /** Points placed so far (0, 1 or 2) and the distance in metres once two are placed. */
  onMeasure: (points: number, metres: number | null) => void
  onContextLost: () => void
  /** A touch landed on the canvas while touch navigation is locked. */
  onLockedTouch: () => void
}

export interface HouseEngineSettings {
  renderMode: RenderMode
  lighting: LightingPreset
  landscape: boolean
  quality: RenderQuality
}

export interface HouseEngine {
  readonly defaultQuality: RenderQuality
  applySettings: (settings: HouseEngineSettings) => void
  setLayers: (layers: HouseLayers) => void
  setExplode: (factor: number) => void
  setSection: (axis: SectionAxis, offset: number) => void
  setAutoRotate: (on: boolean) => void
  setCameraPreset: (preset: CameraPreset, immediate?: boolean) => void
  select: (meta: HouseObjectMetadata | null) => void
  setMeasuring: (on: boolean) => void
  clearMeasurement: () => void
  /** While locked, touches do not orbit, so the page scrolls normally. Mouse and pen are never locked. */
  setTouchLocked: (locked: boolean) => void
  handleKey: (key: string) => boolean
  /** Diagnostics: GPU resources currently held by the renderer. */
  memory: () => { geometries: number; textures: number; programs: number }
  dispose: () => void
}

/** Lets the browser paint between heavy setup phases, without stalling in a throttled background tab. */
const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    let done = false
    const finish = (): void => {
      if (done) return
      done = true
      resolve()
    }
    const fallback = setTimeout(finish, 150)
    requestAnimationFrame(() => {
      clearTimeout(fallback)
      setTimeout(finish, 0)
    })
  })

interface CameraTween {
  fromPos: THREE.Vector3
  toPos: THREE.Vector3
  fromTarget: THREE.Vector3
  toTarget: THREE.Vector3
  t: number
  duration: number
}

interface DebugHost {
  __houseEngine?: HouseEngine
  __houseViewerDisposals?: { count: number; lastMemory: { geometries: number; textures: number; programs: number } }
}

/**
 * Builds the WebGL scene of the house viewer on the given canvas. Throws synchronously
 * (through the returned promise) if WebGL is unavailable; resolves to null when
 * `isCancelled` turned true during the phased setup (everything created so far is released).
 */
export async function createHouseEngine(
  canvas: HTMLCanvasElement,
  viewport: HTMLElement,
  callbacks: HouseEngineCallbacks,
  isCancelled: () => boolean,
): Promise<HouseEngine | null> {
  const cleanups: (() => void)[] = []
  let disposed = false
  const debugHost = window as unknown as DebugHost

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })

  const memory = (): { geometries: number; textures: number; programs: number } => ({
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    programs: renderer.info.programs?.length ?? 0,
  })

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    for (let i = cleanups.length - 1; i >= 0; i--) cleanups[i]()
    cleanups.length = 0
    renderer.renderLists.dispose()
    renderer.dispose()
    if (import.meta.env.DEV) {
      const previous = debugHost.__houseViewerDisposals?.count ?? 0
      debugHost.__houseViewerDisposals = { count: previous + 1, lastMemory: memory() }
    }
    renderer.forceContextLoss()
  }

  const step = async (fraction: number, label: string): Promise<boolean> => {
    callbacks.onProgress(fraction, label)
    await nextFrame()
    if (isCancelled()) {
      dispose()
      return false
    }
    return true
  }

  const onContextLost = (event: Event): void => {
    event.preventDefault()
    if (!disposed) callbacks.onContextLost()
  }
  canvas.addEventListener('webglcontextlost', onContextLost)
  cleanups.push(() => canvas.removeEventListener('webglcontextlost', onContextLost))

  let width = viewport.clientWidth || 800
  let height = viewport.clientHeight || 600

  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.6
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.localClippingEnabled = true
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(width, height, false)

  const defaultQuality = detectDefaultQuality(renderer)
  const materialOptions = { textureSize: 512, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) }

  if (!(await step(0.02, 'Preparing materials'))) return null

  // Textures are baked one per frame so the page keeps painting and responding.
  const textures = await bakeHouseTexturesAsync(materialOptions, nextFrame, isCancelled, (done, total) => {
    callbacks.onProgress(0.02 + (done / total) * 0.68, `Baking textures ${done} of ${total}`)
  })
  if (!textures) {
    dispose()
    return null
  }
  const materials = createHouseMaterials(materialOptions, textures)
  cleanups.push(() => disposeHouseMaterials(materials))
  if (!(await step(0.72, 'Building the house'))) return null

  const scene = new THREE.Scene()
  cleanups.push(() => scene.clear())
  const camera = new THREE.PerspectiveCamera(viewerFovForAspect(width / height), width / height, 0.25, 6000)
  camera.position.set(DEFAULT_CAMERA_POSITION[0], DEFAULT_CAMERA_POSITION[1], DEFAULT_CAMERA_POSITION[2])

  const house = buildRusticLogHouse(materials)
  scene.add(house.rootGroup)
  cleanups.push(() => disposeHouseModel(house))
  if (!(await step(0.82, 'Planting the site'))) return null

  const site = buildSite(materials)
  scene.add(site.group)
  cleanups.push(() => site.dispose())

  // Neutral studio floor (shadow catcher) used when the landscape is switched off
  const studioGeo = new THREE.CircleGeometry(80, 64)
  const studioGround = new THREE.Mesh(studioGeo, materials.groundPaving)
  studioGround.rotation.x = -Math.PI / 2
  studioGround.position.y = -0.002
  studioGround.receiveShadow = true
  studioGround.visible = false
  scene.add(studioGround)
  cleanups.push(() => studioGeo.dispose())
  if (!(await step(0.9, 'Setting up the light'))) return null

  const rig = createLightingRig(renderer, scene, materials, house.lightAnchors)
  cleanups.push(() => rig.dispose())

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.07
  controls.rotateSpeed = 0.75
  controls.zoomSpeed = 0.9
  controls.minDistance = MIN_CAMERA_DISTANCE
  controls.maxDistance = MAX_CAMERA_DISTANCE
  controls.maxPolarAngle = MAX_POLAR
  controls.autoRotateSpeed = 0.7
  controls.target.set(HOUSE_TARGET[0], HOUSE_TARGET[1], HOUSE_TARGET[2])
  controls.update()
  cleanups.push(() => controls.dispose())

  // Section plane is applied per material so full-screen post passes are never clipped.
  const sectionPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000)

  const originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  house.rootGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh) originalMaterials.set(mesh, mesh.material)
  })
  const selected = new Set<THREE.Mesh>()
  let renderMode: RenderMode = 'realistic'

  // --- Measurement markers ---------------------------------------------------------
  const measureGroup = new THREE.Group()
  measureGroup.renderOrder = 999
  const markerGeo = new THREE.SphereGeometry(1, 16, 12)
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xffb020, depthTest: false, transparent: true })
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffb020, depthTest: false, transparent: true })
  const lineGeo = new THREE.BufferGeometry()
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  const measureLine = new THREE.Line(lineGeo, lineMat)
  measureLine.frustumCulled = false
  measureLine.renderOrder = 999
  const markers = [new THREE.Mesh(markerGeo, markerMat), new THREE.Mesh(markerGeo, markerMat)]
  for (const m of markers) {
    m.renderOrder = 1000
    m.visible = false
    measureGroup.add(m)
  }
  measureLine.visible = false
  measureGroup.add(measureLine)
  scene.add(measureGroup)
  cleanups.push(() => {
    markerGeo.dispose()
    markerMat.dispose()
    lineMat.dispose()
    lineGeo.dispose()
  })
  const measurePoints: THREE.Vector3[] = []
  let measuring = false

  // --- Post-processing pipeline (High quality) -------------------------------
  let composer: EffectComposer | null = null
  let gtao: GTAOPass | null = null
  let bloom: UnrealBloomPass | null = null
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 2)

  const disposeComposer = (): void => {
    if (!composer) return
    for (const pass of composer.passes) pass.dispose()
    composer.renderTarget1.dispose()
    composer.renderTarget2.dispose()
    composer.dispose()
    composer = null
    gtao = null
    bloom = null
  }
  cleanups.push(disposeComposer)

  const buildComposer = (): void => {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
    const c = new EffectComposer(renderer, target)
    c.setPixelRatio(pixelRatio)
    c.setSize(width, height)
    c.addPass(new RenderPass(scene, camera))
    const ao = new GTAOPass(scene, camera, width, height)
    ao.blendIntensity = 1
    ao.updateGtaoMaterial({
      radius: 0.7,
      distanceExponent: 1.4,
      thickness: 1.6,
      distanceFallOff: 1,
      scale: 1.15,
      samples: 12,
      screenSpaceRadius: false,
    })
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 2, rings: 2, samples: 12 })
    ao.normalMaterial.clippingPlanes = [sectionPlane]
    c.addPass(ao)
    const bl = new UnrealBloomPass(new THREE.Vector2(width, height), 0.2, 0.55, 1.15)
    bl.enabled = false
    c.addPass(bl)
    c.addPass(new OutputPass())
    composer = c
    gtao = ao
    bloom = bl
  }

  let needsRender = 3
  const invalidate = (frames = 2): void => {
    needsRender = Math.max(needsRender, frames)
  }
  const shadowsDirty = (): void => {
    renderer.shadowMap.needsUpdate = true
    invalidate()
  }

  const setPipeline = (q: RenderQuality, aoEnabled: boolean, bloomStrength: number): void => {
    pixelRatio = Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : 1.25)
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height, false)
    rig.setShadowMapSize(q === 'high' ? 4096 : 2048)
    site.setQuality(q)
    if (q === 'high') {
      if (!composer) buildComposer()
      if (composer) {
        composer.setPixelRatio(pixelRatio)
        composer.setSize(width, height)
      }
      if (gtao) gtao.enabled = aoEnabled
      if (bloom) {
        bloom.enabled = bloomStrength > 0.001
        bloom.strength = bloomStrength
      }
    } else {
      disposeComposer()
    }
    canvas.dataset.quality = q
    shadowsDirty()
  }

  // --- Camera fly-to ------------------------------------------------------------
  const reducedMotion =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let tween: CameraTween | null = null
  const flyTo = (position: THREE.Vector3, target: THREE.Vector3, immediate = false): void => {
    if (immediate || reducedMotion) {
      camera.position.copy(position)
      controls.target.copy(target)
      controls.update()
      tween = null
    } else {
      tween = {
        fromPos: camera.position.clone(),
        toPos: position.clone(),
        fromTarget: controls.target.clone(),
        toTarget: target.clone(),
        t: 0,
        duration: 0.75,
      }
    }
    invalidate()
  }

  let landscape = true
  let settingsApplied = false

  // --- Materials: render mode and selection highlight --------------------------------
  const refreshMaterials = (): void => {
    house.rootGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      const original = originalMaterials.get(mesh)
      if (!original) return
      if (selected.has(mesh)) mesh.material = materials.selectedGlow
      else if (renderMode === 'clay') mesh.material = materials.clay
      else if (renderMode === 'technical') mesh.material = materials.technical
      else if (renderMode === 'wireframe') mesh.material = materials.wireframe
      else mesh.material = original
    })
    invalidate()
  }

  const select = (meta: HouseObjectMetadata | null): void => {
    selected.clear()
    if (meta?.mesh) {
      meta.mesh.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh) selected.add(mesh)
      })
    }
    refreshMaterials()
  }

  // --- Pointer interaction ---------------------------------------------------------
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  let downX = 0
  let downY = 0
  let downValid = false
  let hoverPending = false
  let lastHoverEvent: PointerEvent | null = null
  let touchLocked = false

  const pick = (clientX: number, clientY: number): THREE.Intersection | null => {
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(pointer, camera)
    const hits = raycaster.intersectObjects(house.rootGroup.children, true)
    for (const hit of hits) {
      // ignore geometry removed by the section cut
      if (sectionPlane.constant < 900 && sectionPlane.distanceToPoint(hit.point) < 0) continue
      return hit
    }
    return null
  }

  const metaFor = (object: THREE.Object3D | null): HouseObjectMetadata | undefined => {
    let current = object
    while (current) {
      const meta = house.metadataMap.get(current)
      if (meta) return meta
      current = current.parent
    }
    return undefined
  }

  const updateMeasureVisuals = (): void => {
    markers.forEach((m, i) => {
      const p = measurePoints[i]
      m.visible = Boolean(p)
      if (p) m.position.copy(p)
    })
    if (measurePoints.length === 2) {
      const pos = lineGeo.getAttribute('position') as THREE.BufferAttribute
      pos.setXYZ(0, measurePoints[0].x, measurePoints[0].y, measurePoints[0].z)
      pos.setXYZ(1, measurePoints[1].x, measurePoints[1].y, measurePoints[1].z)
      pos.needsUpdate = true
      measureLine.visible = true
    } else {
      measureLine.visible = false
    }
    invalidate()
  }

  const clearMeasurement = (): void => {
    measurePoints.length = 0
    updateMeasureVisuals()
    callbacks.onMeasure(0, null)
  }

  // Runs in the capture phase on the canvas host, i.e. before OrbitControls sees the event:
  // while touch navigation is locked a finger must scroll the page, not orbit the model.
  const onPointerDownCapture = (event: PointerEvent): void => {
    const lockedTouch = touchLocked && event.pointerType === 'touch'
    controls.enabled = !lockedTouch
    downValid = !lockedTouch
    downX = event.clientX
    downY = event.clientY
    if (lockedTouch) callbacks.onLockedTouch()
  }

  const onPointerUp = (event: PointerEvent): void => {
    if (!downValid) return
    // A drag is an orbit, not a click
    if (Math.hypot(event.clientX - downX, event.clientY - downY) > 6) return
    const hit = pick(event.clientX, event.clientY)
    if (measuring) {
      if (!hit) return
      if (measurePoints.length >= 2) measurePoints.length = 0
      measurePoints.push(hit.point.clone())
      updateMeasureVisuals()
      callbacks.onMeasure(
        measurePoints.length,
        measurePoints.length === 2 ? measurePoints[0].distanceTo(measurePoints[1]) : null,
      )
      return
    }
    const meta = hit ? (metaFor(hit.object) ?? null) : null
    select(meta)
    callbacks.onSelect(meta)
  }

  const runHover = (): void => {
    hoverPending = false
    if (disposed || !lastHoverEvent || lastHoverEvent.buttons !== 0) return
    const hit = pick(lastHoverEvent.clientX, lastHoverEvent.clientY)
    const meta = hit ? metaFor(hit.object) : undefined
    callbacks.onHover(meta ?? null)
    canvas.style.cursor = measuring ? 'crosshair' : meta ? 'pointer' : 'grab'
  }
  const onPointerMove = (event: PointerEvent): void => {
    // the hover read-out is a mouse/pen affordance; a finger has no hover
    if (event.pointerType === 'touch') return
    lastHoverEvent = event
    if (!hoverPending) {
      hoverPending = true
      requestAnimationFrame(runHover)
    }
  }
  const onPointerLeave = (): void => {
    lastHoverEvent = null
    callbacks.onHover(null)
  }
  viewport.addEventListener('pointerdown', onPointerDownCapture, true)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerleave', onPointerLeave)
  cleanups.push(() => {
    viewport.removeEventListener('pointerdown', onPointerDownCapture, true)
    canvas.removeEventListener('pointerup', onPointerUp)
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerleave', onPointerLeave)
  })

  const onControlsChange = (): void => invalidate(1)
  const onControlsStart = (): void => {
    tween = null
  }
  controls.addEventListener('change', onControlsChange)
  controls.addEventListener('start', onControlsStart)
  cleanups.push(() => {
    controls.removeEventListener('change', onControlsChange)
    controls.removeEventListener('start', onControlsStart)
  })

  // --- Render loop (on demand, stopped while the tab or the viewer is out of sight) ------
  let raf = 0
  let last = performance.now()
  let onScreen = true
  const markerScale = new THREE.Vector3()

  const frame = (now: number): void => {
    raf = 0
    if (disposed) return
    if (document.hidden || !onScreen) return
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now

    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.duration)
      const k = tween.t * tween.t * (3 - 2 * tween.t)
      camera.position.lerpVectors(tween.fromPos, tween.toPos, k)
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k)
      if (tween.t >= 1) tween = null
      invalidate(1)
    }

    const moved = controls.update(dt)

    // Keep the camera above the terrain
    const ground = landscape ? site.heightAt(camera.position.x, camera.position.z) : 0
    if (camera.position.y < ground + 0.45) {
      camera.position.y = ground + 0.45
      camera.lookAt(controls.target)
    }

    if (!settingsApplied) return
    if (!moved && needsRender <= 0 && !controls.autoRotate) return
    needsRender = Math.max(0, needsRender - 1)

    // measurement markers keep a constant apparent size
    for (const m of markers) {
      if (!m.visible) continue
      const s = camera.position.distanceTo(m.position) * 0.006
      m.scale.copy(markerScale.set(s, s, s))
    }

    if (composer) composer.render(dt)
    else renderer.render(scene, camera)
    canvas.dataset.frames = String(Number(canvas.dataset.frames ?? '0') + 1)
  }
  const wake = (): void => {
    if (disposed || raf || document.hidden || !onScreen) return
    last = performance.now()
    invalidate()
    raf = requestAnimationFrame(frame)
  }
  wake()
  cleanups.push(() => cancelAnimationFrame(raf))

  document.addEventListener('visibilitychange', wake)
  cleanups.push(() => document.removeEventListener('visibilitychange', wake))

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting)
      canvas.dataset.onScreen = String(onScreen)
      wake()
    })
    io.observe(viewport)
    cleanups.push(() => io.disconnect())
  }

  const ro = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const { width: w, height: h } = entry.contentRect
      if (w > 0 && h > 0) {
        width = w
        height = h
        camera.aspect = w / h
        camera.fov = viewerFovForAspect(w / h)
        camera.updateProjectionMatrix()
        renderer.setSize(w, h, false)
        if (composer) composer.setSize(w, h)
        // draw in the same task so the freshly cleared canvas never shows through
        if (settingsApplied) {
          if (composer) composer.render(0)
          else renderer.render(scene, camera)
        }
        invalidate()
      }
    }
  })
  ro.observe(viewport)
  cleanups.push(() => ro.disconnect())

  const engine: HouseEngine = {
    defaultQuality,
    applySettings: (settings) => {
      settingsApplied = true
      renderMode = settings.renderMode
      refreshMaterials()
      landscape = settings.landscape
      site.group.visible = landscape
      studioGround.visible = !landscape
      const cfg = rig.apply(settings.lighting, landscape)
      site.setAtmosphere(rig.haze)
      // Screen-space AO only makes sense on shaded, solid surfaces
      setPipeline(
        settings.quality,
        settings.renderMode !== 'wireframe',
        settings.renderMode === 'realistic' ? cfg.bloomStrength : 0,
      )
      shadowsDirty()
    },
    setLayers: (layers) => {
      const g = house.layerGroups
      for (const key of Object.keys(g) as (keyof HouseLayers)[]) g[key].visible = layers[key]
      shadowsDirty()
    },
    setExplode: (factor) => {
      const o = explodeOffsets(factor)
      const a = house.assembliesForExploded
      a.foundation.position.y = o.foundation
      a.porch.position.y = o.porch
      a.mainHouse.position.y = o.mainHouse
      a.roof.position.y = o.roof
      shadowsDirty()
    },
    setSection: (axis, offset) => {
      const plane = sectionPlaneFor(axis, offset)
      sectionPlane.normal.set(plane.normal[0], plane.normal[1], plane.normal[2])
      sectionPlane.constant = plane.constant
      const active = axis !== 'off'
      for (const mat of listHouseMaterials(materials)) {
        const next = active ? [sectionPlane] : null
        if ((mat.clippingPlanes === null) !== (next === null)) {
          mat.clippingPlanes = next
          mat.clipShadows = active
          mat.needsUpdate = true
        }
      }
      shadowsDirty()
    },
    setAutoRotate: (on) => {
      controls.autoRotate = on && !reducedMotion
      invalidate()
    },
    setCameraPreset: (preset, immediate = false) => {
      const dir = camera.position.clone().sub(controls.target)
      const pose = cameraPresetPose(preset, camera.aspect, camera.fov, [dir.x, dir.y, dir.z])
      flyTo(new THREE.Vector3(...pose.position), new THREE.Vector3(...pose.target), immediate)
    },
    select,
    setMeasuring: (on) => {
      measuring = on
      canvas.style.cursor = on ? 'crosshair' : 'grab'
      if (!on) clearMeasurement()
    },
    clearMeasurement,
    setTouchLocked: (locked) => {
      touchLocked = locked
      // OrbitControls sets touch-action: none on connect; while locked the browser keeps vertical scrolling
      canvas.style.touchAction = locked ? 'pan-y' : 'none'
    },
    handleKey: (key) => {
      const offset = camera.position.clone().sub(controls.target)
      const spherical = new THREE.Spherical().setFromVector3(offset)
      const next = orbitStep({ theta: spherical.theta, phi: spherical.phi, radius: spherical.radius }, key, MAX_POLAR)
      if (!next) return false
      tween = null
      spherical.set(next.radius, next.phi, next.theta)
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical))
      controls.update()
      invalidate()
      return true
    },
    memory,
    dispose,
  }

  if (import.meta.env.DEV) {
    debugHost.__houseEngine = engine
    cleanups.push(() => {
      if (debugHost.__houseEngine === engine) delete debugHost.__houseEngine
    })
  }

  if (!(await step(0.97, 'Compiling shaders'))) return null
  callbacks.onProgress(1, 'Ready')
  return engine
}

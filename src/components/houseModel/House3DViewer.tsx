import { useEffect, useRef, useState, useCallback } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import {
  Box,
  Layers,
  Ruler,
  Scissors,
  SplitSquareVertical,
  X,
  Sun,
  Sunset,
  Moon,
  Trees,
  RotateCw,
  Image as ImageIcon,
} from 'lucide-react'
import {
  createHouseMaterials,
  disposeHouseMaterials,
  listHouseMaterials,
  type HouseMaterialSet,
} from './materials/HouseMaterials'
import {
  buildRusticLogHouse,
  disposeHouseModel,
  type BuiltHouseModel,
} from './geometry/RusticLogHouseModel'
import { buildSite, type BuiltSite } from './environment/Site'
import { createLightingRig, type LightingRig } from './environment/LightingRig'
import {
  DEFAULT_HOUSE_LAYERS,
  HOUSE_REFERENCE_VIEWS,
  type CameraPreset,
  type HouseLayers,
  type HouseObjectMetadata,
  type LightingPreset,
  type ReferenceView,
  type RenderMode,
  type RenderQuality,
} from './types'

export interface House3DViewerProps {
  className?: string
  onSelectObject?: (meta: HouseObjectMetadata | null) => void
}

const HOUSE_TARGET = new THREE.Vector3(0, 3.9, 0)
const DEFAULT_CAMERA_POSITION = new THREE.Vector3(15.5, 3.2, 21.5)
/** ~40mm full-frame equivalent */
const CAMERA_FOV = 34

/** Quick capability probe so weak or software GPUs start in the light pipeline. */
function detectDefaultQuality(renderer: THREE.WebGLRenderer): RenderQuality {
  try {
    const gl = renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
    if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return 'low'
    // integrated graphics start in the light pipeline; High stays one click away
    if (/intel.*(hd|uhd|iris)|mali|adreno|powervr/i.test(gpu)) return 'low'
    if (!renderer.capabilities.isWebGL2 || renderer.capabilities.maxTextureSize < 8192) return 'low'
    if (typeof navigator !== 'undefined') {
      if (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) return 'low'
      if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) return 'low'
    }
  } catch {
    return 'low'
  }
  return 'high'
}

interface CameraTween {
  fromPos: THREE.Vector3
  toPos: THREE.Vector3
  fromTarget: THREE.Vector3
  toTarget: THREE.Vector3
  t: number
  duration: number
}

/** Everything that lives for the lifetime of one mounted viewer. */
interface Engine {
  canvas: HTMLCanvasElement
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  controls: OrbitControls
  materials: HouseMaterialSet
  house: BuiltHouseModel
  site: BuiltSite
  rig: LightingRig
  studioGround: THREE.Mesh
  sectionPlane: THREE.Plane
  originalMaterials: Map<THREE.Mesh, THREE.Material | THREE.Material[]>
  selected: Set<THREE.Mesh>
  invalidate: (frames?: number) => void
  shadowsDirty: () => void
  setPipeline: (quality: RenderQuality, aoEnabled: boolean, bloomStrength: number) => void
  flyTo: (position: THREE.Vector3, target: THREE.Vector3, immediate?: boolean) => void
  state: { landscape: boolean }
}

export function House3DViewer({ className = '', onSelectObject }: House3DViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasHostRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const onSelectRef = useRef(onSelectObject)
  useEffect(() => {
    onSelectRef.current = onSelectObject
  }, [onSelectObject])

  // Interaction State
  const [selectedMeta, setSelectedMeta] = useState<HouseObjectMetadata | null>(null)
  const [hoveredName, setHoveredName] = useState<string | null>(null)
  const [renderMode, setRenderMode] = useState<RenderMode>('realistic')
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('daylight')
  const [groundMode, setGroundMode] = useState<'landscape' | 'studio'>('landscape')
  const [layers, setLayers] = useState<HouseLayers>(DEFAULT_HOUSE_LAYERS)
  const [layersOpen, setLayersOpen] = useState(false)
  const [quality, setQuality] = useState<RenderQuality | null>(null)
  const [autoRotate, setAutoRotate] = useState(false)
  const [engineReady, setEngineReady] = useState(0)

  // Exploded View
  const [isExploded, setIsExploded] = useState(false)
  const [explodedFactor, setExplodedFactor] = useState(0.5) // 0 to 1

  // Section Clipping
  const [sectionAxis, setSectionAxis] = useState<'off' | 'x' | 'y' | 'z'>('off')
  const [sectionOffset, setSectionOffset] = useState(0)

  // Camera Presets
  const [activeCameraPreset, setActiveCameraPreset] = useState<CameraPreset>('perspective')

  // Reference Panel & Comparison
  const [referencePanelOpen, setReferencePanelOpen] = useState(false)
  const [selectedReference, setSelectedReference] = useState<ReferenceView>(HOUSE_REFERENCE_VIEWS[0])
  const [isSideBySide, setIsSideBySide] = useState(false)
  const [overlayOpacity, setOverlayOpacity] = useState(0) // 0 to 1

  // Measurement Tool
  const [measurementMode, setMeasurementMode] = useState(false)
  const [measuredDistance, setMeasuredDistance] = useState<string | null>(null)
  const measurePointsRef = useRef<THREE.Vector3[]>([])
  const measurementModeRef = useRef(false)
  useEffect(() => {
    measurementModeRef.current = measurementMode
  }, [measurementMode])

  const renderModeRef = useRef<RenderMode>('realistic')

  /** Re-applies render-mode and selection-highlight materials to every house mesh. */
  const refreshMaterials = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    const mats = engine.materials
    const mode = renderModeRef.current
    engine.house.rootGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      const original = engine.originalMaterials.get(mesh)
      if (!original) return
      if (engine.selected.has(mesh)) mesh.material = mats.selectedGlow
      else if (mode === 'clay') mesh.material = mats.clay
      else if (mode === 'technical') mesh.material = mats.technical
      else if (mode === 'wireframe') mesh.material = mats.wireframe
      else mesh.material = original
    })
    engine.invalidate()
  }, [])

  const selectObject = useCallback(
    (meta: HouseObjectMetadata | null) => {
      const engine = engineRef.current
      if (!engine) return
      engine.selected.clear()
      if (meta?.mesh) {
        meta.mesh.traverse((obj) => {
          const mesh = obj as THREE.Mesh
          if (mesh.isMesh) engine.selected.add(mesh)
        })
      }
      refreshMaterials()
      setSelectedMeta(meta)
      onSelectRef.current?.(meta)
    },
    [refreshMaterials],
  )

  const selectObjectRef = useRef(selectObject)
  useEffect(() => {
    selectObjectRef.current = selectObject
  }, [selectObject])

  // 1. Initialize scene, renderer, post-processing and controls
  useEffect(() => {
    const container = containerRef.current
    const viewport = canvasHostRef.current
    if (!container || !viewport) return

    // The canvas is created per mount so each mount owns (and can release) its own GL context.
    const canvas = document.createElement('canvas')
    canvas.className = 'w-full h-full block focus:outline-none touch-none'
    canvas.dataset.testid = 'house-3d-canvas'
    viewport.appendChild(canvas)

    let width = viewport.clientWidth || 800
    let height = viewport.clientHeight || 600

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.6
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.localClippingEnabled = true
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height, false)

    const scene = new THREE.Scene()

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, width / height, 0.25, 6000)
    camera.position.copy(DEFAULT_CAMERA_POSITION)

    const controls = new OrbitControls(camera, canvas)
    controls.enableDamping = true
    controls.dampingFactor = 0.07
    controls.rotateSpeed = 0.75
    controls.zoomSpeed = 0.9
    controls.minDistance = 4
    controls.maxDistance = 70
    controls.maxPolarAngle = Math.PI * 0.56
    controls.autoRotateSpeed = 0.7
    controls.target.copy(HOUSE_TARGET)
    controls.update()

    const defaultQuality = detectDefaultQuality(renderer)
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy()

    const materials = createHouseMaterials({
      textureSize: 512,
      anisotropy: Math.min(8, maxAnisotropy),
    })
    const house = buildRusticLogHouse(materials)
    scene.add(house.rootGroup)

    const site = buildSite(materials)
    scene.add(site.group)

    // Neutral studio floor (shadow catcher) used when the landscape is switched off
    const studioGeo = new THREE.CircleGeometry(80, 64)
    const studioGround = new THREE.Mesh(studioGeo, materials.groundPaving)
    studioGround.rotation.x = -Math.PI / 2
    studioGround.position.y = -0.002
    studioGround.receiveShadow = true
    studioGround.visible = false
    scene.add(studioGround)

    const rig = createLightingRig(renderer, scene, materials, house.lightAnchors)

    // Section plane is applied per material so full-screen post passes are never clipped.
    const sectionPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000)

    const originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
    house.rootGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) originalMaterials.set(mesh, mesh.material)
    })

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
    let tween: CameraTween | null = null
    const flyTo = (position: THREE.Vector3, target: THREE.Vector3, immediate = false): void => {
      if (immediate) {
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

    const state = { landscape: true }

    const engine: Engine = {
      canvas,
      scene,
      camera,
      renderer,
      controls,
      materials,
      house,
      site,
      rig,
      studioGround,
      sectionPlane,
      originalMaterials,
      selected: new Set(),
      invalidate,
      shadowsDirty,
      setPipeline,
      flyTo,
      state,
    }
    engineRef.current = engine
    const debugHost = window as unknown as { __houseEngine?: Engine }
    if (import.meta.env.DEV) debugHost.__houseEngine = engine

    // --- Pointer interaction ---------------------------------------------------------
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downX = 0
    let downY = 0
    let hoverPending = false
    let lastHoverEvent: PointerEvent | null = null

    const pick = (event: PointerEvent): THREE.Intersection | null => {
      const rect = canvas.getBoundingClientRect()
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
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

    const onPointerDown = (event: PointerEvent): void => {
      downX = event.clientX
      downY = event.clientY
    }

    const onPointerUp = (event: PointerEvent): void => {
      // A drag is an orbit, not a click
      if (Math.hypot(event.clientX - downX, event.clientY - downY) > 5) return
      const hit = pick(event)
      if (measurementModeRef.current) {
        if (hit) {
          measurePointsRef.current.push(hit.point.clone())
          if (measurePointsRef.current.length === 2) {
            const [p1, p2] = measurePointsRef.current
            const distM = p1.distanceTo(p2)
            setMeasuredDistance(`${(distM * 3.28084).toFixed(2)} ft (${distM.toFixed(2)} m)`)
            measurePointsRef.current = []
          }
        }
        return
      }
      selectObjectRef.current(hit ? (metaFor(hit.object) ?? null) : null)
    }

    const runHover = (): void => {
      hoverPending = false
      if (!lastHoverEvent || lastHoverEvent.buttons !== 0) return
      const hit = pick(lastHoverEvent)
      const meta = hit ? metaFor(hit.object) : undefined
      if (meta) {
        setHoveredName(`${meta.name} (${meta.category})`)
        canvas.style.cursor = 'pointer'
      } else {
        setHoveredName(null)
        canvas.style.cursor = 'grab'
      }
    }
    const onPointerMove = (event: PointerEvent): void => {
      lastHoverEvent = event
      if (!hoverPending) {
        hoverPending = true
        requestAnimationFrame(runHover)
      }
    }
    const onPointerLeave = (): void => {
      lastHoverEvent = null
      setHoveredName(null)
    }
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)

    const onControlsChange = (): void => invalidate(1)
    const onControlsStart = (): void => {
      tween = null
    }
    controls.addEventListener('change', onControlsChange)
    controls.addEventListener('start', onControlsStart)

    // --- Render loop (on demand) ----------------------------------------------------------
    let raf = 0
    let last = performance.now()
    let fpsFrames = 0
    let fpsTime = 0
    let cpuAccum = 0
    let disposed = false

    const frame = (now: number): void => {
      if (disposed) return
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (document.hidden) return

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
      const ground = state.landscape ? site.heightAt(camera.position.x, camera.position.z) : 0
      if (camera.position.y < ground + 0.45) {
        camera.position.y = ground + 0.45
        camera.lookAt(controls.target)
      }

      if (!moved && needsRender <= 0 && !controls.autoRotate) return
      needsRender = Math.max(0, needsRender - 1)

      const t0 = performance.now()
      if (composer) composer.render(dt)
      else renderer.render(scene, camera)
      cpuAccum += performance.now() - t0

      fpsFrames++
      fpsTime += dt
      if (fpsFrames >= 20) {
        canvas.dataset.fps = (fpsFrames / Math.max(fpsTime, 1e-3)).toFixed(1)
        canvas.dataset.cpuMs = (cpuAccum / fpsFrames).toFixed(2)
        canvas.dataset.calls = String(renderer.info.render.calls)
        canvas.dataset.triangles = String(renderer.info.render.triangles)
        fpsFrames = 0
        fpsTime = 0
        cpuAccum = 0
      }
    }
    raf = requestAnimationFrame(frame)

    const onVisibility = (): void => {
      last = performance.now()
      invalidate()
    }
    document.addEventListener('visibilitychange', onVisibility)

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: w, height: h } = entry.contentRect
        if (w > 0 && h > 0) {
          width = w
          height = h
          camera.aspect = w / h
          camera.updateProjectionMatrix()
          renderer.setSize(w, h, false)
          if (composer) composer.setSize(w, h)
          invalidate()
        }
      }
    })
    ro.observe(viewport)

    setQuality((q) => q ?? defaultQuality)
    setEngineReady((n) => n + 1)

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      controls.removeEventListener('change', onControlsChange)
      controls.removeEventListener('start', onControlsStart)
      controls.dispose()
      disposeComposer()
      rig.dispose()
      site.dispose()
      disposeHouseModel(house)
      disposeHouseMaterials(materials)
      studioGeo.dispose()
      scene.clear()
      renderer.renderLists.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
      if (engineRef.current === engine) engineRef.current = null
      if (debugHost.__houseEngine === engine) delete debugHost.__houseEngine
    }
  }, [])

  // 2. Camera presets (animated)
  const setCameraPreset = useCallback((preset: CameraPreset) => {
    const engine = engineRef.current
    if (!engine) return
    setActiveCameraPreset(preset)
    const target = HOUSE_TARGET.clone()
    const position = new THREE.Vector3()
    switch (preset) {
      case 'front':
        position.set(0, 4.0, 28)
        break
      case 'rear':
        position.set(0, 4.0, -28)
        break
      case 'left':
        position.set(-28, 4.0, 0)
        break
      case 'right':
        position.set(28, 4.0, 0)
        break
      case 'front-left':
        position.set(-18, 7, 20)
        break
      case 'front-right':
        position.set(18, 7, 20)
        break
      case 'top':
        position.set(0, 36, 0.02)
        break
      case 'underneath':
        // low eye-level look under the deck at the piers, girders and joists
        position.set(7.5, 0.9, 12.5)
        target.set(0, 1.5, 0)
        break
      case 'fit': {
        // keep the current viewing direction, back off until the whole house fits
        const dir = engine.camera.position.clone().sub(engine.controls.target)
        if (dir.lengthSq() < 1e-6) dir.set(0.5, 0.1, 0.8)
        dir.normalize()
        const radius = 9.2
        const vFov = (engine.camera.fov * Math.PI) / 180
        const hFov = 2 * Math.atan(Math.tan(vFov / 2) * engine.camera.aspect)
        const dist = radius / Math.sin(Math.min(vFov, hFov) / 2)
        target.set(0, 4.6, 0.4)
        position.copy(target).addScaledVector(dir, dist)
        break
      }
      case 'perspective':
      default:
        position.copy(DEFAULT_CAMERA_POSITION)
        break
    }
    engine.flyTo(position, target)
  }, [])

  // 3. Render mode
  useEffect(() => {
    renderModeRef.current = renderMode
    refreshMaterials()
  }, [renderMode, refreshMaterials, engineReady])

  // 4. Lighting, environment and render pipeline
  useEffect(() => {
    const engine = engineRef.current
    if (!engine || !quality) return
    const landscape = groundMode === 'landscape'
    engine.state.landscape = landscape
    engine.site.group.visible = landscape
    engine.studioGround.visible = !landscape
    const cfg = engine.rig.apply(lightingPreset, landscape)
    engine.site.setAtmosphere(engine.rig.haze)
    // Screen-space AO only makes sense on shaded, solid surfaces
    const aoEnabled = renderMode !== 'wireframe'
    engine.setPipeline(quality, aoEnabled, renderMode === 'realistic' ? cfg.bloomStrength : 0)
    engine.shadowsDirty()
  }, [lightingPreset, groundMode, quality, renderMode, engineReady])

  // 5. Layer visibility
  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    const g = engine.house.layerGroups
    g.mainWalls.visible = layers.mainWalls
    g.roof.visible = layers.roof
    g.dormers.visible = layers.dormers
    g.chimney.visible = layers.chimney
    g.porch.visible = layers.porch
    g.railings.visible = layers.railings
    g.stairs.visible = layers.stairs
    g.windows.visible = layers.windows
    g.doors.visible = layers.doors
    g.foundation.visible = layers.foundation
    g.details.visible = layers.details
    engine.shadowsDirty()
  }, [layers, engineReady])

  // 6. Exploded view
  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    const factor = isExploded ? explodedFactor : 0
    const a = engine.house.assembliesForExploded
    a.foundation.position.y = -factor * 2.2
    a.porch.position.y = -factor * 0.8
    a.mainHouse.position.y = 0
    a.roof.position.y = factor * 4.5
    engine.shadowsDirty()
  }, [isExploded, explodedFactor, engineReady])

  // 7. Section / clipping plane
  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    const plane = engine.sectionPlane
    const active = sectionAxis !== 'off'
    if (!active) {
      plane.normal.set(0, -1, 0)
      plane.constant = 1000
    } else {
      if (sectionAxis === 'x') plane.normal.set(-1, 0, 0)
      else if (sectionAxis === 'z') plane.normal.set(0, 0, -1)
      else plane.normal.set(0, -1, 0)
      plane.constant = sectionOffset
    }
    for (const mat of listHouseMaterials(engine.materials)) {
      const next = active ? [plane] : null
      if ((mat.clippingPlanes === null) !== (next === null)) {
        mat.clippingPlanes = next
        mat.clipShadows = active
        mat.needsUpdate = true
      }
    }
    engine.shadowsDirty()
  }, [sectionAxis, sectionOffset, engineReady])

  // 8. Showcase auto-rotate
  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.controls.autoRotate = autoRotate
    engine.invalidate()
  }, [autoRotate, engineReady])

  const clearSelection = () => selectObject(null)

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full min-h-[580px] bg-zinc-900 rounded-2xl overflow-hidden border border-zinc-200 select-none shadow-sm flex ${className}`}
    >
      {/* Side-by-Side Reference Pane (When enabled) */}
      {isSideBySide && (
        <div className="w-1/2 h-full bg-zinc-950 border-r border-zinc-800 flex flex-col items-center justify-center p-4 relative z-10">
          <div className="absolute top-4 left-4 z-20 flex items-center gap-2 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/10 text-white text-xs font-semibold">
            <ImageIcon className="h-3.5 w-3.5 text-brand-400" />
            <span>REFERENCE: {selectedReference.title}</span>
          </div>
          <img
            src={selectedReference.imageUrl}
            alt={selectedReference.title}
            className="max-h-[85%] max-w-[90%] object-contain rounded-lg shadow-2xl"
          />
          <div className="mt-3 flex gap-2 overflow-x-auto max-w-full pb-2">
            {HOUSE_REFERENCE_VIEWS.map((rv) => (
              <button
                key={rv.id}
                onClick={() => setSelectedReference(rv)}
                className={`text-[10px] px-2.5 py-1 rounded-md font-medium transition-all ${
                  selectedReference.id === rv.id
                    ? 'bg-brand-500 text-white shadow-xs'
                    : 'bg-white/10 text-zinc-300 hover:bg-white/20'
                }`}
              >
                {rv.title.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main 3D Viewport */}
      <div className={`relative ${isSideBySide ? 'w-1/2' : 'w-full'} h-full flex flex-col`}>
        {/* The WebGL canvas is created and inserted here by the viewer effect (React never renders children into it) */}
        <div ref={canvasHostRef} className="absolute inset-0" />

        {/* Reference Image Overlay (When opacity > 0) */}
        {overlayOpacity > 0 && (
          <div
            className="absolute inset-0 pointer-events-none z-10 flex items-center justify-center transition-opacity duration-150"
            style={{ opacity: overlayOpacity }}
          >
            <img
              src={selectedReference.imageUrl}
              alt={selectedReference.title}
              className="max-h-[88%] max-w-[88%] object-contain"
            />
          </div>
        )}

        {/* Floating Top Architectural Toolbar */}
        <div className="absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          {/* Camera Angles / Presets */}
          <div className="pointer-events-auto flex items-center gap-1 bg-white/90 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-zinc-200/80 shadow-xs">
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mr-1">Views</span>
            {(
              [
                ['perspective', '3D'],
                ['front', 'Front'],
                ['rear', 'Rear'],
                ['left', 'Left'],
                ['right', 'Right'],
                ['top', 'Top'],
                ['underneath', 'Under'],
                ['fit', 'Fit'],
              ] as [CameraPreset, string][]
            ).map(([preset, label]) => (
              <button
                key={preset}
                onClick={() => setCameraPreset(preset)}
                className={`px-2 py-1 text-xs font-semibold rounded-md transition-all ${
                  activeCameraPreset === preset
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'text-zinc-600 hover:bg-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
            <div className="h-4 w-px bg-zinc-200 mx-1" />
            <button
              onClick={() => setAutoRotate((v) => !v)}
              title="Showcase: slow automatic orbit"
              aria-pressed={autoRotate}
              className={`px-2 py-1 text-xs font-semibold rounded-md flex items-center gap-1 transition-all ${
                autoRotate ? 'bg-brand-600 text-white shadow-xs' : 'text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Showcase</span>
            </button>
          </div>

          {/* Right Tools: Render Mode, Quality, Lighting, Reference, Layers */}
          <div className="pointer-events-auto flex items-center gap-1.5 bg-white/90 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-zinc-200/80 shadow-xs">
            {/* Render Mode Dropdown */}
            <select
              value={renderMode}
              onChange={(e) => setRenderMode(e.target.value as RenderMode)}
              aria-label="Render mode"
              className="text-xs font-bold bg-transparent text-zinc-700 py-0.5 px-1 focus:outline-none cursor-pointer"
            >
              <option value="realistic">Realistic (PBR)</option>
              <option value="technical">Technical CAD</option>
              <option value="clay">Clay Model</option>
              <option value="wireframe">Wireframe</option>
            </select>

            {/* Quality */}
            <select
              value={quality ?? 'high'}
              onChange={(e) => setQuality(e.target.value as RenderQuality)}
              aria-label="Render quality"
              title="Quality: High adds ambient occlusion, 4K shadows, bloom and denser vegetation. Low is for weaker GPUs."
              className="text-xs font-bold bg-transparent text-zinc-700 py-0.5 px-1 focus:outline-none cursor-pointer"
            >
              <option value="high">Quality: High</option>
              <option value="low">Quality: Low</option>
            </select>

            <div className="h-4 w-px bg-zinc-200 mx-1" />

            {/* Time of Day Lighting Presets */}
            <div className="flex items-center bg-zinc-100/90 rounded-lg p-0.5 border border-zinc-200">
              <button
                onClick={() => setLightingPreset('daylight')}
                title="Daylight"
                aria-label="Daylight"
                className={`p-1 rounded-md transition-all ${
                  lightingPreset === 'daylight' ? 'bg-white shadow-xs text-amber-600 font-bold' : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setLightingPreset('goldenHour')}
                title="Golden hour (low warm sun)"
                aria-label="Golden hour"
                className={`p-1 rounded-md transition-all ${
                  lightingPreset === 'goldenHour' ? 'bg-white shadow-xs text-orange-600 font-bold' : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                <Sunset className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setLightingPreset('dusk')}
                title="Dusk (lit windows and lanterns)"
                aria-label="Dusk"
                className={`p-1 rounded-md transition-all ${
                  lightingPreset === 'dusk' ? 'bg-white shadow-xs text-indigo-600 font-bold' : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Landscape Environment vs Minimal Studio Toggle */}
            <button
              onClick={() => setGroundMode((m) => (m === 'landscape' ? 'studio' : 'landscape'))}
              title={`Toggle Landscape Ground (${groundMode})`}
              className={`p-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-all ${
                groundMode === 'landscape'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              <Trees className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{groundMode === 'landscape' ? 'Landscape' : 'Studio'}</span>
            </button>

            {/* Exploded View Toggle */}
            <button
              onClick={() => setIsExploded((v) => !v)}
              title="Exploded Assembly View"
              className={`p-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-all ${
                isExploded ? 'bg-brand-50 text-brand-700 font-bold border border-brand-200' : 'text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>Explode</span>
            </button>

            {/* Reference Images Drawer Button */}
            <button
              onClick={() => setReferencePanelOpen((v) => !v)}
              className={`p-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-all ${
                referencePanelOpen ? 'bg-brand-50 text-brand-700 border border-brand-200' : 'text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span>References</span>
            </button>

            {/* Layers Toggle */}
            <button
              onClick={() => setLayersOpen((v) => !v)}
              className={`p-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-all ${
                layersOpen ? 'bg-brand-50 text-brand-700 border border-brand-200' : 'text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Layers</span>
            </button>
          </div>
        </div>

        {/* Hover / Status HUD (Bottom Left) */}
        <div className="absolute bottom-4 left-4 z-20 pointer-events-none flex flex-col gap-1">
          {hoveredName && (
            <div className="bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/10 text-white text-xs font-medium">
              Hovered: <span className="font-bold text-amber-300">{hoveredName}</span>
            </div>
          )}
          {measuredDistance && (
            <div className="bg-brand-950/80 backdrop-blur-md px-3 py-1.5 rounded-lg border border-brand-500/30 text-white text-xs font-bold">
              Distance: <span className="text-brand-300">{measuredDistance}</span>
            </div>
          )}
        </div>

        {/* Bottom Floating Controls: Section & Measurement */}
        <div className="absolute bottom-4 right-4 z-20 flex items-center gap-2 pointer-events-auto">
          {/* Section Cut Control */}
          <div className="flex items-center gap-1 bg-white/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-zinc-200/80 shadow-xs text-xs font-semibold text-zinc-700">
            <Scissors className="h-3.5 w-3.5 text-zinc-500 mr-1" />
            <span>Section:</span>
            {(['off', 'x', 'y', 'z'] as const).map((axis) => (
              <button
                key={axis}
                onClick={() => setSectionAxis(axis)}
                className={`px-1.5 py-0.5 rounded text-[11px] uppercase ${
                  sectionAxis === axis ? 'bg-zinc-800 text-white' : 'hover:bg-zinc-100'
                }`}
              >
                {axis}
              </button>
            ))}
            {sectionAxis !== 'off' && (
              <input
                type="range"
                min="-6"
                max="8"
                step="0.2"
                value={sectionOffset}
                onChange={(e) => setSectionOffset(parseFloat(e.target.value))}
                aria-label="Section offset"
                className="w-16 h-1 ml-2 accent-brand-600"
              />
            )}
          </div>

          {/* Measurement Mode Button */}
          <button
            onClick={() => {
              setMeasurementMode((m) => !m)
              measurePointsRef.current = []
              setMeasuredDistance(null)
            }}
            className={`p-2 rounded-xl text-xs font-semibold flex items-center gap-1 shadow-xs border transition-all ${
              measurementMode
                ? 'bg-amber-500 text-white border-amber-600'
                : 'bg-white/90 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
            }`}
            title="Point-to-point measurement"
          >
            <Ruler className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Exploded Slider (When enabled) */}
        {isExploded && (
          <div className="absolute top-18 left-1/2 -translate-x-1/2 z-20 bg-white/90 backdrop-blur-md px-4 py-2 rounded-xl border border-zinc-200 shadow-md flex items-center gap-3">
            <span className="text-xs font-bold text-zinc-700">Explode Distance:</span>
            <input
              type="range"
              min="0.1"
              max="1.5"
              step="0.05"
              value={explodedFactor}
              onChange={(e) => setExplodedFactor(parseFloat(e.target.value))}
              className="w-36 h-1.5 accent-brand-600"
            />
          </div>
        )}
      </div>

      {/* Layers Drawer (Collapsible Right Side) */}
      {layersOpen && (
        <div className="absolute top-18 right-4 z-30 w-64 bg-white/95 backdrop-blur-md rounded-2xl border border-zinc-200 p-4 shadow-xl space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
            <h4 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-brand-600" />
              House Components
            </h4>
            <button onClick={() => setLayersOpen(false)} className="text-zinc-400 hover:text-zinc-600">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-1.5 text-xs">
            {(
              [
                ['mainWalls', 'Main Log Walls'],
                ['roof', 'Pitched Roof & Gables'],
                ['dormers', 'Rear Roof Dormers'],
                ['chimney', 'Stone Fireplace Chimney'],
                ['porch', 'Wraparound Porch & Deck'],
                ['railings', 'Porch Railings & Spindles'],
                ['stairs', 'Front Staircase'],
                ['windows', 'Windows'],
                ['doors', 'Entry Door'],
                ['foundation', 'Elevated Stone Piers'],
                ['details', 'Firewood Stacks'],
              ] as [keyof HouseLayers, string][]
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between p-1.5 hover:bg-zinc-50 rounded-lg cursor-pointer transition-colors"
              >
                <span className="text-zinc-700 font-medium">{label}</span>
                <input
                  type="checkbox"
                  checked={layers[key]}
                  onChange={(e) => setLayers((prev) => ({ ...prev, [key]: e.target.checked }))}
                  className="rounded text-brand-600 focus:ring-brand-500 h-3.5 w-3.5 cursor-pointer"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Reference Images Drawer */}
      {referencePanelOpen && (
        <div className="absolute bottom-16 left-4 right-4 z-30 max-h-72 bg-white/95 backdrop-blur-md rounded-2xl border border-zinc-200 p-4 shadow-xl flex flex-col gap-3">
          <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
            <div className="flex items-center gap-3">
              <h4 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                <ImageIcon className="h-3.5 w-3.5 text-brand-600" />
                Reference Images (the 5 views the model is based on)
              </h4>
              <button
                onClick={() => setIsSideBySide((v) => !v)}
                className={`text-[11px] px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 border transition-all ${
                  isSideBySide
                    ? 'bg-brand-600 text-white border-brand-700'
                    : 'bg-zinc-100 text-zinc-700 border-zinc-200 hover:bg-zinc-200'
                }`}
              >
                <SplitSquareVertical className="h-3 w-3" />
                {isSideBySide ? 'Close Side-by-Side' : 'Side-by-Side Compare'}
              </button>
            </div>
            <div className="flex items-center gap-3">
              {/* Overlay Opacity Slider */}
              <div className="flex items-center gap-1.5 text-xs text-zinc-600">
                <span>Overlay Opacity:</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={overlayOpacity}
                  onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
                  className="w-20 h-1 accent-brand-600"
                />
                <span className="font-bold">{Math.round(overlayOpacity * 100)}%</span>
              </div>
              <button onClick={() => setReferencePanelOpen(false)} className="text-zinc-400 hover:text-zinc-600">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-5 gap-3 overflow-x-auto pb-1">
            {HOUSE_REFERENCE_VIEWS.map((rv) => (
              <div
                key={rv.id}
                onClick={() => {
                  setSelectedReference(rv)
                  // Switch camera angle to match reference
                  if (rv.id === 'front') setCameraPreset('front')
                  if (rv.id === 'rear') setCameraPreset('rear')
                  if (rv.id === 'left') setCameraPreset('left')
                  if (rv.id === 'right') setCameraPreset('right')
                  if (rv.id === 'top') setCameraPreset('top')
                }}
                className={`group relative rounded-xl border overflow-hidden p-2 cursor-pointer transition-all bg-white hover:border-brand-400 ${
                  selectedReference.id === rv.id ? 'border-brand-600 ring-2 ring-brand-500/20 shadow-xs' : 'border-zinc-200'
                }`}
              >
                <div className="h-28 w-full flex items-center justify-center overflow-hidden bg-zinc-900 rounded-lg">
                  <img
                    src={rv.imageUrl}
                    alt={rv.title}
                    className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-200"
                  />
                </div>
                <div className="mt-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-900 truncate">{rv.title}</span>
                    <span className="text-[10px] text-brand-600 font-semibold">{rv.angle}</span>
                  </div>
                  <p className="text-[10px] text-zinc-500 line-clamp-2 mt-0.5">{rv.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Object Selection Inspector (Sidebar) */}
      {selectedMeta && (
        <div className="absolute top-18 left-4 z-30 w-80 bg-white/95 backdrop-blur-md rounded-2xl border border-zinc-200 p-5 shadow-xl space-y-3 text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
            <div>
              <span className="text-[10px] font-bold text-brand-600 uppercase tracking-wider">
                {selectedMeta.category}
              </span>
              <h3 className="text-sm font-bold text-zinc-900 mt-0.5">{selectedMeta.name}</h3>
            </div>
            <button onClick={clearSelection} className="text-zinc-400 hover:text-zinc-600 p-1" aria-label="Close inspector">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2 text-zinc-600">
            <div>
              <span className="text-zinc-400 font-medium">Material:</span>
              <p className="text-zinc-900 font-bold">{selectedMeta.material}</p>
            </div>
            {selectedMeta.dimensions && (
              <div>
                <span className="text-zinc-400 font-medium">Dimensions:</span>
                <p className="text-zinc-900 font-bold">{selectedMeta.dimensions}</p>
              </div>
            )}
            {selectedMeta.position && (
              <div>
                <span className="text-zinc-400 font-medium">Location:</span>
                <p className="text-zinc-900 font-bold">{selectedMeta.position}</p>
              </div>
            )}
            <div>
              <span className="text-zinc-400 font-medium">Description:</span>
              <p className="text-zinc-800 mt-0.5 leading-relaxed">{selectedMeta.description}</p>
            </div>
            {selectedMeta.source && <p className="text-[10px] text-zinc-400">{selectedMeta.source}</p>}
          </div>
        </div>
      )}
    </div>
  )
}

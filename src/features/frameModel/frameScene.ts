import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { bakePBR, woodSurface } from '../../components/houseModel/materials/proceduralTextures'
import { ROLE_FILL } from '../cutlist/lib/roleStyles'
import type { WallPlacement } from './layout'
import type { Member } from './members'

export interface SceneWall {
  placement: WallPlacement
  lengthIn: number
  members: Member[]
}

export interface FrameView {
  /** Show one wall only, or all of them. */
  wallId: string | null
  sheathing: boolean
  colourByPart: boolean
}

export type CameraView = '3d' | 'front' | 'top'

export interface FrameScene {
  setWalls: (walls: SceneWall[]) => void
  setView: (view: FrameView) => void
  look: (view: CameraView) => void
  /** Turns the camera around the frame (radians) and moves it closer or further. */
  nudge: (turn: number, zoom: number) => void
  clearSelection: () => void
  dispose: () => void
}

const FEET = 1 / 12
const SELECTED = new THREE.Color('#f43f5e')
const SHEATHING = new THREE.Color('#c9a26b')
const FOV = 36

/**
 * Draws the framed walls on a canvas of its own inside `host`: a canvas whose context was
 * released cannot be used again. Throws if WebGL is unavailable.
 */
export function createFrameScene(
  host: HTMLElement,
  onSelect: (member: Member | null) => void,
  onContextLost: () => void,
): FrameScene {
  const canvas = document.createElement('canvas')
  canvas.className = 'block h-full w-full cursor-grab active:cursor-grabbing'
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  host.appendChild(canvas)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#e9edf2')
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 5000)
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b2a6, 1.7))
  const sun = new THREE.DirectionalLight(0xfff3e0, 2.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.04
  scene.add(sun, sun.target)

  const wood = bakePBR(
    256,
    woodSurface({ seed: 23, light: [236, 205, 160], dark: [205, 165, 115], grey: [220, 195, 160], weathering: 0.1, checks: 0, knots: 3, aspect: 4 }),
    { depthU: 0.002, depthV: 0.004, anisotropy: 8 },
  )
  const natural = new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normalMap, roughness: 0.82 })
  const flat = new THREE.MeshStandardMaterial({ roughness: 0.85 })
  const box = new THREE.BoxGeometry(1, 1, 1)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshStandardMaterial({ color: 0xd9dee5, roughness: 1 }))
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.02
  ground.receiveShadow = true
  scene.add(ground)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.1
  controls.maxPolarAngle = Math.PI * 0.495

  let walls: SceneWall[] = []
  let view: FrameView = { wallId: null, sheathing: false, colourByPart: false }
  let mesh: THREE.InstancedMesh | null = null
  let shown: Member[] = []
  let selected = -1
  let cameraView: CameraView = '3d'
  const bounds = new THREE.Box3()

  let frame = 0
  let disposed = false
  /** New instance colours can reach the GPU one frame late, so a repaint draws twice. */
  let repaints = 0
  const draw = (): void => {
    frame = 0
    if (disposed) return
    // update() reports whether damping is still moving the camera
    if (controls.update()) request()
    renderer.render(scene, camera)
    if (repaints > 0) {
      repaints--
      request()
    }
  }
  const request = (): void => {
    if (!frame && !disposed) frame = requestAnimationFrame(draw)
  }
  controls.addEventListener('change', request)

  const colourOf = (member: Member, index: number): THREE.Color => {
    if (index === selected) return SELECTED
    if (member.role === 'sheathing') return SHEATHING
    if (view.colourByPart) return new THREE.Color(ROLE_FILL[member.role]).multiplyScalar(0.92)
    // boards never match exactly; a steady per-piece tone keeps them readable
    const tone = 0.86 + ((index * 0.618) % 1) * 0.2
    return new THREE.Color(tone, tone * 0.985, tone * 0.96)
  }

  const paint = (): void => {
    if (!mesh) return
    shown.forEach((member, i) => mesh?.setColorAt(i, colourOf(member, i)))
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    repaints = 1
    request()
  }

  const rebuild = (): void => {
    if (mesh) {
      scene.remove(mesh)
      mesh.dispose()
    }
    const visible = walls.filter((w) => view.wallId === null || w.placement.wallId === view.wallId)
    const centre = new THREE.Vector2()
    for (const { placement: p, lengthIn } of walls) {
      centre.x += (p.x + (Math.cos(p.angle) * lengthIn) / 2) / walls.length
      centre.y += (p.z + (Math.sin(p.angle) * lengthIn) / 2) / walls.length
    }
    shown = []
    const matrices: THREE.Matrix4[] = []
    visible.forEach(({ placement: p, lengthIn, members }, wallIndex) => {
      const along = new THREE.Vector3(Math.cos(p.angle), 0, Math.sin(p.angle))
      const up = new THREE.Vector3(0, 1, 0)
      const across = new THREE.Vector3(-along.z, 0, along.x)
      const middle = new THREE.Vector2(p.x + (along.x * lengthIn) / 2, p.z + (along.z * lengthIn) / 2)
      // sheathing goes on the side facing away from the middle of the building
      const outside = across.x * (middle.x - centre.x) + across.z * (middle.y - centre.y) < -1 ? -1 : 1
      for (const m of members) {
        if (m.role === 'sheathing' && !view.sheathing) continue
        const matrix = new THREE.Matrix4()
        const standing = m.sizeUp > m.sizeAlong
        // the box's x axis follows the grain, so it runs along the longer side
        const x = standing ? up.clone().multiplyScalar(m.sizeUp) : along.clone().multiplyScalar(m.sizeAlong)
        const y = standing ? along.clone().multiplyScalar(-m.sizeAlong) : up.clone().multiplyScalar(m.sizeUp)
        matrix.makeBasis(x, y, across.clone().multiplyScalar(m.sizeAcross))
        matrix.setPosition(
          p.x + along.x * m.along + across.x * m.across * outside,
          // a hair of height per wall stops plates that share a corner from flickering
          m.up + wallIndex * 0.03,
          p.z + along.z * m.along + across.z * m.across * outside,
        )
        matrix.premultiply(new THREE.Matrix4().makeScale(FEET, FEET, FEET))
        matrices.push(matrix)
        shown.push(m)
      }
    })
    selected = -1
    mesh = new THREE.InstancedMesh(box, view.colourByPart ? flat : natural, Math.max(1, shown.length))
    mesh.count = shown.length
    matrices.forEach((matrix, i) => mesh?.setMatrixAt(i, matrix))
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    mesh.computeBoundingBox()
    bounds.copy(mesh.boundingBox ?? new THREE.Box3())
    scene.add(mesh)

    const size = bounds.getSize(new THREE.Vector3()).length() || 10
    const middle = bounds.getCenter(new THREE.Vector3())
    sun.target.position.copy(middle)
    sun.position.copy(middle).add(new THREE.Vector3(0.5, 0.9, 0.65).multiplyScalar(size))
    const reach = size * 0.62
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: size * 2.6 })
    sun.shadow.camera.updateProjectionMatrix()
    ground.position.set(middle.x, -0.02, middle.z)
    ground.scale.setScalar(size * 6)
    scene.fog = new THREE.Fog(0xe9edf2, size * 2.5, size * 6)
    renderer.shadowMap.needsUpdate = true
    paint()
  }

  const look = (next: CameraView): void => {
    cameraView = next
    if (bounds.isEmpty()) return
    const middle = bounds.getCenter(new THREE.Vector3())
    const only = walls.find((w) => w.placement.wallId === view.wallId)
    const facing = only ? only.placement.angle : 0
    const along = new THREE.Vector3(Math.cos(facing), 0, Math.sin(facing))
    const out = new THREE.Vector3(-along.z, 0, along.x)
    const direction =
      next === 'top'
        ? new THREE.Vector3(0, 1, 0).addScaledVector(out, 0.002)
        : next === 'front'
          ? out.clone().setY(0.06)
          : out.clone().addScaledVector(along, only ? 0.35 : 0.8).setY(only ? 0.25 : 0.62)
    direction.normalize()
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize()
    const top = new THREE.Vector3().crossVectors(direction, right)
    // back off until all eight corners are inside the view
    const tanY = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 0.96
    const tanX = tanY * camera.aspect
    let distance = 0
    for (let i = 0; i < 8; i++) {
      const corner = new THREE.Vector3(
        i & 1 ? bounds.max.x : bounds.min.x,
        i & 2 ? bounds.max.y : bounds.min.y,
        i & 4 ? bounds.max.z : bounds.min.z,
      ).sub(middle)
      const nearer = corner.dot(direction)
      distance = Math.max(
        distance,
        nearer + Math.abs(corner.dot(right)) / tanX,
        nearer + Math.abs(corner.dot(top)) / tanY,
      )
    }
    controls.minDistance = 2
    controls.maxDistance = Math.max(40, distance * 3)
    controls.target.copy(middle)
    camera.position.copy(middle).addScaledVector(direction, distance)
    camera.far = distance * 12
    camera.updateProjectionMatrix()
    controls.update()
    request()
  }

  const nudge = (turn: number, zoom: number): void => {
    const offset = camera.position.clone().sub(controls.target)
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn)
    offset.setLength(THREE.MathUtils.clamp(offset.length() * zoom, controls.minDistance, controls.maxDistance))
    camera.position.copy(controls.target).add(offset)
    request()
  }

  // A press that does not turn into a drag selects the piece under it.
  const pressed = { x: 0, y: 0 }
  const onDown = (e: PointerEvent): void => {
    pressed.x = e.clientX
    pressed.y = e.clientY
  }
  const onUp = (e: PointerEvent): void => {
    if (!mesh || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 6) return
    const r = canvas.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2),
      camera,
    )
    selected = ray.intersectObject(mesh)[0]?.instanceId ?? -1
    onSelect(shown[selected] ?? null)
    paint()
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)
  const onLost = (e: Event): void => {
    e.preventDefault()
    if (!disposed) onContextLost()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  const resize = (): void => {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    renderer.setSize(w, h, false)
    const before = camera.aspect
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    if (Math.abs(before - camera.aspect) > 0.2) look(cameraView)
    request()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()

  return {
    setWalls: (next) => {
      walls = next
      rebuild()
      look(cameraView)
    },
    setView: (next) => {
      const refit = next.wallId !== view.wallId
      view = next
      onSelect(null)
      rebuild()
      if (refit) look(cameraView)
    },
    look,
    nudge,
    clearSelection: () => {
      selected = -1
      paint()
    },
    dispose: () => {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('webglcontextlost', onLost)
      controls.dispose()
      mesh?.dispose()
      box.dispose()
      natural.dispose()
      flat.dispose()
      for (const t of Object.values(wood)) t.dispose()
      ground.geometry.dispose()
      ;(ground.material as THREE.Material).dispose()
      sun.shadow.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}

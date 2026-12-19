import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { hash2, mulberry32, vnoise } from '../materials/proceduralTextures'
import { TEXTURE_TILE } from '../materials/HouseMaterials'

// ---------------------------------------------------------------------------
// Logs
// ---------------------------------------------------------------------------

export interface LogOptions {
  length: number
  radius: number
  /** Tip radius as a fraction of the butt radius (1 = no taper). */
  taper?: number
  /** Relative radius noise along the length (0..0.1). */
  wobble?: number
  /** Butt swell at the start end, as a fraction of the radius. */
  flare?: number
  /** Sideways bow at mid-length, in metres. */
  bow?: number
  seed?: number
  radialSegments?: number
  capStart?: boolean
  capEnd?: boolean
  /** Rounded-over cut edge length at capped ends, in metres. */
  chamfer?: number
}

export interface LogGeometry {
  /** Curved surface. UVs: U along the grain in texture tiles, V once around. */
  body: THREE.BufferGeometry
  /** End-grain discs (null when no end is capped). */
  caps: THREE.BufferGeometry | null
}

/**
 * A real round log: a swept circular section along +X with taper, gentle radius
 * variation, slight ovality and bow, plus optional rounded-over cut ends.
 */
export function createLogGeometry(o: LogOptions): LogGeometry {
  const seed = o.seed ?? 1
  const L = o.length
  const R = o.radius
  const taper = o.taper ?? 0.94
  const wobble = o.wobble ?? 0.035
  const flare = o.flare ?? 0
  const bow = o.bow ?? 0
  const radial = o.radialSegments ?? (R >= 0.1 ? 16 : R >= 0.05 ? 10 : 7)
  const chamfer = Math.min(o.chamfer ?? R * 0.22, L * 0.2)
  const capStart = o.capStart ?? true
  const capEnd = o.capEnd ?? true

  // Stations along the log.
  const stations: number[] = []
  const inner = Math.max(2, Math.min(14, Math.round(L / 0.7)))
  if (capStart) stations.push(0, chamfer * 0.35, chamfer)
  else stations.push(0)
  for (let i = 1; i < inner; i++) {
    const x = (i / inner) * L
    if (x > stations[stations.length - 1] + 0.02 && x < L - (capEnd ? chamfer : 0) - 0.02) stations.push(x)
  }
  if (capEnd) stations.push(L - chamfer, L - chamfer * 0.35, L)
  else stations.push(L)

  const ph1 = hash2(seed, 1, 77) * Math.PI * 2
  const ph2 = hash2(seed, 2, 77) * Math.PI * 2
  const uOff = hash2(seed, 3, 77)
  const vOff = hash2(seed, 4, 77)
  const bowAng = hash2(seed, 5, 77) * Math.PI * 2

  const radiusAt = (x: number): number => {
    const t = x / L
    let r = R * (1 + (taper - 1) * t)
    r *= 1 + wobble * (vnoise(x * 0.9 + seed * 3.1, seed * 0.37, 4096, 4096, 91) - 0.5) * 2
    r *= 1 + flare * Math.exp(-t * 7)
    if (capStart && x < chamfer) {
      const k = 1 - x / chamfer
      r *= 1 - 0.14 * k * k
    }
    if (capEnd && x > L - chamfer) {
      const k = 1 - (L - x) / chamfer
      r *= 1 - 0.14 * k * k
    }
    return r
  }

  const rings = stations.length
  const vertsPerRing = radial + 1
  const pos = new Float32Array(rings * vertsPerRing * 3)
  const nor = new Float32Array(rings * vertsPerRing * 3)
  const uv = new Float32Array(rings * vertsPerRing * 2)
  const idx: number[] = []
  const endRadius: [number, number] = [R, R]

  for (let i = 0; i < rings; i++) {
    const x = stations[i]
    const r = radiusAt(x)
    if (i === 0) endRadius[0] = r
    if (i === rings - 1) endRadius[1] = r
    const dx = 0.03
    const slope = (radiusAt(Math.min(L, x + dx)) - radiusAt(Math.max(0, x - dx))) / (2 * dx)
    const b = bow * Math.sin((x / L) * Math.PI)
    const by = Math.cos(bowAng) * b
    const bz = Math.sin(bowAng) * b
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2
      const oval = 1 + 0.035 * Math.sin(2 * a + ph1) + 0.02 * Math.sin(3 * a + ph2)
      const c = Math.cos(a)
      const s = Math.sin(a)
      const k = (i * vertsPerRing + j) * 3
      pos[k] = x - L / 2
      pos[k + 1] = c * r * oval + by
      pos[k + 2] = s * r * oval + bz
      const inv = 1 / Math.sqrt(1 + slope * slope)
      nor[k] = -slope * inv
      nor[k + 1] = c * inv
      nor[k + 2] = s * inv
      const q = (i * vertsPerRing + j) * 2
      uv[q] = x / TEXTURE_TILE.woodU + uOff
      uv[q + 1] = j / radial + vOff
    }
  }
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * vertsPerRing + j
      const b = a + vertsPerRing
      idx.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const body = new THREE.BufferGeometry()
  body.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  body.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  body.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  body.setIndex(idx)

  let caps: THREE.BufferGeometry | null = null
  if (capStart || capEnd) {
    const cp: number[] = []
    const cn: number[] = []
    const cu: number[] = []
    const ci: number[] = []
    const addCap = (atEnd: boolean): void => {
      const base = cp.length / 3
      const x = atEnd ? L / 2 : -L / 2
      const r = atEnd ? endRadius[1] : endRadius[0]
      const nx = atEnd ? 1 : -1
      const rot = hash2(seed, atEnd ? 8 : 9, 77) * Math.PI * 2
      const b0 = 0
      cp.push(x + nx * r * 0.04, b0, b0)
      cn.push(nx, 0, 0)
      cu.push(0.5, 0.5)
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2
        const oval = 1 + 0.035 * Math.sin(2 * a + ph1) + 0.02 * Math.sin(3 * a + ph2)
        cp.push(x, Math.cos(a) * r * oval, Math.sin(a) * r * oval)
        cn.push(nx * 0.96, Math.cos(a) * 0.28, Math.sin(a) * 0.28)
        cu.push(0.5 + 0.47 * Math.cos(a + rot), 0.5 + 0.47 * Math.sin(a + rot))
      }
      for (let j = 0; j < radial; j++) {
        if (atEnd) ci.push(base, base + 1 + j, base + 2 + j)
        else ci.push(base, base + 2 + j, base + 1 + j)
      }
    }
    if (capStart) addCap(false)
    if (capEnd) addCap(true)
    caps = new THREE.BufferGeometry()
    caps.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3))
    caps.setAttribute('normal', new THREE.Float32BufferAttribute(cn, 3))
    caps.setAttribute('uv', new THREE.Float32BufferAttribute(cu, 2))
    caps.setIndex(ci)
  }

  return { body, caps }
}

// ---------------------------------------------------------------------------
// Boxes with world-scale UVs
// ---------------------------------------------------------------------------

export type Axis = 0 | 1 | 2

/**
 * Rewrites the UVs of a (rounded) box so that texels have a constant world size.
 * `grain` selects the box axis the texture's U direction should follow on every face
 * that contains it (wood grain direction).
 */
export function applyBoxUV(
  geo: THREE.BufferGeometry,
  tileU: number,
  tileV: number,
  grain: Axis,
  offsetU = 0,
  offsetV = 0,
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position')
  const uv = geo.getAttribute('uv')
  const perFace = pos.count / 6
  const p: [number, number, number] = [0, 0, 0]
  for (let i = 0; i < pos.count; i++) {
    const dominant = (Math.floor(i / perFace) >> 1) as Axis
    const a = ((dominant + 1) % 3) as Axis
    const b = ((dominant + 2) % 3) as Axis
    let uAxis: Axis = a
    let vAxis: Axis = b
    if (grain !== dominant) {
      uAxis = grain
      vAxis = a === grain ? b : a
    }
    p[0] = pos.getX(i)
    p[1] = pos.getY(i)
    p[2] = pos.getZ(i)
    uv.setXY(i, p[uAxis] / tileU + offsetU, p[vAxis] / tileV + offsetV)
  }
  return geo
}

export interface BoxOptions {
  /** Edge rounding radius in metres (0 = sharp BoxGeometry). */
  bevel?: number
  tileU?: number
  tileV?: number
  grain?: Axis
  seed?: number
  /** Rounding segments (1 = cheap chamfer-like bevel, 2 = smooth). */
  segments?: number
}

/** A box with softened edges and metre-scaled UVs. */
export function createBox(w: number, h: number, d: number, o: BoxOptions = {}): THREE.BufferGeometry {
  const bevel = Math.min(o.bevel ?? 0.008, Math.min(w, h, d) * 0.45)
  const geo: THREE.BufferGeometry = bevel > 0 ? new RoundedBoxGeometry(w, h, d, o.segments ?? 1, bevel) : new THREE.BoxGeometry(w, h, d)
  const seed = o.seed ?? 0
  return applyBoxUV(
    geo,
    o.tileU ?? TEXTURE_TILE.woodU,
    o.tileV ?? TEXTURE_TILE.woodV,
    o.grain ?? 0,
    hash2(seed, 11, 5),
    hash2(seed, 12, 5),
  )
}

// ---------------------------------------------------------------------------
// Flat slabs from coplanar polygons (roof planes, cheek walls)
// ---------------------------------------------------------------------------

export interface SlabParts {
  top: THREE.BufferGeometry
  /** Underside and edges. */
  rest: THREE.BufferGeometry
}

/**
 * Extrudes a convex coplanar polygon into a slab of the given thickness (towards the
 * back of the polygon). The polygon is re-wound so its front faces `facing`
 * (default +Y). UVs are metre-scaled: U runs horizontally across the plane and
 * V runs up the slope.
 */
export function createSlab(
  points: THREE.Vector3[],
  thickness: number,
  tileU: number,
  tileV: number,
  facing: THREE.Vector3 = new THREE.Vector3(0, 1, 0),
): SlabParts {
  let pts = points.map((p) => p.clone())
  const normal = new THREE.Vector3()
    .crossVectors(pts[1].clone().sub(pts[0]), pts[2].clone().sub(pts[0]))
    .normalize()
  if (normal.dot(facing) < 0) {
    pts = pts.reverse()
    normal.negate()
  }
  const up = Math.abs(normal.y) > 0.999 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0)
  const uAxis = new THREE.Vector3().crossVectors(up, normal).normalize()
  const vAxis = new THREE.Vector3().crossVectors(normal, uAxis).normalize()
  const back = pts.map((p) => p.clone().addScaledVector(normal, -thickness))
  const uvOf = (p: THREE.Vector3): [number, number] => [p.dot(uAxis) / tileU, p.dot(vAxis) / tileV]

  const build = (tris: { p: THREE.Vector3; n: THREE.Vector3; uv: [number, number] }[]): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry()
    const pos = new Float32Array(tris.length * 3)
    const nor = new Float32Array(tris.length * 3)
    const uv = new Float32Array(tris.length * 2)
    tris.forEach((t, i) => {
      pos.set([t.p.x, t.p.y, t.p.z], i * 3)
      nor.set([t.n.x, t.n.y, t.n.z], i * 3)
      uv.set(t.uv, i * 2)
    })
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    return g
  }

  const topTris: { p: THREE.Vector3; n: THREE.Vector3; uv: [number, number] }[] = []
  for (let i = 1; i < pts.length - 1; i++) {
    for (const p of [pts[0], pts[i], pts[i + 1]]) topTris.push({ p, n: normal, uv: uvOf(p) })
  }
  const restTris: { p: THREE.Vector3; n: THREE.Vector3; uv: [number, number] }[] = []
  const down = normal.clone().negate()
  for (let i = 1; i < back.length - 1; i++) {
    for (const p of [back[0], back[i + 1], back[i]]) restTris.push({ p, n: down, uv: uvOf(p) })
  }
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    const a2 = back[i]
    const b2 = back[(i + 1) % pts.length]
    const edge = b.clone().sub(a)
    const out = new THREE.Vector3().crossVectors(edge, normal).normalize()
    const len = edge.length()
    const u0 = a.dot(uAxis) / tileU
    const quad: [THREE.Vector3, [number, number]][] = [
      [a, [u0, 0]],
      [a2, [u0, thickness / tileV]],
      [b2, [u0 + len / tileU, thickness / tileV]],
      [a, [u0, 0]],
      [b2, [u0 + len / tileU, thickness / tileV]],
      [b, [u0 + len / tileU, 0]],
    ]
    for (const [p, q] of quad) restTris.push({ p, n: out, uv: q })
  }
  return { top: build(topTris), rest: build(restTris) }
}

// ---------------------------------------------------------------------------
// Tint helpers
// ---------------------------------------------------------------------------

export type Tint = readonly [number, number, number]

export const WHITE: Tint = [1, 1, 1]

/** Natural timber tone variation: brightness plus a slight warm / grey shift. */
export function woodTint(rnd: () => number, spread = 1): Tint {
  const b = 1 - spread * (0.02 + rnd() * 0.3)
  const warm = (rnd() - 0.5) * 0.14 * spread
  return [b * (1 + warm), b, b * (1 - warm * 1.3)]
}

/** Fieldstone tone variation: greys, buffs and the odd rusty or blue stone. */
export function stoneTint(rnd: () => number): Tint {
  const b = 0.62 + rnd() * 0.5
  const k = rnd()
  if (k < 0.18) return [b * 1.12, b * 0.98, b * 0.82]
  if (k < 0.34) return [b * 0.9, b * 0.96, b * 1.06]
  if (k < 0.42) return [b * 1.18, b * 0.92, b * 0.74]
  return [b, b * 0.99, b * 0.96]
}

// ---------------------------------------------------------------------------
// Batching
// ---------------------------------------------------------------------------

function normaliseGeometry(geo: THREE.BufferGeometry, tint: Tint): THREE.BufferGeometry {
  const count = geo.getAttribute('position').count
  if (!geo.getAttribute('normal')) geo.computeVertexNormals()
  if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
  for (const name of Object.keys(geo.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name)
  }
  const col = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    col[i * 3] = tint[0]
    col[i * 3 + 1] = tint[1]
    col[i * 3 + 2] = tint[2]
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  if (!geo.index) {
    const index = new Uint32Array(count)
    for (let i = 0; i < count; i++) index[i] = i
    geo.setIndex(new THREE.BufferAttribute(index, 1))
  }
  geo.clearGroups()
  return geo
}

export interface Placement {
  position?: readonly [number, number, number]
  /** Euler XYZ rotation in radians. */
  rotation?: readonly [number, number, number]
  matrix?: THREE.Matrix4
  tint?: Tint
  /** Overrides the piece pivot (defaults to the centre of the placed geometry). */
  pivot?: readonly [number, number, number]
}

/** Name of the per-vertex attribute holding the centre of the piece a vertex belongs to. */
export const PIECE_PIVOT_ATTRIBUTE = 'piecePivot'

const _box = new THREE.Box3()
const _centre = new THREE.Vector3()

/** Tags every vertex with its piece's centre so merged parts can still be animated one by one. */
function writePiecePivot(geo: THREE.BufferGeometry, pivot?: readonly [number, number, number]): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  if (pivot) _centre.set(pivot[0], pivot[1], pivot[2])
  else _box.setFromBufferAttribute(pos).getCenter(_centre)
  const data = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    data[i * 3] = _centre.x
    data[i * 3 + 1] = _centre.y
    data[i * 3 + 2] = _centre.z
  }
  geo.setAttribute(PIECE_PIVOT_ATTRIBUTE, new THREE.BufferAttribute(data, 3))
}

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3(1, 1, 1)

/**
 * Collects many small geometries and merges them into one mesh per material, which
 * keeps the draw-call count low while every part still has its own tone.
 */
export class PartBatch {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>()

  add(geo: THREE.BufferGeometry, material: THREE.Material, placement: Placement = {}): this {
    normaliseGeometry(geo, placement.tint ?? WHITE)
    if (placement.matrix) {
      geo.applyMatrix4(placement.matrix)
    } else if (placement.position || placement.rotation) {
      const r = placement.rotation ?? [0, 0, 0]
      const p = placement.position ?? [0, 0, 0]
      _q.setFromEuler(_e.set(r[0], r[1], r[2]))
      _m.compose(_p.set(p[0], p[1], p[2]), _q, _s)
      geo.applyMatrix4(_m)
    }
    writePiecePivot(geo, placement.pivot)
    let list = this.buckets.get(material)
    if (!list) {
      list = []
      this.buckets.set(material, list)
    }
    list.push(geo)
    return this
  }

  /** Adds a log (body + end grain) in one call. */
  addLog(
    log: LogGeometry,
    bodyMaterial: THREE.Material,
    capMaterial: THREE.Material,
    placement: Placement = {},
  ): this {
    const matrix = placement.matrix ? placement.matrix.clone() : undefined
    this.add(log.body, bodyMaterial, { ...placement, matrix })
    if (log.caps) {
      const t = placement.tint ?? WHITE
      // end grain belongs to the same piece as the log body
      const pv = log.body.getAttribute(PIECE_PIVOT_ATTRIBUTE)
      const pivot: [number, number, number] = [pv.getX(0), pv.getY(0), pv.getZ(0)]
      this.add(log.caps, capMaterial, { ...placement, matrix, pivot, tint: [t[0] * 0.98, t[1] * 0.98, t[2] * 0.98] })
    }
    return this
  }

  get isEmpty(): boolean {
    return this.buckets.size === 0
  }

  /** Merges everything into `target` (one mesh per material) and returns it. */
  buildInto<T extends THREE.Object3D>(target: T): T {
    for (const [material, list] of this.buckets) {
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false)
      if (!merged) continue
      if (list.length > 1) list.forEach((g) => g.dispose())
      merged.computeBoundingSphere()
      merged.computeBoundingBox()
      const mesh = new THREE.Mesh(merged, material)
      mesh.name = material.name || 'Part'
      const transparent = material.transparent
      mesh.castShadow = !transparent
      mesh.receiveShadow = !transparent
      if (transparent) mesh.renderOrder = 2
      target.add(mesh)
    }
    this.buckets.clear()
    return target
  }

  build(name: string): THREE.Group {
    const group = new THREE.Group()
    group.name = name
    return this.buildInto(group)
  }
}

/**
 * Matrix that maps local +X onto the segment a -> b, centred on its midpoint, with
 * local +Y kept as close to `up` as possible (so boards stay upright).
 */
export function frameBetween(a: THREE.Vector3, b: THREE.Vector3, up?: THREE.Vector3): THREE.Matrix4 {
  const x = b.clone().sub(a).normalize()
  const ref = up ? up.clone() : new THREE.Vector3(0, 1, 0)
  if (Math.abs(x.dot(ref)) > 0.995) ref.set(0, 0, 1)
  const z = new THREE.Vector3().crossVectors(x, ref).normalize()
  const y = new THREE.Vector3().crossVectors(z, x).normalize()
  const m = new THREE.Matrix4().makeBasis(x, y, z)
  m.setPosition(a.clone().add(b).multiplyScalar(0.5))
  return m
}

export { mulberry32 }

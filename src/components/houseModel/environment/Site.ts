import * as THREE from 'three'
import { TEXTURE_TILE, type HouseMaterialSet } from '../materials/HouseMaterials'
import { clamp01, hash2, mulberry32, smoothstep, vnoise } from '../materials/proceduralTextures'

export type SiteQuality = 'low' | 'high'

export interface BuiltSite {
  group: THREE.Group
  /** Terrain elevation (metres) at a world position. */
  heightAt: (x: number, z: number) => number
  setQuality: (quality: SiteQuality) => void
  /** Tints the distant ridgelines so they sit in the current atmosphere. */
  setAtmosphere: (haze: THREE.Color) => void
  dispose: () => void
  stats: { grassTufts: number; nearTrees: number; farTrees: number; shrubs: number; rocks: number }
}

const MASK_EXTENT = 96
const PERIOD = 4096

const noise = (x: number, z: number, seed: number): number => vnoise(x + 2000, z + 2000, PERIOD, PERIOD, seed)

function fbm2(x: number, z: number, octaves: number, seed: number): number {
  let amp = 0.5
  let sum = 0
  let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x, z, seed + o * 13)
    norm += amp
    amp *= 0.5
    x *= 2.03
    z *= 2.03
  }
  return sum / norm
}

/** Distance (m) outside the level building pad that the house and stair stand on. */
function padDistance(x: number, z: number): number {
  const dx = Math.max(Math.abs(x) - 8.5, 0)
  const dz = Math.max(Math.abs(z - 1.2) - 8.5, 0)
  return Math.hypot(dx, dz)
}

/** Gently rolling meadow that rises into hills with distance; dead level under the house. */
export function terrainHeight(x: number, z: number): number {
  const d = padDistance(x, z)
  if (d <= 0) return 0
  const r = Math.hypot(x, z)
  const near = smoothstep(0, 18, d)
  const rolls = (fbm2(x / 26, z / 26, 3, 11) - 0.5) * 1.5
  const swells = (fbm2(x / 85, z / 85, 3, 23) - 0.5) * 9 * smoothstep(12, 90, d)
  const hills = smoothstep(70, 520, r) * (fbm2(x / 300, z / 300, 4, 37) * 70 + r * 0.035)
  return near * (rolls + swells) + hills
}

const PATH: readonly (readonly [number, number])[] = [
  [0, 6.0],
  [0.2, 9.5],
  [1.6, 14],
  [4.4, 20],
  [7.4, 27],
  [9.6, 36],
  [10.8, 50],
]

function pathDistance(x: number, z: number): number {
  let best = Infinity
  for (let i = 0; i < PATH.length - 1; i++) {
    const ax = PATH[i][0]
    const az = PATH[i][1]
    const bx = PATH[i + 1][0]
    const bz = PATH[i + 1][1]
    const ex = bx - ax
    const ez = bz - az
    const t = clamp01(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))
    const d = Math.hypot(x - (ax + ex * t), z - (az + ez * t))
    if (d < best) best = d
  }
  return best
}

/** 0..1 amount of gravel (path, landing, apron under the deck) at a world position. */
export function gravelMaskAt(x: number, z: number): number {
  const path = 1 - smoothstep(0.75, 1.55, pathDistance(x, z) + (noise(x * 0.9, z * 0.9, 71) - 0.5) * 0.5)
  const ax = Math.max(Math.abs(x) - 6.1, 0)
  const az = Math.max(Math.abs(z) - 4.5, 0)
  const apron = 1 - smoothstep(0.1, 1.3, Math.hypot(ax, az) + (noise(x * 0.7, z * 0.7, 73) - 0.5) * 0.7)
  const landing = 1 - smoothstep(1.2, 2.3, Math.hypot(x, z - 6.6))
  return Math.max(path, apron, landing)
}

// ---------------------------------------------------------------------------
// Geometry generators
// ---------------------------------------------------------------------------

function buildTerrainGeometry(): THREE.BufferGeometry {
  const N = 200
  const half = 950
  const count = (N + 1) * (N + 1)
  const pos = new Float32Array(count * 3)
  const uv = new Float32Array(count * 2)
  const col = new Float32Array(count * 3)
  const map = (s: number): number => Math.sign(s) * Math.pow(Math.abs(s), 2.1) * half
  for (let j = 0; j <= N; j++) {
    const z = map((j / N) * 2 - 1)
    for (let i = 0; i <= N; i++) {
      const x = map((i / N) * 2 - 1)
      const k = j * (N + 1) + i
      pos[k * 3] = x
      pos[k * 3 + 1] = terrainHeight(x, z)
      pos[k * 3 + 2] = z
      uv[k * 2] = x / TEXTURE_TILE.grass
      uv[k * 2 + 1] = z / TEXTURE_TILE.grass
      const m = fbm2(x / 19, z / 19, 3, 51)
      const dry = fbm2(x / 47, z / 47, 2, 57)
      const b = 0.8 + m * 0.42
      col[k * 3] = b * (1 + (dry - 0.5) * 0.5)
      col[k * 3 + 1] = b
      col[k * 3 + 2] = b * (1 - (dry - 0.5) * 0.4)
    }
  }
  const idx = new Uint32Array(N * N * 6)
  let q = 0
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i
      const b = a + 1
      const c = a + N + 1
      const d = c + 1
      idx[q++] = a
      idx[q++] = c
      idx[q++] = b
      idx[q++] = b
      idx[q++] = c
      idx[q++] = d
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setIndex(new THREE.BufferAttribute(idx, 1))
  geo.computeVertexNormals()
  return geo
}

const MASK_SIZE = 256

function buildMaskData(): Uint8Array<ArrayBuffer> {
  const size = MASK_SIZE
  const data = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) {
    const z = ((j + 0.5) / size - 0.5) * MASK_EXTENT
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size - 0.5) * MASK_EXTENT
      const o = (j * size + i) * 4
      const v = Math.round(gravelMaskAt(x, z) * 255)
      data[o] = v
      data[o + 1] = v
      data[o + 2] = v
      data[o + 3] = 255
    }
  }
  return data
}

function createMaskTexture(data: Uint8Array<ArrayBuffer>): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, MASK_SIZE, MASK_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

/** A clump of tapered, bent grass blades, 1 unit tall. */
function buildTuftGeometry(): THREE.BufferGeometry {
  const rnd = mulberry32(99)
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const blades = 6
  for (let b = 0; b < blades; b++) {
    const ang = rnd() * Math.PI * 2
    const lean = 0.15 + rnd() * 0.5
    const h = 0.55 + rnd() * 0.45
    const w = 0.014 + rnd() * 0.012
    const ox = (rnd() - 0.5) * 0.16
    const oz = (rnd() - 0.5) * 0.16
    const dx = Math.cos(ang)
    const dz = Math.sin(ang)
    const sx = -dz
    const sz = dx
    const base = pos.length / 3
    const rows = 2
    for (let r = 0; r <= rows; r++) {
      const t = r / rows
      const width = w * (1 - t * 0.92)
      const bend = lean * t * t * h
      const cx = ox + dx * bend
      const cz = oz + dz * bend
      const y = h * t * (1 - 0.15 * t * lean)
      const shade = 0.25 + 0.75 * t
      for (const side of [-1, 1]) {
        pos.push(cx + sx * width * side, y, cz + sz * width * side)
        // normals biased upwards so the clumps shade like the turf they stand in
        const nx = dx * 0.35
        const nz = dz * 0.35
        const inv = 1 / Math.hypot(nx, 1, nz)
        nor.push(nx * inv, inv, nz * inv)
        col.push(0.02 + 0.11 * shade, 0.035 + 0.16 * shade, 0.01 + 0.035 * shade)
      }
    }
    for (let r = 0; r < rows; r++) {
      const a = base + r * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setIndex(idx)
  return geo
}

interface ConiferGeometry {
  foliage: THREE.BufferGeometry
  trunk: THREE.BufferGeometry
}

/** A spruce-like conifer, 1 unit tall: layered drooping whorls of boughs on a tapered trunk. */
function buildConiferGeometry(seed: number, tiers: number, radial: number): ConiferGeometry {
  const rnd = mulberry32(seed)
  const pos: number[] = []
  const col: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const crownBase = 0.16 + rnd() * 0.06
  const maxR = 0.135 + rnd() * 0.035
  for (let k = 0; k < tiers; k++) {
    const f = k / tiers
    const y0 = crownBase + (1 - crownBase) * f
    const tierH = ((1 - crownBase) / tiers) * 2.7
    const R = (maxR * Math.pow(1 - f, 0.85) + 0.01) * (0.82 + rnd() * 0.36)
    const base = pos.length / 3
    const depthShade = 0.55 + 0.45 * f
    const twist = rnd() * Math.PI * 2
    // apex
    pos.push((rnd() - 0.5) * 0.01, Math.min(1, y0 + tierH), (rnd() - 0.5) * 0.01)
    col.push(0.5 * depthShade, 0.5 * depthShade, 0.5 * depthShade)
    uv.push(0.5, 1)
    for (let ring = 0; ring < 2; ring++) {
      for (let j = 0; j <= radial; j++) {
        const jj = j % radial
        const a = (jj / radial) * Math.PI * 2 + twist
        const h1 = hash2(jj, k, seed)
        const h2 = hash2(jj, k, seed + 5)
        const bough = jj % 2 === 0 ? 1 : 0.42 + 0.25 * hash2(jj, k, seed + 9)
        let r: number
        let y: number
        let shade: number
        if (ring === 0) {
          r = R * 0.42 * (0.85 + 0.3 * h2)
          y = y0 + tierH * 0.38
          shade = 0.5
        } else {
          r = R * bough * (0.8 + 0.4 * h1)
          y = y0 - R * (0.35 + 0.6 * h2) * bough
          shade = 0.85 + 0.45 * h1
        }
        pos.push(Math.cos(a) * r, y, Math.sin(a) * r)
        const s = shade * depthShade
        col.push(s, s * (1 + 0.06 * h2), s * 0.92)
        uv.push((j / radial) * 4, ring === 0 ? 0.6 : 0)
      }
    }
    const r0 = base + 1
    const r1 = base + 1 + (radial + 1)
    for (let j = 0; j < radial; j++) {
      idx.push(base, r0 + j + 1, r0 + j)
      idx.push(r0 + j, r0 + j + 1, r1 + j)
      idx.push(r0 + j + 1, r1 + j + 1, r1 + j)
    }
  }
  const foliage = new THREE.BufferGeometry()
  foliage.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  foliage.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  foliage.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  foliage.setIndex(idx)
  foliage.computeVertexNormals()

  const trunk = new THREE.CylinderGeometry(0.004, 0.024, 1, 8, 4)
  trunk.translate(0, 0.5, 0)
  const tuv = trunk.getAttribute('uv')
  for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tuv.getX(i) * 2, tuv.getY(i) * 10)
  return { foliage, trunk }
}

function buildBlobGeometry(
  seed: number,
  detail: number,
  roughness: number,
  flatten: number,
  withColor: boolean,
  smooth: boolean,
): THREE.BufferGeometry {
  const src = new THREE.IcosahedronGeometry(1, detail)
  const p = src.getAttribute('position')
  // Icosahedron vertices are duplicated per face; displace by direction so seams stay closed.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    const n =
      vnoise(x * 1.7 + 50 + seed, y * 1.7 + 50 + z * 1.3, PERIOD, PERIOD, seed) * 0.6 +
      vnoise(x * 4.1 + 90 + z * 2.2, y * 4.1 + 90 + seed, PERIOD, PERIOD, seed + 3) * 0.4
    const k = 1 + (n - 0.5) * roughness
    p.setXYZ(i, x * k, y * k * flatten, z * k)
  }
  src.computeVertexNormals()
  if (smooth) {
    // shared positions are duplicated per face, so derive soft normals from the direction
    const nrm = src.getAttribute('normal')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const y = p.getY(i) / (flatten * flatten)
      const z = p.getZ(i)
      const inv = 1 / (Math.hypot(x, y, z) || 1)
      nrm.setXYZ(i, nrm.getX(i) * 0.35 + x * inv * 0.65, nrm.getY(i) * 0.35 + y * inv * 0.65, nrm.getZ(i) * 0.35 + z * inv * 0.65)
    }
  }
  if (withColor) {
    const col = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const s = 0.55 + 0.45 * clamp01(p.getY(i) * 0.6 + 0.5) + (hash2(i, 3, seed) - 0.5) * 0.25
      col[i * 3] = s
      col[i * 3 + 1] = s * 1.05
      col[i * 3 + 2] = s * 0.85
    }
    src.setAttribute('color', new THREE.BufferAttribute(col, 3))
  }
  const uv = src.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 2)
  return src
}

/** Jagged ridgeline band used as a hazy mountain backdrop. */
function buildRidgeGeometry(radius: number, baseY: number, height: number, seed: number): THREE.BufferGeometry {
  const seg = 220
  const pos = new Float32Array((seg + 1) * 2 * 3)
  const idx: number[] = []
  for (let i = 0; i <= seg; i++) {
    const t = (i % seg) / seg
    const a = t * Math.PI * 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    const n =
      vnoise(t * 9, 0.5, 9, 4, seed) * 0.55 + vnoise(t * 27, 1.5, 27, 4, seed + 1) * 0.3 + vnoise(t * 81, 2.5, 81, 4, seed + 2) * 0.15
    pos.set([c * radius, baseY, s * radius], i * 6)
    pos.set([c * radius, baseY + height * (0.25 + n), s * radius], i * 6 + 3)
    if (i < seg) {
      const a0 = i * 2
      idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setIndex(idx)
  return geo
}

// ---------------------------------------------------------------------------
// Site assembly
// ---------------------------------------------------------------------------

const _dummy = new THREE.Object3D()
const _color = new THREE.Color()

const SITE_SEED = 4242
const HIGH_TUFTS = 26000
const LOW_TUFTS = 7000

/** The slow-to-compute parts of the site as plain arrays, so a worker can prepare them. */
export interface SiteData {
  mask: Uint8Array<ArrayBuffer>
  terrain: {
    position: Float32Array<ArrayBuffer>
    uv: Float32Array<ArrayBuffer>
    color: Float32Array<ArrayBuffer>
    normal: Float32Array<ArrayBuffer>
    index: Uint32Array<ArrayBuffer>
  }
  tuftMatrices: Float32Array<ArrayBuffer>
  tuftColors: Float32Array<ArrayBuffer>
  tuftCount: number
  /** Random numbers consumed while placing the grass. */
  randomDraws: number
}

export function computeSiteData(): SiteData {
  const source = mulberry32(SITE_SEED)
  let randomDraws = 0
  const rnd = (): number => {
    randomDraws++
    return source()
  }
  const tuftMatrices = new Float32Array(HIGH_TUFTS * 16)
  const tuftColors = new Float32Array(HIGH_TUFTS * 3)
  let placed = 0
  let guard = 0
  while (placed < HIGH_TUFTS && guard < HIGH_TUFTS * 8) {
    guard++
    const a = rnd() * Math.PI * 2
    const r = 5.5 + 46 * Math.pow(rnd(), 1.7)
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r + 2
    if (gravelMaskAt(x, z) > 0.2) continue
    const patch = fbm2(x / 7, z / 7, 2, 81)
    if (rnd() > 0.25 + patch * 1.1) continue
    const s = (0.16 + rnd() * 0.3) * (0.6 + patch * 0.9)
    _dummy.position.set(x, terrainHeight(x, z) - 0.01, z)
    _dummy.rotation.set(0, rnd() * Math.PI * 2, 0)
    _dummy.scale.set(s * (1.4 + rnd() * 0.8), s, s * (1.4 + rnd() * 0.8))
    _dummy.updateMatrix()
    _dummy.matrix.toArray(tuftMatrices, placed * 16)
    const dry = rnd() < 0.12 ? 1 : 0
    const tone = 0.7 + rnd() * 0.55
    _color.setRGB(tone * (1 + dry * 0.65), tone * (1 + dry * 0.25), tone * (1 - dry * 0.1))
    _color.toArray(tuftColors, placed * 3)
    placed++
  }
  const geo = buildTerrainGeometry()
  const read = (name: string): Float32Array<ArrayBuffer> => geo.getAttribute(name).array as Float32Array<ArrayBuffer>
  return {
    mask: buildMaskData(),
    terrain: {
      position: read('position'),
      uv: read('uv'),
      color: read('color'),
      normal: read('normal'),
      index: geo.getIndex()!.array as Uint32Array<ArrayBuffer>,
    },
    tuftMatrices,
    tuftColors,
    tuftCount: placed,
    randomDraws,
  }
}

export function buildSite(materials: HouseMaterialSet, data: SiteData = computeSiteData()): BuiltSite {
  const group = new THREE.Group()
  group.name = 'LandscapeEnvironment'
  const disposables: { dispose: () => void }[] = []
  const rnd = mulberry32(SITE_SEED)
  // the grass used this many numbers; skip them so everything after it lands in the same place
  for (let i = 0; i < data.randomDraws; i++) rnd()

  // --- Terrain with a gravel path / apron blended in the shader ---------------
  const mask = createMaskTexture(data.mask)
  disposables.push(mask)
  const terrainMat = materials.terrainGrass.clone()
  terrainMat.name = 'SiteTerrain'
  const gravelMap = materials.walkwayStone.map
  const gravelNormal = materials.walkwayStone.normalMap
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSiteMask = { value: mask }
    shader.uniforms.uGravelMap = { value: gravelMap }
    shader.uniforms.uGravelNormal = { value: gravelNormal }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSiteXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSiteXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uSiteMask;
        uniform sampler2D uGravelMap;
        uniform sampler2D uGravelNormal;
        varying vec2 vSiteXZ;
        float siteGravel = 0.0;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 muv = vSiteXZ / ${MASK_EXTENT.toFixed(1)} + 0.5;
          float inside = step( 0.0, muv.x ) * step( muv.x, 1.0 ) * step( 0.0, muv.y ) * step( muv.y, 1.0 );
          float m = texture2D( uSiteMask, muv ).r * inside;
          float breakup = texture2D( map, vSiteXZ * 0.37 ).g;
          siteGravel = smoothstep( 0.3, 0.6, m + ( breakup - 0.1 ) * 1.2 * step( 0.03, m ) * ( 1.0 - m ) );
          // large-scale tone variation hides the tiling of the turf texture
          float macro = dot( texture2D( map, vSiteXZ * 0.0193 ).rgb, vec3( 0.3333 ) );
          float macro2 = dot( texture2D( map, vSiteXZ * 0.0047 + 0.37 ).rgb, vec3( 0.3333 ) );
          diffuseColor.rgb *= mix( 0.7, 1.3, smoothstep( 0.02, 0.16, macro ) ) * mix( 0.8, 1.2, smoothstep( 0.03, 0.14, macro2 ) );
          vec3 gravelCol = texture2D( uGravelMap, vSiteXZ / ${TEXTURE_TILE.gravel.toFixed(2)} ).rgb;
          diffuseColor.rgb = mix( diffuseColor.rgb, gravelCol * 0.9, siteGravel );
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        THREE.ShaderChunk.normal_fragment_maps.replace(
          'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
          `vec3 mapN = mix( texture2D( normalMap, vNormalMapUv ).xyz, texture2D( uGravelNormal, vSiteXZ / ${TEXTURE_TILE.gravel.toFixed(2)} ).xyz, siteGravel ) * 2.0 - 1.0;`,
        ),
      )
  }
  terrainMat.customProgramCacheKey = () => 'site-terrain-v1'
  disposables.push(terrainMat)

  const terrainGeo = new THREE.BufferGeometry()
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(data.terrain.position, 3))
  terrainGeo.setAttribute('uv', new THREE.BufferAttribute(data.terrain.uv, 2))
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(data.terrain.color, 3))
  terrainGeo.setAttribute('normal', new THREE.BufferAttribute(data.terrain.normal, 3))
  terrainGeo.setIndex(new THREE.BufferAttribute(data.terrain.index, 1))
  disposables.push(terrainGeo)
  const terrain = new THREE.Mesh(terrainGeo, terrainMat)
  terrain.name = 'Terrain'
  terrain.receiveShadow = true
  group.add(terrain)

  // --- Grass tufts -------------------------------------------------------------
  const tuftGeo = buildTuftGeometry()
  disposables.push(tuftGeo)
  const tufts = new THREE.InstancedMesh(tuftGeo, materials.grassBlade, HIGH_TUFTS)
  tufts.name = 'GrassTufts'
  tufts.castShadow = false
  tufts.receiveShadow = true
  tufts.instanceMatrix = new THREE.InstancedBufferAttribute(data.tuftMatrices, 16)
  tufts.instanceColor = new THREE.InstancedBufferAttribute(data.tuftColors, 3)
  const tuftsPlaced = data.tuftCount
  tufts.count = tuftsPlaced
  group.add(tufts)

  // --- Conifers ----------------------------------------------------------------
  const variants = [buildConiferGeometry(7, 17, 14), buildConiferGeometry(19, 21, 12)]
  const farVariant = buildConiferGeometry(31, 9, 8)
  for (const v of [...variants, farVariant]) disposables.push(v.foliage, v.trunk)

  interface TreeSpot {
    x: number
    z: number
    h: number
  }
  const nearSpots: TreeSpot[] = []
  // Keep the four elevation view corridors and the default three-quarter view clear.
  const nearAllowed = (x: number, z: number): boolean => {
    if (Math.abs(x) < 10.5 || Math.abs(z) < 9.5) return false
    if (x > 0 && z > 0) return false
    if (Math.hypot(x, z) < 15) return false
    if (gravelMaskAt(x, z) > 0.05) return false
    return true
  }
  let guard = 0
  while (nearSpots.length < 22 && guard < 4000) {
    guard++
    const x = (rnd() - 0.5) * 84
    const z = (rnd() - 0.5) * 84
    if (!nearAllowed(x, z)) continue
    if (nearSpots.some((s) => Math.hypot(s.x - x, s.z - z) < 5)) continue
    nearSpots.push({ x, z, h: 9 + rnd() * 9 })
  }
  const farSpots: TreeSpot[] = []
  const HIGH_FAR = 420
  const LOW_FAR = 160
  guard = 0
  while (farSpots.length < HIGH_FAR && guard < 20000) {
    guard++
    const a = rnd() * Math.PI * 2
    const r = 48 + 330 * Math.pow(rnd(), 1.5)
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    if (gravelMaskAt(x, z) > 0.05) continue
    const grove = fbm2(x / 60, z / 60, 2, 91)
    if (rnd() > 0.2 + grove * 1.3) continue
    farSpots.push({ x, z, h: 10 + rnd() * 12 })
  }

  const instanceTrees = (
    geo: ConiferGeometry,
    spots: TreeSpot[],
    castShadow: boolean,
    name: string,
  ): { foliage: THREE.InstancedMesh; trunk: THREE.InstancedMesh } => {
    const foliage = new THREE.InstancedMesh(geo.foliage, materials.foliage, Math.max(1, spots.length))
    const trunk = new THREE.InstancedMesh(geo.trunk, materials.treeBark, Math.max(1, spots.length))
    foliage.name = `${name}_Foliage`
    trunk.name = `${name}_Trunks`
    spots.forEach((s, i) => {
      const wide = 0.85 + rnd() * 0.45
      _dummy.position.set(s.x, terrainHeight(s.x, s.z) - 0.15, s.z)
      _dummy.rotation.set((rnd() - 0.5) * 0.05, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.05)
      _dummy.scale.set(s.h * wide, s.h, s.h * wide)
      _dummy.updateMatrix()
      foliage.setMatrixAt(i, _dummy.matrix)
      trunk.setMatrixAt(i, _dummy.matrix)
      const tone = 0.7 + rnd() * 0.5
      _color.setRGB(tone * (0.9 + rnd() * 0.25), tone, tone * (0.8 + rnd() * 0.3))
      foliage.setColorAt(i, _color)
    })
    foliage.count = spots.length
    trunk.count = spots.length
    foliage.castShadow = castShadow
    trunk.castShadow = castShadow
    foliage.receiveShadow = true
    trunk.receiveShadow = true
    foliage.instanceMatrix.needsUpdate = true
    trunk.instanceMatrix.needsUpdate = true
    if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true
    group.add(foliage, trunk)
    return { foliage, trunk }
  }

  const nearA = instanceTrees(
    variants[0],
    nearSpots.filter((_, i) => i % 2 === 0),
    true,
    'NearConifersA',
  )
  const nearB = instanceTrees(
    variants[1],
    nearSpots.filter((_, i) => i % 2 === 1),
    true,
    'NearConifersB',
  )
  const far = instanceTrees(farVariant, farSpots, false, 'DistantForest')

  // --- Shrubs --------------------------------------------------------------------
  const shrubGeo = buildBlobGeometry(5, 2, 0.55, 0.78, true, true)
  disposables.push(shrubGeo)
  const shrubSpots: [number, number, number][] = [
    [-7.4, 5.6, 0.9],
    [-6.6, 6.6, 0.6],
    [7.6, 5.2, 0.8],
    [-7.8, -5.6, 1.0],
    [7.9, -5.8, 0.9],
    [8.6, -4.6, 0.6],
    [-3.6, 6.9, 0.55],
    [3.4, 7.0, 0.6],
    [-9.5, 0.5, 0.8],
    [9.6, 1.2, 0.7],
    [3.6, 15.2, 0.7],
    [-1.6, 13.4, 0.5],
    [9.6, 24, 0.9],
    [-12, 9, 1.1],
    [13, -9, 1.2],
    [-13.5, -8, 1.0],
  ]
  const shrubs = new THREE.InstancedMesh(shrubGeo, materials.foliage, shrubSpots.length)
  shrubs.name = 'Shrubs'
  shrubSpots.forEach(([x, z, s], i) => {
    _dummy.position.set(x, terrainHeight(x, z) + s * 0.42, z)
    _dummy.rotation.set(0, rnd() * Math.PI * 2, 0)
    _dummy.scale.set(s * (1 + rnd() * 0.3), s * (0.8 + rnd() * 0.3), s * (1 + rnd() * 0.3))
    _dummy.updateMatrix()
    shrubs.setMatrixAt(i, _dummy.matrix)
    const tone = 0.9 + rnd() * 0.5
    _color.setRGB(tone * 1.15, tone * 1.2, tone * 0.8)
    shrubs.setColorAt(i, _color)
  })
  shrubs.castShadow = true
  shrubs.receiveShadow = true
  group.add(shrubs)

  // --- Rocks ----------------------------------------------------------------------
  const rockGeo = buildBlobGeometry(12, 1, 0.7, 0.62, false, false)
  disposables.push(rockGeo)
  const rockSpots: [number, number, number][] = [
    [2.4, 8.4, 0.34],
    [2.9, 9.0, 0.2],
    [-2.3, 9.2, 0.28],
    [4.6, 16.5, 0.45],
    [6.9, 21.5, 0.3],
    [-8.6, 6.8, 0.5],
    [-9.2, 7.4, 0.26],
    [9.4, 6.2, 0.42],
    [10.5, -3.5, 0.55],
    [-10.6, -4.2, 0.6],
    [12.5, 30, 0.7],
    [-14, 17, 0.9],
    [15.5, 8.5, 0.5],
    [-4.5, -8.6, 0.4],
    [5.2, -9.4, 0.5],
  ]
  const rocks = new THREE.InstancedMesh(rockGeo, materials.rock, rockSpots.length)
  rocks.name = 'Rocks'
  rockSpots.forEach(([x, z, s], i) => {
    _dummy.position.set(x, terrainHeight(x, z) + s * 0.18, z)
    _dummy.rotation.set((rnd() - 0.5) * 0.5, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.5)
    _dummy.scale.set(s * (1 + rnd() * 0.5), s * (0.7 + rnd() * 0.4), s * (1 + rnd() * 0.5))
    _dummy.updateMatrix()
    rocks.setMatrixAt(i, _dummy.matrix)
    const tone = 0.75 + rnd() * 0.4
    _color.setRGB(tone, tone * 0.98, tone * 0.94)
    rocks.setColorAt(i, _color)
  })
  rocks.castShadow = true
  rocks.receiveShadow = true
  group.add(rocks)

  // --- Hazy ridgelines ---------------------------------------------------------------
  const ridgeNearGeo = buildRidgeGeometry(1500, -40, 210, 3)
  const ridgeFarGeo = buildRidgeGeometry(2300, -40, 520, 8)
  const ridgeNearMat = new THREE.MeshBasicMaterial({ color: 0x6f8296, fog: false, side: THREE.DoubleSide })
  const ridgeFarMat = new THREE.MeshBasicMaterial({ color: 0x8fa3b8, fog: false, side: THREE.DoubleSide })
  disposables.push(ridgeNearGeo, ridgeFarGeo, ridgeNearMat, ridgeFarMat)
  const ridgeFar = new THREE.Mesh(ridgeFarGeo, ridgeFarMat)
  const ridgeNear = new THREE.Mesh(ridgeNearGeo, ridgeNearMat)
  ridgeFar.name = 'RidgelineFar'
  ridgeNear.name = 'RidgelineNear'
  ridgeFar.renderOrder = -2
  ridgeNear.renderOrder = -1
  group.add(ridgeFar, ridgeNear)

  const setQuality = (quality: SiteQuality): void => {
    tufts.count = quality === 'high' ? tuftsPlaced : Math.min(tuftsPlaced, LOW_TUFTS)
    const farCount = quality === 'high' ? farSpots.length : Math.min(farSpots.length, LOW_FAR)
    far.foliage.count = farCount
    far.trunk.count = farCount
  }

  const setAtmosphere = (haze: THREE.Color): void => {
    ridgeFarMat.color.copy(haze).multiplyScalar(0.96)
    ridgeNearMat.color.copy(haze).multiplyScalar(0.8)
    ridgeNearMat.color.b *= 1.06
  }

  return {
    group,
    heightAt: terrainHeight,
    setQuality,
    setAtmosphere,
    dispose: () => {
      for (const d of disposables) d.dispose()
      for (const m of [tufts, shrubs, rocks, far.foliage, far.trunk, nearA.foliage, nearA.trunk, nearB.foliage, nearB.trunk]) {
        m.dispose()
      }
    },
    stats: {
      grassTufts: tuftsPlaced,
      nearTrees: nearSpots.length,
      farTrees: farSpots.length,
      shrubs: shrubSpots.length,
      rocks: rockSpots.length,
    },
  }
}

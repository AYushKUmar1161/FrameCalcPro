import * as THREE from 'three'

/**
 * Pure-JS procedural PBR texture baking.
 *
 * Every surface is described by a per-texel function that returns albedo (sRGB),
 * height, roughness and ambient occlusion. The baker turns the height field into a
 * tangent-space normal map with a wrapping Sobel filter, and packs AO / roughness /
 * metalness into one linear "ORM" texture (R = AO, G = roughness, B = metalness),
 * which is the channel layout three.js reads for aoMap / roughnessMap / metalnessMap.
 *
 * Nothing here touches the DOM, so it also runs under Node (unit tests).
 */

// ---------------------------------------------------------------------------
// Deterministic noise primitives (all tileable)
// ---------------------------------------------------------------------------

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

const wrapInt = (n: number, m: number): number => ((n % m) + m) % m

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

/** Periodic value noise. `px`/`py` are the integer periods in lattice cells. */
export function vnoise(x: number, y: number, px: number, py: number, seed: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const xa = wrapInt(x0, px)
  const xb = wrapInt(x0 + 1, px)
  const ya = wrapInt(y0, py)
  const yb = wrapInt(y0 + 1, py)
  const a = hash2(xa, ya, seed)
  const b = hash2(xb, ya, seed)
  const c = hash2(xa, yb, seed)
  const d = hash2(xb, yb, seed)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

/** Periodic fractal noise in [0, 1]. */
export function fbm(x: number, y: number, px: number, py: number, octaves: number, seed: number): number {
  let amp = 0.5
  let sum = 0
  let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(x, y, px, py, seed + o * 31)
    norm += amp
    amp *= 0.5
    x *= 2
    y *= 2
    px *= 2
    py *= 2
  }
  return sum / norm
}

export interface WorleyResult {
  f1: number
  f2: number
  id: number
}

/** Periodic cellular noise (distance to nearest / second nearest feature point). */
export function worley(x: number, y: number, px: number, py: number, seed: number, out: WorleyResult): void {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  let f1 = 9
  let f2 = 9
  let id = 0
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = x0 + i
      const cy = y0 + j
      const wx = wrapInt(cx, px)
      const wy = wrapInt(cy, py)
      const jx = hash2(wx, wy, seed)
      const jy = hash2(wx, wy, seed + 101)
      const dx = cx + 0.15 + jx * 0.7 - x
      const dy = cy + 0.15 + jy * 0.7 - y
      const d = dx * dx + dy * dy
      if (d < f1) {
        f2 = f1
        f1 = d
        id = hash2(wx, wy, seed + 211)
      } else if (d < f2) {
        f2 = d
      }
    }
  }
  out.f1 = Math.sqrt(f1)
  out.f2 = Math.sqrt(f2)
  out.id = id
}

// ---------------------------------------------------------------------------
// Baker
// ---------------------------------------------------------------------------

export interface Texel {
  /** Albedo, sRGB 0..255 */
  r: number
  g: number
  b: number
  /** Height 0..1 */
  h: number
  /** Roughness 0..1 */
  rough: number
  /** Ambient occlusion 0..1 */
  ao: number
  /** Metalness 0..1 */
  metal: number
}

export type TexelFn = (u: number, v: number, t: Texel) => void

export interface PBRTextures {
  map: THREE.DataTexture
  normalMap: THREE.DataTexture
  ormMap: THREE.DataTexture
}

export interface BakeOptions {
  /** Relief depth as a fraction of the tile size along U and V (physical height / tile length). */
  depthU: number
  depthV: number
  /** Extra darkening of cavities derived from the height field (0 = off). */
  cavity?: number
  anisotropy?: number
}

function makeTexture(data: Uint8Array, size: number, srgb: boolean, anisotropy: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = anisotropy
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

const toByte = (x: number): number => (x <= 0 ? 0 : x >= 255 ? 255 : Math.round(x))

export function bakePBR(size: number, fn: TexelFn, opts: BakeOptions): PBRTextures {
  const n = size * size
  const color = new Uint8Array(n * 4)
  const normal = new Uint8Array(n * 4)
  const orm = new Uint8Array(n * 4)
  const height = new Float32Array(n)
  const aoBuf = new Float32Array(n)
  const t: Texel = { r: 128, g: 128, b: 128, h: 0.5, rough: 0.8, ao: 1, metal: 0 }

  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size
      t.r = 128
      t.g = 128
      t.b = 128
      t.h = 0.5
      t.rough = 0.8
      t.ao = 1
      t.metal = 0
      fn(u, v, t)
      const i = y * size + x
      const o = i * 4
      color[o] = toByte(t.r)
      color[o + 1] = toByte(t.g)
      color[o + 2] = toByte(t.b)
      color[o + 3] = 255
      height[i] = t.h
      aoBuf[i] = t.ao
      orm[o + 1] = toByte(t.rough * 255)
      orm[o + 2] = toByte(t.metal * 255)
      orm[o + 3] = 255
    }
  }

  // Optional cavity AO: compare each texel to a blurred copy of the height field.
  let blurred: Float32Array | null = null
  const cavity = opts.cavity ?? 0
  if (cavity > 0) {
    const rad = Math.max(2, Math.round(size / 128))
    const tmp = new Float32Array(n)
    blurred = new Float32Array(n)
    const win = rad * 2 + 1
    for (let y = 0; y < size; y++) {
      let acc = 0
      for (let k = -rad; k <= rad; k++) acc += height[y * size + wrapInt(k, size)]
      for (let x = 0; x < size; x++) {
        tmp[y * size + x] = acc / win
        acc += height[y * size + wrapInt(x + rad + 1, size)] - height[y * size + wrapInt(x - rad, size)]
      }
    }
    for (let x = 0; x < size; x++) {
      let acc = 0
      for (let k = -rad; k <= rad; k++) acc += tmp[wrapInt(k, size) * size + x]
      for (let y = 0; y < size; y++) {
        blurred[y * size + x] = acc / win
        acc += tmp[wrapInt(y + rad + 1, size) * size + x] - tmp[wrapInt(y - rad, size) * size + x]
      }
    }
  }

  // Sobel -> tangent-space normal (OpenGL convention: +Y follows +V).
  const ku = opts.depthU * size * 0.125
  const kv = opts.depthV * size * 0.125
  for (let y = 0; y < size; y++) {
    const ym = wrapInt(y - 1, size) * size
    const yc = y * size
    const yp = wrapInt(y + 1, size) * size
    for (let x = 0; x < size; x++) {
      const xm = wrapInt(x - 1, size)
      const xp = wrapInt(x + 1, size)
      const tl = height[yp + xm]
      const tc = height[yp + x]
      const tr = height[yp + xp]
      const ml = height[yc + xm]
      const mr = height[yc + xp]
      const bl = height[ym + xm]
      const bc = height[ym + x]
      const br = height[ym + xp]
      const dx = tr + 2 * mr + br - (tl + 2 * ml + bl)
      const dy = tl + 2 * tc + tr - (bl + 2 * bc + br)
      let nx = -dx * ku
      let ny = -dy * kv
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1)
      nx *= inv
      ny *= inv
      const i = yc + x
      const o = i * 4
      normal[o] = toByte((nx * 0.5 + 0.5) * 255)
      normal[o + 1] = toByte((ny * 0.5 + 0.5) * 255)
      normal[o + 2] = toByte((inv * 0.5 + 0.5) * 255)
      normal[o + 3] = 255
      let ao = aoBuf[i]
      if (blurred) ao *= 1 - clamp01((blurred[i] - height[i]) * cavity)
      orm[o] = toByte(clamp01(ao) * 255)
    }
  }

  const aniso = opts.anisotropy ?? 8
  return {
    map: makeTexture(color, size, true, aniso),
    normalMap: makeTexture(normal, size, false, aniso),
    ormMap: makeTexture(orm, size, false, aniso),
  }
}

/** Bakes a colour-only sRGB texture (no relief). */
export function bakeColor(size: number, fn: TexelFn, repeat = false): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  const t: Texel = { r: 0, g: 0, b: 0, h: 0, rough: 0, ao: 1, metal: 0 }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      fn((x + 0.5) / size, (y + 0.5) / size, t)
      const o = (y * size + x) * 4
      data[o] = toByte(t.r)
      data[o + 1] = toByte(t.g)
      data[o + 2] = toByte(t.b)
      data[o + 3] = 255
    }
  }
  const tex = makeTexture(data, size, true, 4)
  if (!repeat) {
    tex.wrapS = THREE.ClampToEdgeWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
  }
  return tex
}

// ---------------------------------------------------------------------------
// Surface definitions
// ---------------------------------------------------------------------------

type RGB = readonly [number, number, number]

function setMix(t: Texel, a: RGB, b: RGB, k: number): void {
  t.r = a[0] + (b[0] - a[0]) * k
  t.g = a[1] + (b[1] - a[1]) * k
  t.b = a[2] + (b[2] - a[2]) * k
}

function blendTo(t: Texel, c: RGB, k: number): void {
  t.r += (c[0] - t.r) * k
  t.g += (c[1] - t.g) * k
  t.b += (c[2] - t.b) * k
}

const wrapDelta = (d: number): number => d - Math.round(d)

export interface WoodOptions {
  seed: number
  light: RGB
  dark: RGB
  grey: RGB
  /** 0..1 amount of silver-grey weathering */
  weathering: number
  /** number of drying checks (cracks) in the tile */
  checks: number
  knots: number
  /** tile aspect: physical length along U divided by length along V */
  aspect: number
}

/**
 * Peeled / sawn timber. U runs along the grain.
 */
export function woodSurface(o: WoodOptions): TexelFn {
  const rnd = mulberry32(o.seed * 7919 + 13)
  const checks: { u0: number; v0: number; len: number; width: number }[] = []
  for (let i = 0; i < o.checks; i++) {
    checks.push({ u0: rnd(), v0: rnd(), len: 0.25 + rnd() * 0.55, width: 0.004 + rnd() * 0.007 })
  }
  const knots: { u0: number; v0: number; r: number }[] = []
  for (let i = 0; i < o.knots; i++) {
    knots.push({ u0: rnd(), v0: rnd(), r: 0.018 + rnd() * 0.022 })
  }
  return (u, v, t) => {
    const warp = fbm(u * 3, v * 4, 3, 4, 3, o.seed)
    // grain deflection around knots
    let kd = 0
    let knotCore = 0
    let knotRing = 0
    for (let i = 0; i < knots.length; i++) {
      const k = knots[i]
      const du = wrapDelta(u - k.u0) * o.aspect
      const dv = wrapDelta(v - k.v0)
      const d = Math.sqrt(du * du * 0.35 + dv * dv) / k.r
      if (d < 4) {
        const f = 1 - d / 4
        kd += f * f * Math.sign(dv || 1) * 0.5
        if (d < 1.6) knotRing = Math.max(knotRing, (1 - d / 1.6) * (0.5 + 0.5 * Math.sin(d * 14)))
        if (d < 0.8) knotCore = Math.max(knotCore, smoothstep(0.8, 0.35, d))
      }
    }
    const fibre = fbm(u * 7, v * 110 + kd * 6, 7, 110, 3, o.seed + 5)
    const broad = vnoise(u * 2, v * 26 + kd * 3, 2, 26, o.seed + 9)
    const ring = 0.5 + 0.5 * Math.sin((v * 22 + warp * 2.6 + kd * 1.4) * Math.PI * 2)
    const tone = clamp01(0.42 * fibre + 0.3 * broad + 0.28 * ring * ring)

    setMix(t, o.dark, o.light, tone)
    const greyMask = smoothstep(0.38, 0.72, fbm(u * 2, v * 3, 2, 3, 4, o.seed + 20)) * o.weathering
    blendTo(t, o.grey, greyMask * (0.55 + 0.45 * fibre))
    // darker latewood lines
    const late = smoothstep(0.82, 1, ring) * 0.22
    t.r *= 1 - late
    t.g *= 1 - late * 1.1
    t.b *= 1 - late * 1.2

    let crack = 0
    for (let i = 0; i < checks.length; i++) {
      const c = checks[i]
      const du = Math.abs(wrapDelta(u - c.u0))
      const half = c.len * 0.5
      if (du < half) {
        const path = c.v0 + 0.02 * (vnoise(u * 9, i * 3.7, 9, 64, o.seed + 33) - 0.5)
        const dv = Math.abs(wrapDelta(v - path))
        const k = du / half
        const w = c.width * (1 - k * k)
        if (dv < w) crack = Math.max(crack, 1 - smoothstep(w * 0.25, w, dv))
      }
    }
    if (knotRing > 0) {
      t.r *= 1 - knotRing * 0.25
      t.g *= 1 - knotRing * 0.3
      t.b *= 1 - knotRing * 0.35
    }
    if (knotCore > 0) blendTo(t, [58, 38, 24], knotCore * 0.85)
    if (crack > 0) blendTo(t, [34, 24, 17], crack * 0.9)

    t.h = clamp01(0.55 + (fibre - 0.5) * 0.3 + (ring - 0.5) * 0.08 - crack * 0.55 - knotCore * 0.1)
    t.rough = clamp01(0.7 + (1 - tone) * 0.14 + greyMask * 0.1 + crack * 0.2)
    t.ao = 1 - crack * 0.65
  }
}

/** Log end grain: growth rings, heartwood, radial drying checks. Not tiled. */
export function endGrainSurface(seed: number): TexelFn {
  const rnd = mulberry32(seed * 131 + 7)
  const cracks: { a: number; r0: number; w: number }[] = []
  for (let i = 0; i < 6; i++) cracks.push({ a: rnd() * Math.PI * 2, r0: rnd() * 0.35, w: 0.012 + rnd() * 0.02 })
  const ox = (rnd() - 0.5) * 0.12
  const oy = (rnd() - 0.5) * 0.12
  return (u, v, t) => {
    const dx = u - 0.5 - ox
    const dy = v - 0.5 - oy
    const edge = Math.sqrt((u - 0.5) * (u - 0.5) + (v - 0.5) * (v - 0.5)) * 2
    const ang = Math.atan2(dy, dx)
    const warp = fbm(u * 5, v * 5, 5, 5, 3, seed)
    const rr = Math.sqrt(dx * dx + dy * dy) * 2 * (1 + 0.1 * (warp - 0.5)) + 0.012 * Math.sin(ang * 3 + seed)
    const rings = 0.5 + 0.5 * Math.sin(rr * Math.PI * 2 * 19)
    const late = rings * rings * rings
    const heart = smoothstep(0.6, 0.05, rr)
    setMix(t, [186, 152, 108], [132, 96, 60], clamp01(late * 0.55 + heart * 0.4))
    const grey = fbm(u * 6, v * 6, 6, 6, 3, seed + 3)
    blendTo(t, [150, 142, 128], 0.3 * grey)
    let crack = 0
    for (let i = 0; i < cracks.length; i++) {
      const c = cracks[i]
      if (rr < c.r0) continue
      let da = ang - c.a - 0.12 * Math.sin(rr * 5 + i)
      da = Math.atan2(Math.sin(da), Math.cos(da))
      const arc = Math.abs(da) * rr
      const w = c.w * smoothstep(c.r0, 1, rr)
      if (arc < w) crack = Math.max(crack, 1 - smoothstep(w * 0.2, w, arc))
    }
    blendTo(t, [36, 26, 18], crack * 0.9)
    const rim = smoothstep(0.86, 0.98, edge)
    blendTo(t, [74, 54, 38], rim * 0.75)
    t.h = clamp01(0.55 + (rings - 0.5) * 0.18 - crack * 0.5 + (grey - 0.5) * 0.1)
    t.rough = 0.86 + crack * 0.1
    t.ao = 1 - crack * 0.6 - rim * 0.15
  }
}

/** Deck boards. U runs along the boards; the tile holds `boards` boards across V. */
export function plankSurface(seed: number, boards: number): TexelFn {
  return (u, v, t) => {
    const pv = v * boards
    const row = Math.floor(pv)
    const fv = pv - row
    const rowHash = hash2(row, 3, seed)
    const uu = u + rowHash
    const seg = wrapInt(Math.floor(uu * 2), 2)
    const jointDist = Math.abs(wrapDelta(uu * 2)) * 0.5
    const boardTone = hash2(row, seg, seed + 1)
    const fibre = fbm(u * 9 + rowHash * 7, v * boards * 16, 9, boards * 16, 3, seed + 5)
    const warp = fbm(u * 2 + rowHash * 3, v * boards, 2, boards, 2, seed + 8)
    const band = 0.5 + 0.5 * Math.sin((fv * 3.2 + warp * 3 + boardTone * 5) * Math.PI * 2)
    const tone = clamp01(0.5 * fibre + 0.3 * band + 0.2 * boardTone)
    setMix(t, [98, 76, 56], [158, 130, 98], tone)
    const greyMask = smoothstep(0.35, 0.7, fbm(u * 3, v * 3, 3, 3, 3, seed + 20))
    blendTo(t, [146, 140, 130], greyMask * 0.5)
    const k = 0.86 + boardTone * 0.24
    t.r *= k
    t.g *= k
    t.b *= k
    const edgeV = Math.min(fv, 1 - fv)
    const gap = 1 - smoothstep(0.012, 0.035, edgeV)
    const joint = 1 - smoothstep(0.0006, 0.0016, jointDist)
    const g = Math.max(gap, joint)
    // nail heads on a joist grid
    const nu = Math.abs(wrapDelta(u * 5)) / 5
    const nv = Math.min(Math.abs(fv - 0.22), Math.abs(fv - 0.78)) / boards
    const nail = 1 - smoothstep(0.0008, 0.0018, Math.sqrt(nu * nu * 9 + nv * nv))
    blendTo(t, [22, 16, 12], g * 0.92)
    blendTo(t, [48, 44, 42], nail * 0.8)
    t.h = clamp01(0.62 + (fibre - 0.5) * 0.25 + Math.sin(fv * Math.PI) * 0.08 - g * 0.62 - nail * 0.12)
    t.rough = clamp01(0.78 + (1 - tone) * 0.1 + greyMask * 0.08)
    t.ao = 1 - g * 0.7
  }
}

/** Hand-split cedar shakes laid in staggered courses. V runs up the slope. */
export function shingleSurface(seed: number, rows: number, cols: number): TexelFn {
  const jit = (c: number, r: number): number => (hash2(wrapInt(c, cols), r, seed + 17) - 0.5) * 0.5
  return (u, v, t) => {
    const pv = v * rows
    let row = Math.floor(pv)
    let fv = pv - row
    // uneven butt line: the lower strip of a course may still belong to the course below
    const x0 = u * cols + hash2(row, 7, seed) * 3.37
    let col = Math.floor(x0)
    let fx = x0 - col
    let bl = jit(col, row)
    let br = 1 + jit(col + 1, row)
    if (fx < bl) {
      col -= 1
      fx += 1
      bl = jit(col, row)
      br = 1 + jit(col + 1, row)
    } else if (fx > br) {
      col += 1
      fx -= 1
      bl = jit(col, row)
      br = 1 + jit(col + 1, row)
    }
    let idc = wrapInt(col, cols)
    const butt = (hash2(idc, row, seed + 3) - 0.5) * 0.16
    let underlap = 0
    if (fv < butt) {
      // exposed top of the course below
      underlap = 1
      row = wrapInt(row - 1, rows)
      fv += 1
      const x1 = u * cols + hash2(row, 7, seed) * 3.37
      col = Math.floor(x1)
      fx = x1 - col
      bl = jit(col, row)
      br = 1 + jit(col + 1, row)
      if (fx < bl) {
        col -= 1
        fx += 1
        bl = jit(col, row)
        br = 1 + jit(col + 1, row)
      } else if (fx > br) {
        col += 1
        fx -= 1
        bl = jit(col, row)
        br = 1 + jit(col + 1, row)
      }
      idc = wrapInt(col, cols)
    }
    const width = br - bl
    const s = (fx - bl) / width
    const idTone = hash2(idc, row, seed + 1)
    const idHue = hash2(idc, row, seed + 2)
    const up = fv - (underlap ? (hash2(idc, row, seed + 3) - 0.5) * 0.16 : butt)
    const fibre = fbm(u * cols * 12, v * rows * 2, cols * 12, rows * 2, 3, seed + 5)
    const split = vnoise(u * cols * 5, row * 1.3, cols * 5, 97, seed + 6)
    setMix(t, [58, 52, 48], [118, 108, 96], clamp01(0.25 + idTone * 0.5 + (fibre - 0.5) * 0.5))
    if (idHue > 0.72) blendTo(t, [112, 88, 64], (idHue - 0.72) * 2.2)
    else if (idHue < 0.1) blendTo(t, [84, 92, 70], 0.4)
    // side gaps
    const edge = Math.min(s, 1 - s) * width
    const gap = 1 - smoothstep(0.012, 0.035, edge)
    // contact shadow cast by the butt of the course above
    const shade = smoothstep(0.78, 1.02, up)
    // lit butt edge
    const lip = (1 - smoothstep(0.0, 0.06, up)) * (1 - underlap)
    const groove = smoothstep(0.72, 0.9, split) * 0.5
    const k = (1 - shade * 0.55) * (1 + lip * 0.12) * (1 - groove * 0.3)
    t.r *= k
    t.g *= k
    t.b *= k
    blendTo(t, [16, 14, 13], gap * 0.92)
    t.h = clamp01(0.2 + 0.62 * (1 - clamp01(up)) + (fibre - 0.5) * 0.12 - groove * 0.1 + (idTone - 0.5) * 0.1 - gap * 0.5)
    t.rough = clamp01(0.86 + (fibre - 0.5) * 0.12)
    t.ao = (1 - gap * 0.7) * (1 - shade * 0.5)
  }
}

/** Natural stone face (for individually modelled stones). */
export function stoneSurface(seed: number): TexelFn {
  const w: WorleyResult = { f1: 0, f2: 0, id: 0 }
  return (u, v, t) => {
    const n1 = fbm(u * 4, v * 4, 4, 4, 5, seed)
    const n2 = fbm(u * 18, v * 18, 18, 18, 3, seed + 3)
    const speck = vnoise(u * 90, v * 90, 90, 90, seed + 4)
    setMix(t, [118, 118, 120], [152, 144, 132], smoothstep(0.35, 0.7, n1))
    blendTo(t, [84, 86, 92], smoothstep(0.5, 0.85, n2) * 0.5)
    const rust = smoothstep(0.62, 0.8, fbm(u * 3, v * 3, 3, 3, 3, seed + 9))
    blendTo(t, [150, 118, 88], rust * 0.4)
    const lichen = smoothstep(0.66, 0.78, fbm(u * 6, v * 6, 6, 6, 4, seed + 12))
    blendTo(t, [156, 160, 132], lichen * 0.45)
    const sp = (speck - 0.5) * 26
    t.r += sp
    t.g += sp
    t.b += sp
    worley(u * 5, v * 5, 5, 5, seed + 30, w)
    const fracture = 1 - smoothstep(0.0, 0.035, w.f2 - w.f1)
    blendTo(t, [60, 58, 58], fracture * 0.5)
    t.h = clamp01(0.5 + (n1 - 0.5) * 0.6 + (n2 - 0.5) * 0.3 - fracture * 0.25 + w.id * 0.12)
    t.rough = clamp01(0.86 + (n2 - 0.5) * 0.15 - lichen * 0.05)
    t.ao = 1 - fracture * 0.4
  }
}

/** Crushed stone / pea gravel. */
export function gravelSurface(seed: number, scale: number): TexelFn {
  const w: WorleyResult = { f1: 0, f2: 0, id: 0 }
  const w2: WorleyResult = { f1: 0, f2: 0, id: 0 }
  return (u, v, t) => {
    worley(u * scale, v * scale, scale, scale, seed, w)
    worley(u * scale * 2.5, v * scale * 2.5, Math.round(scale * 2.5), Math.round(scale * 2.5), seed + 50, w2)
    const dirt = fbm(u * 6, v * 6, 6, 6, 4, seed + 7)
    const big = w.id > 0.45
    const dome = big ? clamp01(1 - w.f1 * 1.9) : clamp01(1 - w2.f1 * 1.9) * 0.6
    const id = big ? w.id : w2.id
    if (id < 0.3) setMix(t, [112, 108, 102], [156, 150, 140], id / 0.3)
    else if (id < 0.75) setMix(t, [128, 116, 98], [164, 150, 126], (id - 0.3) / 0.45)
    else setMix(t, [84, 82, 84], [118, 104, 92], (id - 0.75) / 0.25)
    const between = 1 - smoothstep(0.05, 0.45, dome)
    blendTo(t, [70, 60, 48], between * 0.8)
    blendTo(t, [96, 82, 62], smoothstep(0.5, 0.8, dirt) * 0.35)
    t.h = clamp01(0.15 + dome * 0.75 + (dirt - 0.5) * 0.15)
    t.rough = 0.9
    t.ao = 1 - between * 0.55
  }
}

/** Meadow turf seen from above. */
export function grassSurface(seed: number): TexelFn {
  return (u, v, t) => {
    const hi = fbm(u * 120, v * 120, 120, 120, 2, seed)
    const streak = fbm(u * 60 + hi * 2, v * 180, 60, 180, 2, seed + 2)
    const mid = fbm(u * 14, v * 14, 14, 14, 4, seed + 4)
    const low = fbm(u * 4, v * 4, 4, 4, 3, seed + 6)
    const tone = clamp01(0.4 * hi + 0.25 * streak + 0.35 * mid)
    setMix(t, [42, 58, 26], [104, 122, 54], tone)
    blendTo(t, [136, 128, 74], smoothstep(0.52, 0.8, low) * 0.45)
    blendTo(t, [84, 68, 46], smoothstep(0.7, 0.86, fbm(u * 9, v * 9, 9, 9, 3, seed + 9)) * 0.55)
    t.h = clamp01(0.3 + hi * 0.4 + streak * 0.3)
    t.rough = 0.92
    t.ao = 0.75 + 0.25 * tone
  }
}

/** Conifer bark: vertical plated ridges. V runs up the trunk. */
export function barkSurface(seed: number): TexelFn {
  const w: WorleyResult = { f1: 0, f2: 0, id: 0 }
  return (u, v, t) => {
    const warp = fbm(u * 4, v * 4, 4, 4, 3, seed) - 0.5
    worley(u * 12 + warp * 0.8, v * 3, 12, 3, seed + 1, w)
    const plate = smoothstep(0.02, 0.3, w.f2 - w.f1)
    const fine = fbm(u * 40, v * 10, 40, 10, 3, seed + 2)
    setMix(t, [38, 29, 23], [112, 88, 68], clamp01(plate * 0.75 + (fine - 0.5) * 0.5))
    blendTo(t, [120, 116, 108], w.id * 0.25 * plate)
    t.h = clamp01(plate * 0.8 + fine * 0.2)
    t.rough = 0.95
    t.ao = 0.45 + 0.55 * plate
  }
}

/** Needle foliage mass. */
export function foliageSurface(seed: number): TexelFn {
  return (u, v, t) => {
    const a = fbm(u * 10 + v * 3, v * 40, 10, 40, 3, seed)
    const b = fbm(u * 6, v * 6, 6, 6, 3, seed + 3)
    const c = vnoise(u * 80, v * 80, 80, 80, seed + 5)
    const tone = clamp01(a * 0.55 + b * 0.25 + c * 0.2)
    setMix(t, [16, 30, 16], [68, 92, 44], tone)
    blendTo(t, [96, 104, 52], smoothstep(0.7, 0.95, tone) * 0.5)
    t.h = clamp01(a * 0.6 + c * 0.4)
    t.rough = 0.85
    t.ao = 0.4 + 0.6 * tone
  }
}

/** Worn painted / oxidised metal micro-variation. */
export function metalSurface(seed: number): TexelFn {
  return (u, v, t) => {
    const n = fbm(u * 8, v * 8, 8, 8, 4, seed)
    const brush = fbm(u * 3, v * 120, 3, 120, 2, seed + 2)
    const pit = smoothstep(0.68, 0.82, fbm(u * 24, v * 24, 24, 24, 3, seed + 5))
    setMix(t, [150, 150, 152], [205, 205, 206], clamp01(0.5 + (n - 0.5) * 0.8))
    blendTo(t, [120, 92, 70], pit * 0.5)
    t.h = clamp01(0.6 + (brush - 0.5) * 0.15 - pit * 0.4)
    t.rough = clamp01(0.38 + (n - 0.5) * 0.3 + pit * 0.4 + (brush - 0.5) * 0.15)
    t.metal = 1 - pit * 0.6
    t.ao = 1 - pit * 0.3
  }
}

/**
 * Blurry view into a lived-in room: timber walls, a lamp, curtains at the sides.
 * Used both as albedo and as emissive map so the windows glow at dusk.
 */
export function interiorSurface(seed: number): TexelFn {
  return (u, v, t) => {
    const n = fbm(u * 6, v * 6, 6, 6, 3, seed)
    // back wall: horizontal log courses, falling off towards the ceiling and floor
    const course = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 7)
    const wall = 0.3 + 0.7 * Math.sin(clamp01(v) * Math.PI)
    let r = (92 + course * 22) * wall
    let g = (62 + course * 16) * wall
    let b = (38 + course * 9) * wall
    // lamp glow
    const lx = u - 0.66
    const ly = v - 0.58
    const lamp = Math.exp(-(lx * lx * 9 + ly * ly * 14))
    r += lamp * 190
    g += lamp * 140
    b += lamp * 70
    // lampshade
    if (Math.abs(lx) < 0.07 && ly > -0.04 && ly < 0.09) {
      r = 255
      g = 222
      b = 160
    }
    // furniture silhouette
    const sofa = smoothstep(0.3, 0.26, v) * smoothstep(0.08, 0.14, u) * smoothstep(0.62, 0.55, u)
    r *= 1 - sofa * 0.7
    g *= 1 - sofa * 0.72
    b *= 1 - sofa * 0.7
    // curtains
    const side = Math.min(u, 1 - u)
    const curtain = 1 - smoothstep(0.1, 0.16, side)
    if (curtain > 0) {
      const fold = 0.55 + 0.45 * Math.sin(side * 150)
      const cr = 150 * fold
      const cg = 122 * fold
      const cb = 92 * fold
      r += (cr - r) * curtain
      g += (cg - g) * curtain
      b += (cb - b) * curtain
    }
    const k = 0.85 + n * 0.3
    t.r = r * k
    t.g = g * k
    t.b = b * k
  }
}

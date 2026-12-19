import * as THREE from 'three'
import {
  bakeHouseTexturesAsync,
  createHouseMaterials,
  disposeHouseMaterials,
  type HouseMaterialOptions,
  type HouseMaterialSet,
  type HouseTextureSet,
} from '../materials/HouseMaterials'
import { buildRusticLogHouse, disposeHouseModel, type BuiltHouseModel } from '../geometry/RusticLogHouseModel'
import { computeSiteData, type SiteData } from '../environment/Site'
import { assignBuildOrder, type BuildOrderSummary } from './buildOrder'
import { mergeHouseForStory } from './mergeHouse'

type LightAnchors = BuiltHouseModel['lightAnchors']
type Vec3 = [number, number, number]

/** Everything the scene needs before it can light and draw the house. */
export interface StoryHouse {
  materials: HouseMaterialSet
  group: THREE.Group
  buildOrder: BuildOrderSummary
  lightAnchors: LightAnchors
  siteData: SiteData
  dispose: () => void
}

interface PackedTexture {
  data: Uint8Array<ArrayBuffer>
  size: number
  wrap: THREE.Wrapping
  colorSpace: string
  anisotropy: number
}

type PackedTextureSet = Record<string, PackedTexture | { map: PackedTexture; normalMap: PackedTexture; ormMap: PackedTexture }>

interface PackedArray {
  array: THREE.TypedArray
  itemSize: number
  normalized: boolean
}

interface PackedMesh {
  /** Keys into `HouseMaterialSet`. */
  materials: string[]
  multiMaterial: boolean
  castShadow: boolean
  receiveShadow: boolean
  renderOrder: number
  matrix: number[]
  attributes: Record<string, PackedArray>
  index: PackedArray | null
  groups: THREE.GeometryGroup[]
}

/** The house as plain typed arrays, so a worker can hand it over without copying. */
export interface PackedStoryHouse {
  textures: PackedTextureSet
  meshes: PackedMesh[]
  buildOrder: BuildOrderSummary
  lanterns: Vec3[]
  windows: Vec3[]
  siteData: SiteData
}

const packTexture = (t: THREE.DataTexture): PackedTexture => ({
  data: t.image.data as Uint8Array<ArrayBuffer>,
  size: t.image.width,
  wrap: t.wrapS,
  colorSpace: t.colorSpace,
  anisotropy: t.anisotropy,
})

function unpackTexture(p: PackedTexture): THREE.DataTexture {
  const tex = new THREE.DataTexture(p.data, p.size, p.size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.wrapS = p.wrap
  tex.wrapT = p.wrap
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = p.anisotropy
  tex.colorSpace = p.colorSpace
  tex.needsUpdate = true
  return tex
}

const packArray = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): PackedArray => {
  if (a instanceof THREE.InterleavedBufferAttribute) throw new Error('Interleaved geometry cannot be packed')
  return { array: a.array, itemSize: a.itemSize, normalized: a.normalized }
}

type LocalStoryHouse = StoryHouse & { textures: HouseTextureSet }

/** Turns a finished house into transferable data. Throws if a mesh uses an unknown material. */
export function packStoryHouse({ textures, materials, group, buildOrder, lightAnchors, siteData }: LocalStoryHouse): PackedStoryHouse {
  const keyOf = new Map<THREE.Material, string>(Object.entries(materials).map(([key, m]) => [m as THREE.Material, key]))
  const meshes = group.children.map((child): PackedMesh => {
    const mesh = child as THREE.Mesh
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const { attributes, index, groups } = mesh.geometry
    return {
      materials: list.map((m) => {
        const key = keyOf.get(m)
        if (!key) throw new Error(`Material "${m.name}" is not part of the house set`)
        return key
      }),
      multiMaterial: Array.isArray(mesh.material),
      castShadow: mesh.castShadow,
      receiveShadow: mesh.receiveShadow,
      renderOrder: mesh.renderOrder,
      matrix: mesh.matrix.toArray(),
      attributes: Object.fromEntries(Object.entries(attributes).map(([name, a]) => [name, packArray(a)])),
      index: index && packArray(index),
      groups,
    }
  })
  return {
    textures: Object.fromEntries(
      Object.entries(textures).map(([key, t]) => [
        key,
        t instanceof THREE.DataTexture
          ? packTexture(t)
          : { map: packTexture(t.map), normalMap: packTexture(t.normalMap), ormMap: packTexture(t.ormMap) },
      ]),
    ),
    meshes,
    buildOrder,
    lanterns: lightAnchors.lanterns.map((v) => v.toArray()),
    windows: lightAnchors.windows.map((v) => v.toArray()),
    siteData,
  }
}

/** Every distinct buffer in the packed house, for a zero-copy `postMessage`. */
export function transferablesOf(packed: PackedStoryHouse): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>()
  for (const t of Object.values(packed.textures)) {
    for (const p of 'data' in t ? [t] : [t.map, t.normalMap, t.ormMap]) buffers.add(p.data.buffer)
  }
  for (const mesh of packed.meshes) {
    for (const a of Object.values(mesh.attributes)) buffers.add(a.array.buffer as ArrayBuffer)
    if (mesh.index) buffers.add(mesh.index.array.buffer as ArrayBuffer)
  }
  const { mask, terrain, tuftMatrices, tuftColors } = packed.siteData
  for (const a of [mask, ...Object.values(terrain), tuftMatrices, tuftColors]) buffers.add(a.buffer)
  return [...buffers]
}

export function unpackStoryHouse(packed: PackedStoryHouse, options: HouseMaterialOptions): StoryHouse {
  const textures = Object.fromEntries(
    Object.entries(packed.textures).map(([key, t]) => [
      key,
      'data' in t
        ? unpackTexture(t)
        : { map: unpackTexture(t.map), normalMap: unpackTexture(t.normalMap), ormMap: unpackTexture(t.ormMap) },
    ]),
  ) as unknown as HouseTextureSet
  const materials = createHouseMaterials(options, textures)
  const group = new THREE.Group()
  group.name = 'StoryHouse'
  for (const p of packed.meshes) {
    const geometry = new THREE.BufferGeometry()
    for (const [name, a] of Object.entries(p.attributes)) {
      geometry.setAttribute(name, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized))
    }
    if (p.index) geometry.setIndex(new THREE.BufferAttribute(p.index.array, 1))
    for (const g of p.groups) geometry.addGroup(g.start, g.count, g.materialIndex)
    const list = p.materials.map((key) => materials[key as keyof HouseMaterialSet])
    const mesh = new THREE.Mesh(geometry, p.multiMaterial ? list : list[0])
    mesh.castShadow = p.castShadow
    mesh.receiveShadow = p.receiveShadow
    mesh.renderOrder = p.renderOrder
    mesh.matrixAutoUpdate = false
    mesh.matrix.fromArray(p.matrix)
    group.add(mesh)
  }
  const toVectors = (list: Vec3[]): THREE.Vector3[] => list.map((v) => new THREE.Vector3(...v))
  return {
    materials,
    group,
    buildOrder: packed.buildOrder,
    lightAnchors: { lanterns: toVectors(packed.lanterns), windows: toVectors(packed.windows) },
    siteData: packed.siteData,
    dispose: () => {
      for (const child of group.children) (child as THREE.Mesh).geometry.dispose()
      disposeHouseMaterials(materials)
    },
  }
}

/** Builds the house on this thread. `pause` is awaited between the heavy steps. */
export async function buildStoryHouse(
  options: HouseMaterialOptions,
  pause: () => Promise<void>,
  isCancelled?: () => boolean,
): Promise<LocalStoryHouse | null> {
  const textures = await bakeHouseTexturesAsync(options, pause, isCancelled)
  if (!textures) return null
  const materials = createHouseMaterials(options, textures)
  const house = buildRusticLogHouse(materials)
  await pause()
  const buildOrder = assignBuildOrder(house)
  const merged = mergeHouseForStory(house.rootGroup)
  await pause()
  const siteData = computeSiteData()
  await pause()
  return {
    textures,
    materials,
    group: merged.group,
    buildOrder,
    lightAnchors: house.lightAnchors,
    siteData,
    dispose: () => {
      merged.dispose()
      disposeHouseModel(house)
      disposeHouseMaterials(materials)
    },
  }
}

/** Runs the whole build in a worker. Rejects if workers are unavailable or the build fails. */
function buildInWorker(options: HouseMaterialOptions, isCancelled?: () => boolean): Promise<PackedStoryHouse | null> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./storyHouse.worker.ts', import.meta.url), { type: 'module' })
    const watch = window.setInterval(() => {
      if (isCancelled?.()) finish(() => resolve(null))
    }, 200)
    const finish = (settle: () => void): void => {
      window.clearInterval(watch)
      worker.terminate()
      settle()
    }
    worker.onmessage = (event: MessageEvent<PackedStoryHouse | { error: string }>) => {
      const { data } = event
      finish(() => ('error' in data ? reject(new Error(data.error)) : resolve(data)))
    }
    worker.onerror = (event) => finish(() => reject(new Error(event.message || 'Story worker failed to load')))
    worker.postMessage(options)
  })
}

/**
 * Prepares the house without holding up the page: in a worker where possible, otherwise
 * here in small steps. Resolves to null if cancelled.
 */
export async function loadStoryHouse(
  options: HouseMaterialOptions,
  pause: () => Promise<void>,
  isCancelled?: () => boolean,
): Promise<StoryHouse | null> {
  let packed: PackedStoryHouse | null
  try {
    packed = await buildInWorker(options, isCancelled)
  } catch {
    return buildStoryHouse(options, pause, isCancelled)
  }
  return packed && unpackStoryHouse(packed, options)
}

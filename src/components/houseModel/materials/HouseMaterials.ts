import * as THREE from 'three'
import {
  bakeColor,
  bakePBR,
  barkSurface,
  endGrainSurface,
  foliageSurface,
  grassSurface,
  gravelSurface,
  interiorSurface,
  metalSurface,
  plankSurface,
  shingleSurface,
  stoneSurface,
  woodSurface,
  type PBRTextures,
} from './proceduralTextures'

export interface HouseMaterialSet {
  logWood: THREE.MeshStandardMaterial
  logEndGrain: THREE.MeshStandardMaterial
  shingleRoof: THREE.MeshStandardMaterial
  shingleTrim: THREE.MeshStandardMaterial
  stoneMasonry: THREE.MeshStandardMaterial
  stoneCap: THREE.MeshStandardMaterial
  porchDeck: THREE.MeshStandardMaterial
  porchPost: THREE.MeshStandardMaterial
  railingWood: THREE.MeshStandardMaterial
  stairWood: THREE.MeshStandardMaterial
  windowFrame: THREE.MeshStandardMaterial
  glass: THREE.MeshPhysicalMaterial
  doorWood: THREE.MeshStandardMaterial
  firewoodBark: THREE.MeshStandardMaterial
  firewoodEnd: THREE.MeshStandardMaterial
  metalFlue: THREE.MeshStandardMaterial
  groundPaving: THREE.MeshStandardMaterial

  // Supporting construction materials
  roofDeck: THREE.MeshStandardMaterial
  chinking: THREE.MeshStandardMaterial
  mortar: THREE.MeshStandardMaterial
  interiorBackdrop: THREE.MeshStandardMaterial
  lanternGlow: THREE.MeshStandardMaterial
  lanternIron: THREE.MeshStandardMaterial

  // Site materials
  terrainGrass: THREE.MeshStandardMaterial
  walkwayStone: THREE.MeshStandardMaterial
  treeBark: THREE.MeshStandardMaterial
  foliage: THREE.MeshStandardMaterial
  grassBlade: THREE.MeshStandardMaterial
  rock: THREE.MeshStandardMaterial

  // Inspection Alternate Modes
  clay: THREE.MeshStandardMaterial
  technical: THREE.MeshStandardMaterial
  wireframe: THREE.MeshBasicMaterial

  // Selected Glow Material
  selectedGlow: THREE.MeshStandardMaterial
}

export interface HouseMaterialOptions {
  /** Edge length of the baked texture tiles in texels (power of two). Default 512. */
  textureSize?: number
  /** Anisotropic filtering level requested for every texture. Default 8. */
  anisotropy?: number
}

/**
 * Physical size (metres) of one texture tile. Geometry builders divide world-space
 * lengths by these so every surface gets the same texel density.
 */
export const TEXTURE_TILE = {
  woodU: 2.4,
  woodV: 0.95,
  plankU: 3.0,
  plankV: 1.0,
  shingleU: 1.6,
  shingleV: 1.5,
  stone: 1.0,
  gravel: 1.6,
  grass: 4.0,
  bark: 1.0,
} as const

const textureRegistry = new WeakMap<HouseMaterialSet, THREE.Texture[]>()

function pbrMaterial(
  set: PBRTextures,
  params: THREE.MeshStandardMaterialParameters & { normalStrength?: number },
): THREE.MeshStandardMaterial {
  const { normalStrength = 1, ...rest } = params
  return new THREE.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(normalStrength, normalStrength),
    roughnessMap: set.ormMap,
    aoMap: set.ormMap,
    roughness: 1,
    metalness: 0,
    ...rest,
  })
}

/** Every baked texture set the materials are built from. */
export interface HouseTextureSet {
  logTex: PBRTextures
  timberTex: PBRTextures
  endTex: PBRTextures
  plankTex: PBRTextures
  shingleTex: PBRTextures
  stoneTex: PBRTextures
  gravelTex: PBRTextures
  grassTex: PBRTextures
  barkTex: PBRTextures
  foliageTex: PBRTextures
  metalTex: PBRTextures
  interiorTex: THREE.DataTexture
}

type TextureJobs = { [K in keyof HouseTextureSet]: () => HouseTextureSet[K] }

function houseTextureJobs(options: HouseMaterialOptions): TextureJobs {
  const size = options.textureSize ?? 512
  const small = Math.max(32, size >> 1)
  const anisotropy = options.anisotropy ?? 8
  const T = TEXTURE_TILE
  return {
    logTex: () =>
      bakePBR(
    size,
    woodSurface({
      seed: 11,
      light: [190, 148, 104],
      dark: [124, 88, 58],
      grey: [154, 144, 130],
      weathering: 0.55,
      checks: 9,
      knots: 3,
      aspect: T.woodU / T.woodV,
    }),
    { depthU: 0.012 / T.woodU, depthV: 0.012 / T.woodV, cavity: 2.5, anisotropy },
  ),
    timberTex: () =>
      bakePBR(
    size,
    woodSurface({
      seed: 47,
      light: [178, 142, 102],
      dark: [120, 88, 60],
      grey: [150, 142, 130],
      weathering: 0.35,
      checks: 3,
      knots: 2,
      aspect: T.woodU / T.woodV,
    }),
    { depthU: 0.006 / T.woodU, depthV: 0.006 / T.woodV, cavity: 2, anisotropy },
  ),
    endTex: () =>
      bakePBR(small, endGrainSurface(5), { depthU: 0.02, depthV: 0.02, cavity: 2, anisotropy }),
    plankTex: () =>
      bakePBR(size, plankSurface(21, 7), {
    depthU: 0.012 / T.plankU,
    depthV: 0.012 / T.plankV,
    cavity: 2,
    anisotropy,
  }),
    shingleTex: () =>
      bakePBR(size, shingleSurface(31, 6, 9), {
    depthU: 0.03 / T.shingleU,
    depthV: 0.03 / T.shingleV,
    cavity: 1.5,
    anisotropy,
  }),
    stoneTex: () =>
      bakePBR(size, stoneSurface(3), { depthU: 0.02, depthV: 0.02, cavity: 2, anisotropy }),
    gravelTex: () =>
      bakePBR(size, gravelSurface(9, 24), { depthU: 0.022, depthV: 0.022, cavity: 2, anisotropy }),
    grassTex: () =>
      bakePBR(size, grassSurface(15), { depthU: 0.012, depthV: 0.012, anisotropy }),
    barkTex: () =>
      bakePBR(small, barkSurface(8), { depthU: 0.05, depthV: 0.05, cavity: 1.5, anisotropy }),
    foliageTex: () =>
      bakePBR(small, foliageSurface(2), { depthU: 0.05, depthV: 0.05, anisotropy }),
    metalTex: () =>
      bakePBR(small, metalSurface(6), { depthU: 0.004, depthV: 0.004, anisotropy }),
    interiorTex: () =>
      bakeColor(small, interiorSurface(4)),
  }
}

/** Bakes all procedural textures in one go (blocks for the duration). */
export function bakeHouseTextures(options: HouseMaterialOptions = {}): HouseTextureSet {
  const jobs = houseTextureJobs(options)
  const result: Partial<Record<keyof HouseTextureSet, PBRTextures | THREE.DataTexture>> = {}
  for (const key of Object.keys(jobs) as (keyof HouseTextureSet)[]) result[key] = jobs[key]()
  return result as HouseTextureSet
}

/**
 * Bakes the textures one at a time, awaiting `pause` between them so the page stays
 * responsive. Resolves to null (after disposing what was baked) if `isCancelled` turns true.
 */
export async function bakeHouseTexturesAsync(
  options: HouseMaterialOptions,
  pause: () => Promise<void>,
  isCancelled?: () => boolean,
  /** Called after each texture with the number baked so far and the total. */
  onProgress?: (done: number, total: number) => void,
): Promise<HouseTextureSet | null> {
  const jobs = houseTextureJobs(options)
  const result: Partial<Record<keyof HouseTextureSet, PBRTextures | THREE.DataTexture>> = {}
  const keys = Object.keys(jobs) as (keyof HouseTextureSet)[]
  let done = 0
  for (const key of keys) {
    result[key] = jobs[key]()
    done++
    onProgress?.(done, keys.length)
    await pause()
    if (isCancelled?.()) {
      for (const baked of Object.values(result)) {
        if (baked instanceof THREE.Texture) baked.dispose()
        else {
          baked.map.dispose()
          baked.normalMap.dispose()
          baked.ormMap.dispose()
        }
      }
      return null
    }
  }
  return result as HouseTextureSet
}

/**
 * Builds every material used by the house and its site. All textures are generated
 * procedurally at start-up: albedo (sRGB), normal map (Sobel of a height field) and a
 * packed AO / roughness / metalness map (linear). Pass pre-baked `textures` to skip the bake.
 */
export function createHouseMaterials(options: HouseMaterialOptions = {}, prebaked?: HouseTextureSet): HouseMaterialSet {
  const {
    logTex,
    timberTex,
    endTex,
    plankTex,
    shingleTex,
    stoneTex,
    gravelTex,
    grassTex,
    barkTex,
    foliageTex,
    metalTex,
    interiorTex,
  } = prebaked ?? bakeHouseTextures(options)

  // --- Timber ---------------------------------------------------------------
  // Per-log tone variation comes from vertex colours, so the base colour stays white.
  const logWood = pbrMaterial(logTex, { vertexColors: true, normalStrength: 1.3, envMapIntensity: 0.85 })
  logWood.name = 'LogWood'

  const logEndGrain = pbrMaterial(endTex, { vertexColors: true, normalStrength: 1.2, envMapIntensity: 0.8 })
  logEndGrain.name = 'LogEndGrain'

  const porchPost = pbrMaterial(logTex, {
    color: 0xfff3e2,
    vertexColors: true,
    normalStrength: 1.2,
    envMapIntensity: 0.85,
  })
  porchPost.name = 'PorchPost'

  const railingWood = pbrMaterial(logTex, {
    color: 0xfbeedb,
    vertexColors: true,
    normalStrength: 1.0,
    envMapIntensity: 0.85,
  })
  railingWood.name = 'RailingWood'

  const stairWood = pbrMaterial(timberTex, { color: 0xe9dccb, vertexColors: true, envMapIntensity: 0.85 })
  stairWood.name = 'StairWood'

  const windowFrame = pbrMaterial(timberTex, { color: 0x7d5c45, vertexColors: true, envMapIntensity: 0.9 })
  windowFrame.name = 'WindowFrame'

  const doorWood = pbrMaterial(timberTex, { color: 0x8f6243, vertexColors: true, envMapIntensity: 0.9 })
  doorWood.name = 'DoorWood'

  const roofDeck = pbrMaterial(timberTex, { color: 0xa08a74, vertexColors: true, envMapIntensity: 0.7 })
  roofDeck.name = 'RoofDeck'

  const porchDeck = pbrMaterial(plankTex, { vertexColors: true, normalStrength: 1.2, envMapIntensity: 0.85 })
  porchDeck.name = 'PorchDeck'

  const chinking = new THREE.MeshStandardMaterial({ color: 0x8f877a, roughness: 1, metalness: 0, vertexColors: true })
  chinking.name = 'Chinking'

  // --- Roof -----------------------------------------------------------------
  const shingleRoof = pbrMaterial(shingleTex, { vertexColors: true, normalStrength: 1.5, envMapIntensity: 0.7 })
  shingleRoof.name = 'ShingleRoof'

  const shingleTrim = pbrMaterial(timberTex, { color: 0x6a625b, vertexColors: true, envMapIntensity: 0.7 })
  shingleTrim.name = 'ShingleTrim'

  // --- Masonry --------------------------------------------------------------
  const stoneMasonry = pbrMaterial(stoneTex, { vertexColors: true, normalStrength: 1.4, envMapIntensity: 0.8 })
  stoneMasonry.name = 'StoneMasonry'

  const stoneCap = pbrMaterial(stoneTex, {
    color: 0xb9b5ae,
    vertexColors: true,
    normalStrength: 0.6,
    envMapIntensity: 0.8,
  })
  stoneCap.name = 'StoneCap'

  const mortar = pbrMaterial(gravelTex, {
    color: 0x7c766e,
    vertexColors: true,
    normalStrength: 0.4,
    envMapIntensity: 0.6,
  })
  mortar.name = 'Mortar'

  // --- Glazing --------------------------------------------------------------
  // Thin architectural glass: mostly a mirror for the sky at grazing angles, with the
  // dim room behind it showing through. Alpha blending is used instead of transmission
  // so no extra scene pass is needed.
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x1a2a2e,
    roughness: 0.03,
    metalness: 0,
    ior: 1.52,
    reflectivity: 0.6,
    specularIntensity: 1,
    envMapIntensity: 2.4,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  glass.name = 'Glass'

  const interiorBackdrop = new THREE.MeshStandardMaterial({
    map: interiorTex,
    emissiveMap: interiorTex,
    emissive: new THREE.Color(0xffc98a),
    emissiveIntensity: 0.05,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.3,
  })
  interiorBackdrop.name = 'InteriorBackdrop'

  // --- Firewood -------------------------------------------------------------
  const firewoodBark = pbrMaterial(barkTex, { color: 0xd9cbbb, vertexColors: true, normalStrength: 1.5 })
  firewoodBark.name = 'FirewoodBark'

  const firewoodEnd = pbrMaterial(endTex, { color: 0xfff0dc, vertexColors: true })
  firewoodEnd.name = 'FirewoodEnd'

  // --- Metal ----------------------------------------------------------------
  const metalFlue = pbrMaterial(metalTex, {
    color: 0x5a5d62,
    metalness: 1,
    metalnessMap: metalTex.ormMap,
    normalStrength: 0.6,
    envMapIntensity: 1.1,
  })
  metalFlue.name = 'MetalFlue'

  const lanternIron = pbrMaterial(metalTex, {
    color: 0x26282c,
    metalness: 1,
    metalnessMap: metalTex.ormMap,
    normalStrength: 0.6,
  })
  lanternIron.name = 'LanternIron'

  const lanternGlow = new THREE.MeshStandardMaterial({
    color: 0xffe8b8,
    emissive: new THREE.Color(0xffb45a),
    emissiveIntensity: 0.6,
    roughness: 0.3,
    metalness: 0,
  })
  lanternGlow.name = 'LanternGlow'

  // --- Site -----------------------------------------------------------------
  const groundPaving = new THREE.MeshStandardMaterial({ color: 0xb9bcbf, roughness: 0.95, metalness: 0 })
  groundPaving.name = 'StudioGround'

  const terrainGrass = pbrMaterial(grassTex, { vertexColors: true, normalStrength: 1.2, envMapIntensity: 0.6 })
  terrainGrass.name = 'TerrainGrass'

  const walkwayStone = pbrMaterial(gravelTex, { normalStrength: 1.4, envMapIntensity: 0.6 })
  walkwayStone.name = 'WalkwayGravel'

  const treeBark = pbrMaterial(barkTex, { normalStrength: 1.6, envMapIntensity: 0.5 })
  treeBark.name = 'TreeBark'

  const foliage = pbrMaterial(foliageTex, {
    vertexColors: true,
    normalStrength: 1.4,
    envMapIntensity: 0.55,
    side: THREE.DoubleSide,
  })
  foliage.name = 'Foliage'

  const grassBlade = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.85,
    metalness: 0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.6,
  })
  grassBlade.name = 'GrassBlade'

  const rock = pbrMaterial(stoneTex, { color: 0xa9a59d, normalStrength: 1.6, envMapIntensity: 0.7 })
  rock.name = 'Rock'

  // --- Inspection modes -----------------------------------------------------
  const clay = new THREE.MeshStandardMaterial({ color: 0xbdb8b1, roughness: 0.9, metalness: 0.0 })
  clay.name = 'Clay'

  const technical = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5, metalness: 0.2 })
  technical.name = 'Technical'

  const wireframe = new THREE.MeshBasicMaterial({
    color: 0x334155,
    wireframe: true,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    toneMapped: false,
  })
  wireframe.name = 'Wireframe'

  const selectedGlow = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    emissive: new THREE.Color(0x1d4ed8),
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.2,
  })
  selectedGlow.name = 'SelectedGlow'

  const set: HouseMaterialSet = {
    logWood,
    logEndGrain,
    shingleRoof,
    shingleTrim,
    stoneMasonry,
    stoneCap,
    porchDeck,
    porchPost,
    railingWood,
    stairWood,
    windowFrame,
    glass,
    doorWood,
    firewoodBark,
    firewoodEnd,
    metalFlue,
    groundPaving,
    roofDeck,
    chinking,
    mortar,
    interiorBackdrop,
    lanternGlow,
    lanternIron,
    terrainGrass,
    walkwayStone,
    treeBark,
    foliage,
    grassBlade,
    rock,
    clay,
    technical,
    wireframe,
    selectedGlow,
  }

  const textures: THREE.Texture[] = [interiorTex]
  for (const t of [
    logTex,
    timberTex,
    endTex,
    plankTex,
    shingleTex,
    stoneTex,
    gravelTex,
    grassTex,
    barkTex,
    foliageTex,
    metalTex,
  ]) {
    textures.push(t.map, t.normalMap, t.ormMap)
  }
  textureRegistry.set(set, textures)

  return set
}

/** Every material in the set (handy for clipping planes, disposal, bulk tweaks). */
export function listHouseMaterials(set: HouseMaterialSet): THREE.Material[] {
  return Object.values(set) as THREE.Material[]
}

/** Every procedurally baked texture owned by the set. */
export function listHouseTextures(set: HouseMaterialSet): THREE.Texture[] {
  return textureRegistry.get(set) ?? []
}

/** Releases all GPU resources owned by the material set. */
export function disposeHouseMaterials(set: HouseMaterialSet): void {
  for (const tex of listHouseTextures(set)) tex.dispose()
  for (const mat of listHouseMaterials(set)) mat.dispose()
  textureRegistry.delete(set)
}

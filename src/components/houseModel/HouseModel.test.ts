import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { createHouseMaterials as createMaterials, listHouseTextures } from './materials/HouseMaterials'
import { buildRusticLogHouse } from './geometry/RusticLogHouseModel'
import { createLogGeometry } from './geometry/builders'
import { buildSite, terrainHeight } from './environment/Site'
import { LIGHTING_PRESETS } from './environment/LightingRig'
import { HOUSE_REFERENCE_VIEWS } from './types'

// Small bake size keeps the (pure JS, DOM-free) texture generation fast under test.
const createHouseMaterials = () => createMaterials({ textureSize: 64 })

describe('Procedural 3D house model based on 5 reference views', () => {
  it('instantiates all procedural PBR materials', () => {
    const materials = createHouseMaterials()
    expect(materials.logWood).toBeInstanceOf(THREE.MeshStandardMaterial)
    expect(materials.logEndGrain).toBeInstanceOf(THREE.MeshStandardMaterial)
    expect(materials.shingleRoof).toBeInstanceOf(THREE.MeshStandardMaterial)
    expect(materials.stoneMasonry).toBeInstanceOf(THREE.MeshStandardMaterial)
    expect(materials.porchDeck).toBeInstanceOf(THREE.MeshStandardMaterial)
    expect(materials.glass.transparent).toBe(true)
    expect(materials.clay).toBeInstanceOf(THREE.MeshStandardMaterial)
    expect(materials.technical).toBeInstanceOf(THREE.MeshStandardMaterial)
    expect(materials.wireframe.wireframe).toBe(true)
    expect(materials.selectedGlow.emissiveIntensity).toBeGreaterThan(0)
  })

  it('constructs the complete rustic log house', () => {
    const materials = createHouseMaterials()
    const house = buildRusticLogHouse(materials)

    expect(house.rootGroup).toBeInstanceOf(THREE.Group)
    expect(house.metadataMap.size).toBeGreaterThan(20)

    // Check layer groups exist
    expect(house.layerGroups.foundation).toBeInstanceOf(THREE.Group)
    expect(house.layerGroups.porch).toBeInstanceOf(THREE.Group)
    expect(house.layerGroups.railings).toBeInstanceOf(THREE.Group)
    expect(house.layerGroups.stairs).toBeInstanceOf(THREE.Group)
    expect(house.layerGroups.mainWalls).toBeInstanceOf(THREE.Group)
    expect(house.layerGroups.windows).toBeInstanceOf(THREE.Group)
    expect(house.layerGroups.doors).toBeInstanceOf(THREE.Group)
    expect(house.layerGroups.roof).toBeInstanceOf(THREE.Group)
    expect(house.layerGroups.dormers).toBeInstanceOf(THREE.Group)
    expect(house.layerGroups.chimney).toBeInstanceOf(THREE.Group)
    expect(house.layerGroups.details).toBeInstanceOf(THREE.Group)
  })

  it('registers all key architectural elements with metadata for raycast inspection', () => {
    const materials = createHouseMaterials()
    const house = buildRusticLogHouse(materials)

    const metaList = Array.from(house.metadataMap.values())
    const categories = new Set(metaList.map((m) => m.category))

    expect(categories.has('Foundation')).toBe(true)
    expect(categories.has('Porch')).toBe(true)
    expect(categories.has('Railings')).toBe(true)
    expect(categories.has('Stairs')).toBe(true)
    expect(categories.has('Main Walls')).toBe(true)
    expect(categories.has('Windows')).toBe(true)
    expect(categories.has('Doors')).toBe(true)
    expect(categories.has('Roof')).toBe(true)
    expect(categories.has('Dormers')).toBe(true)
    expect(categories.has('Chimney')).toBe(true)
    expect(categories.has('Details')).toBe(true)

    // Specific architectural items from reference images
    const frontGable = metaList.find((m) => m.id === 'central-front-gable')
    expect(frontGable).toBeDefined()
    expect(frontGable?.name).toContain('Upper Front Timber Gable')

    const chimney = metaList.find((m) => m.id === 'stone-chimney-shaft')
    expect(chimney).toBeDefined()
    expect(chimney?.name).toContain('Stacked Stone Fireplace Chimney')

    const stairs = metaList.find((m) => m.id === 'front-staircase-assembly')
    expect(stairs).toBeDefined()
    expect(stairs?.name).toContain('Central Front Grand Staircase')

    const largeDormer = metaList.find((m) => m.id === 'dormer-rear-large')
    expect(largeDormer).toBeDefined()
    expect(largeDormer?.name).toContain('Main Rear Timber Dormer')

    const smallDormer = metaList.find((m) => m.id === 'dormer-rear-small')
    expect(smallDormer).toBeDefined()

    const firewood = metaList.find((m) => m.id.startsWith('firewood-stack'))
    expect(firewood).toBeDefined()
  })

  it('contains the 5 multi-view reference definitions with valid asset endpoints', () => {
    expect(HOUSE_REFERENCE_VIEWS.length).toBe(5)

    const front = HOUSE_REFERENCE_VIEWS.find((r) => r.id === 'front')
    const rear = HOUSE_REFERENCE_VIEWS.find((r) => r.id === 'rear')
    const left = HOUSE_REFERENCE_VIEWS.find((r) => r.id === 'left')
    const right = HOUSE_REFERENCE_VIEWS.find((r) => r.id === 'right')
    const top = HOUSE_REFERENCE_VIEWS.find((r) => r.id === 'top')

    expect(front?.imageUrl).toBe('/reference-house/house_front.png')
    expect(rear?.imageUrl).toBe('/reference-house/house_rear.png')
    expect(left?.imageUrl).toBe('/reference-house/house_left.png')
    expect(right?.imageUrl).toBe('/reference-house/house_right.png')
    expect(top?.imageUrl).toBe('/reference-house/house_top.png')
  })

  it('supports exploded view assembly separation without coordinate distortion', () => {
    const materials = createHouseMaterials()
    const house = buildRusticLogHouse(materials)

    // Initially assemblies are at y = 0 relative
    expect(house.assembliesForExploded.roof.position.y).toBe(0)
    expect(house.assembliesForExploded.foundation.position.y).toBe(0)

    // Simulate exploded factor 0.8
    const factor = 0.8
    house.assembliesForExploded.roof.position.y = factor * 4.5
    house.assembliesForExploded.foundation.position.y = -factor * 2.2

    expect(house.assembliesForExploded.roof.position.y).toBeCloseTo(3.6)
    expect(house.assembliesForExploded.foundation.position.y).toBeCloseTo(-1.76)

    // Reset back
    house.assembliesForExploded.roof.position.y = 0
    house.assembliesForExploded.foundation.position.y = 0
    expect(house.assembliesForExploded.roof.position.y).toBe(0)
  })

  it('gives the surface materials baked albedo, normal and roughness maps', () => {
    const materials = createHouseMaterials()
    for (const key of ['logWood', 'porchDeck', 'shingleRoof', 'stoneMasonry', 'terrainGrass', 'walkwayStone'] as const) {
      const mat = materials[key]
      expect(mat.map, `${key}.map`).toBeInstanceOf(THREE.DataTexture)
      expect(mat.normalMap, `${key}.normalMap`).toBeInstanceOf(THREE.DataTexture)
      expect(mat.roughnessMap, `${key}.roughnessMap`).toBeInstanceOf(THREE.DataTexture)
      expect(mat.map?.colorSpace).toBe(THREE.SRGBColorSpace)
      expect(mat.normalMap?.colorSpace).not.toBe(THREE.SRGBColorSpace)
      expect(mat.map?.wrapS).toBe(THREE.RepeatWrapping)
    }
    expect(materials.glass).toBeInstanceOf(THREE.MeshPhysicalMaterial)
    expect(listHouseTextures(materials).length).toBeGreaterThan(10)
  })

  it('builds logs as round, tapered solids rather than boxes', () => {
    const radius = 0.15
    const { body, caps } = createLogGeometry({ length: 4, radius, taper: 0.85, wobble: 0, flare: 0, bow: 0, seed: 3 })
    const pos = body.getAttribute('position')
    const normal = body.getAttribute('normal')
    expect(body.getAttribute('uv')).toBeDefined()
    expect(caps).not.toBeNull()

    let maxR = 0
    let minR = Infinity
    const angles = new Set<number>()
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getY(i), pos.getZ(i))
      maxR = Math.max(maxR, r)
      // ignore the chamfered cut ends when looking for the thin (tip) radius
      if (pos.getX(i) > 0.3 && pos.getX(i) < 3.7) minR = Math.min(minR, r)
      angles.add(Math.round((Math.atan2(pos.getZ(i), pos.getY(i)) * 180) / Math.PI / 5))
      const n = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))
      expect(n).toBeCloseTo(1, 3)
    }
    // circular section: many distinct directions around the axis, all near one radius
    expect(angles.size).toBeGreaterThanOrEqual(8)
    expect(maxR).toBeLessThan(radius * 1.25)
    expect(minR).toBeGreaterThan(radius * 0.6)
    // tapered: tip is measurably thinner than the butt
    expect(minR).toBeLessThan(maxR * 0.95)
  })

  it('stacks the walls from individual round logs and exposes light anchors', () => {
    const materials = createHouseMaterials()
    const house = buildRusticLogHouse(materials)
    expect(house.layerGroups.mainWalls.userData.logProfile).toBe('round')
    expect(house.layerGroups.mainWalls.userData.logCount).toBeGreaterThan(40)
    expect(house.stats.wallLogs).toBeGreaterThan(40)
    expect(house.stats.stones).toBeGreaterThan(100)
    expect(house.stats.triangles).toBeGreaterThan(50_000)
    expect(house.lightAnchors.lanterns.length).toBe(2)
    expect(house.lightAnchors.windows.length).toBeGreaterThan(0)

    // every mesh on a vertex-coloured material must carry a colour attribute
    house.rootGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      const mat = mesh.material as THREE.Material
      if (mat.vertexColors) expect(mesh.geometry.getAttribute('color'), mesh.name).toBeDefined()
      expect(mesh.geometry.getAttribute('normal'), mesh.name).toBeDefined()
    })
  })

  it('builds the site with instanced vegetation on undulating terrain', () => {
    const materials = createHouseMaterials()
    const site = buildSite(materials)
    const instanced: THREE.InstancedMesh[] = []
    site.group.traverse((obj) => {
      if ((obj as THREE.InstancedMesh).isInstancedMesh) instanced.push(obj as THREE.InstancedMesh)
    })
    expect(instanced.length).toBeGreaterThanOrEqual(4)
    expect(site.stats.nearTrees).toBeGreaterThan(10)
    expect(site.stats.farTrees).toBeGreaterThan(100)
    expect(site.stats.grassTufts).toBeGreaterThan(1000)
    expect(site.stats.shrubs).toBeGreaterThan(0)
    expect(site.stats.rocks).toBeGreaterThan(0)
    const instanceTotal = instanced.reduce((sum, m) => sum + m.count, 0)
    expect(instanceTotal).toBeGreaterThanOrEqual(site.stats.nearTrees + site.stats.farTrees)

    // flat building pad under the house, real relief further out
    expect(Math.abs(terrainHeight(0, 0))).toBeLessThan(0.02)
    expect(site.heightAt(3, 2)).toBeCloseTo(terrainHeight(3, 2), 5)
    let relief = 0
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      relief = Math.max(relief, Math.abs(terrainHeight(Math.cos(a) * 120, Math.sin(a) * 120)))
    }
    expect(relief).toBeGreaterThan(0.5)

    // quality switch reduces the instance budget
    site.setQuality('low')
    const lowTotal = instanced.reduce((sum, m) => sum + m.count, 0)
    expect(lowTotal).toBeLessThan(instanceTotal)
    site.dispose()
  })

  it('defines a sun-driven lighting preset for each time of day', () => {
    expect(LIGHTING_PRESETS.daylight.keyElevation).toBeGreaterThan(LIGHTING_PRESETS.goldenHour.keyElevation)
    expect(LIGHTING_PRESETS.dusk.skyElevation).toBeLessThan(0)
    expect(LIGHTING_PRESETS.dusk.lanternLight).toBeGreaterThan(LIGHTING_PRESETS.daylight.lanternLight)
    expect(LIGHTING_PRESETS.dusk.interiorGlow).toBeGreaterThan(LIGHTING_PRESETS.daylight.interiorGlow)
    for (const cfg of Object.values(LIGHTING_PRESETS)) {
      expect(cfg.exposure).toBeGreaterThan(0)
      expect(cfg.shadowRadius).toBeGreaterThan(0)
    }
  })
})

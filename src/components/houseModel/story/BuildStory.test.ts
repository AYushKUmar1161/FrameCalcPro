import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { createHouseMaterials } from '../materials/HouseMaterials'
import { buildRusticLogHouse } from '../geometry/RusticLogHouseModel'
import { PIECE_PIVOT_ATTRIBUTE } from '../geometry/builders'
import {
  BUILD_STAGES,
  STAGE_COUNT,
  damp,
  scrollProgress,
  stageAnchorProgress,
  stageAt,
  stageLocal,
  stageTextOpacity,
} from './timeline'
import {
  BUILD_ATTRIBUTE,
  BUILD_TIME_OFFSET,
  PIECE_DURATION,
  assignBuildOrder,
  buildSlotFor,
  pieceSettle,
  type HouseLayerKey,
} from './buildOrder'
import { CAMERA_KEYS, fovForAspect, sampleCameraPath } from './cameraPath'
import { ENVIRONMENT_STEPS, LIGHTING_KEYS, environmentStep, sampleLighting } from './lightingTimeline'

describe('build story timeline', () => {
  it('maps progress to a stage and a local progress', () => {
    expect(STAGE_COUNT).toBe(6)
    expect(stageAt(0)).toEqual({ index: 0, local: 0 })
    expect(stageAt(1)).toEqual({ index: 5, local: 1 })
    expect(stageAt(-3).index).toBe(0)
    expect(stageAt(7).index).toBe(5)
    const mid = stageAt(2.5 / 6)
    expect(mid.index).toBe(2)
    expect(mid.local).toBeCloseTo(0.5, 6)
    // a boundary belongs to the stage that starts there
    expect(stageAt(3 / 6).index).toBe(3)
    for (let i = 0; i <= 600; i++) {
      const p = i / 600
      const { index, local } = stageAt(p)
      expect(local).toBeGreaterThanOrEqual(0)
      expect(local).toBeLessThanOrEqual(1)
      expect((index + local) / STAGE_COUNT).toBeCloseTo(p, 6)
      expect(stageLocal(index, p)).toBeCloseTo(local, 6)
    }
    expect(stageLocal(1, 0)).toBe(0)
    expect(stageLocal(1, 1)).toBe(1)
  })

  it('shows exactly one stage text at a time, with the first and last held at the ends', () => {
    expect(stageTextOpacity(0, 0)).toBe(1)
    expect(stageTextOpacity(STAGE_COUNT - 1, 1)).toBe(1)
    for (let i = 0; i <= 1200; i++) {
      const p = i / 1200
      const opacities = BUILD_STAGES.map((_, s) => stageTextOpacity(s, p))
      for (const o of opacities) {
        expect(o).toBeGreaterThanOrEqual(0)
        expect(o).toBeLessThanOrEqual(1)
      }
      expect(opacities.filter((o) => o > 0).length).toBeLessThanOrEqual(1)
    }
    for (let s = 0; s < STAGE_COUNT; s++) {
      // each rail tick lands where its own text is fully visible
      expect(stageTextOpacity(s, stageAnchorProgress(s))).toBe(1)
      expect(stageAt(stageAnchorProgress(s)).index).toBe(s)
    }
  })

  it('has original, complete copy for every stage', () => {
    const ids = new Set(BUILD_STAGES.map((s) => s.id))
    expect(ids.size).toBe(STAGE_COUNT)
    for (const s of BUILD_STAGES) {
      expect(s.title.length).toBeGreaterThan(3)
      expect(s.accent.length).toBeGreaterThan(3)
      expect(s.caption.endsWith('.')).toBe(true)
      expect(`${s.title} ${s.accent} ${s.caption}`).not.toMatch(/photoreal|AI-powered|\d+%/i)
    }
  })

  it('computes scroll progress and damps towards a target without overshoot', () => {
    expect(scrollProgress(100, 6000, 1000)).toBe(0)
    expect(scrollProgress(0, 6000, 1000)).toBe(0)
    expect(scrollProgress(-2500, 6000, 1000)).toBeCloseTo(0.5)
    expect(scrollProgress(-9000, 6000, 1000)).toBe(1)
    expect(scrollProgress(0, 500, 1000)).toBe(0)
    let v = 0
    let previous = 0
    for (let i = 0; i < 400; i++) {
      v = damp(v, 1, 6.5, 1 / 60)
      expect(v).toBeGreaterThanOrEqual(previous)
      expect(v).toBeLessThanOrEqual(1)
      previous = v
    }
    expect(v).toBe(1)
    // frame-rate independent: one long step equals many short ones
    let a = 0
    for (let i = 0; i < 10; i++) a = damp(a, 1, 6.5, 0.01)
    expect(damp(0, 1, 6.5, 0.1)).toBeCloseTo(a, 6)
  })
})

describe('build order', () => {
  const house = buildRusticLogHouse(createHouseMaterials({ textureSize: 16 }))
  const summary = assignBuildOrder(house)

  it('gives every vertex of every house mesh exactly one build slot', () => {
    let meshes = 0
    let vertices = 0
    let minStart = Infinity
    let maxStart = -Infinity
    let pivotMismatches = 0
    house.rootGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      meshes++
      const attr = mesh.geometry.getAttribute(BUILD_ATTRIBUTE)
      const pivot = mesh.geometry.getAttribute(PIECE_PIVOT_ATTRIBUTE)
      expect(attr, mesh.name).toBeDefined()
      expect(attr.itemSize).toBe(4)
      expect(attr.count).toBe(mesh.geometry.getAttribute('position').count)
      vertices += attr.count
      for (let i = 0; i < attr.count; i++) {
        const start = attr.getW(i) - BUILD_TIME_OFFSET
        minStart = Math.min(minStart, start)
        maxStart = Math.max(maxStart, start)
        if (attr.getX(i) !== pivot.getX(i) || attr.getY(i) !== pivot.getY(i) || attr.getZ(i) !== pivot.getZ(i)) pivotMismatches++
      }
    })
    // all pieces start inside stages 1-4 and have settled before stage 5 begins
    expect(minStart).toBeGreaterThanOrEqual(1 / STAGE_COUNT - 1e-6)
    expect(maxStart + PIECE_DURATION).toBeLessThanOrEqual(5 / STAGE_COUNT + 1e-6)
    expect(pivotMismatches).toBe(0)
    // nothing outside the layer groups was missed, nothing was counted twice
    expect(summary.meshes).toBe(meshes)
    expect(summary.vertices).toBe(vertices)
    expect(summary.pieces).toBeGreaterThan(500)
    expect(summary.piecesPerStage.reduce((a, b) => a + b, 0)).toBe(summary.pieces)
    expect(summary.piecesPerStage[0]).toBe(0)
    expect(summary.piecesPerStage[5]).toBe(0)
    for (const s of [1, 2, 3, 4]) expect(summary.piecesPerStage[s]).toBeGreaterThan(20)
  })

  it('records the build stage on every registered component and keeps the hierarchy intact', () => {
    for (const layer of Object.values(house.layerGroups)) {
      for (const component of layer.children) {
        expect(component.userData.buildStage, component.name).toBeGreaterThanOrEqual(1)
        expect(component.userData.buildStage).toBeLessThanOrEqual(4)
        expect(component.userData.buildOrder).toBeGreaterThan(0)
      }
    }
    expect(house.metadataMap.size).toBeGreaterThan(20)
    expect(house.assembliesForExploded.roof.position.y).toBe(0)
  })

  it('builds in a sensible order: piers, floor, walls bottom-up, roof, then joinery', () => {
    const start = (layer: HouseLayerKey, id: string | undefined, x: number, y: number, z: number): number =>
      buildSlotFor(layer, id, x, y, z).start
    const pier1 = start('foundation', 'foundation-pier-1', -5.4, 0.3, 3.8)
    const pier16 = start('foundation', 'foundation-pier-16', 2, 0.3, 0)
    const deck = start('porch', 'porch-deck-platform', 0, 1.65, 0)
    const lowLog = start('mainWalls', undefined, 0, 1.8, 2.8)
    const highLog = start('mainWalls', undefined, 0, 5.4, 2.8)
    const column = start('porch', 'porch-column-3', -1.3, 2.8, 3.8)
    const porchRoof = start('roof', 'porch-hip-roof-skirt', 0, 4.5, 4)
    const mainRoof = start('roof', 'main-roof-structure', 0, 7, 1)
    const window = start('windows', 'window-front-left', -2.4, 2.6, 2.8)
    expect(pier1).toBeLessThan(pier16)
    expect(pier16).toBeLessThan(deck)
    expect(deck).toBeLessThan(lowLog)
    expect(lowLog).toBeLessThan(highLog)
    expect(highLog).toBeLessThan(column)
    expect(column).toBeLessThan(porchRoof)
    expect(porchRoof).toBeLessThan(mainRoof)
    expect(mainRoof).toBeLessThan(window)
    // stones of one pier rise from the ground up
    expect(start('foundation', 'foundation-pier-4', 1.4, 0.1, 3.8)).toBeLessThan(start('foundation', 'foundation-pier-4', 1.4, 1.0, 3.8))
    expect(buildSlotFor('mainWalls', undefined, 0, 4, 0).stage).toBe(2)
    expect(buildSlotFor('chimney', 'stone-chimney-shaft', -3.2, 5, -0.5).stage).toBe(4)
  })

  it('is reversible: a piece state depends only on the progress, and everything is placed by the end', () => {
    expect(pieceSettle(0.3, 0.29)).toBe(0)
    expect(pieceSettle(0.3, 0.3 + PIECE_DURATION)).toBe(1)
    expect(pieceSettle(0.3, 0.31)).toBeGreaterThan(0)
    expect(pieceSettle(0.3, 0.31)).toBeLessThan(1)
    expect(pieceSettle(summary.lastStart, 5 / STAGE_COUNT)).toBe(1)
    expect(pieceSettle(summary.firstStart, 1 / STAGE_COUNT - 0.001)).toBe(0)
    // walk up then down through the same progress values: identical states
    const starts = [0.2, 0.35, 0.5, 0.61, 0.8]
    const snapshot = (p: number): number[] => starts.map((s) => pieceSettle(s, p))
    const up: number[][] = []
    for (let i = 0; i <= 50; i++) up.push(snapshot(i / 50))
    for (let i = 50; i >= 0; i--) expect(snapshot(i / 50)).toEqual(up[i])
  })
})

describe('camera path', () => {
  it('passes through its keys and rests at both ends', () => {
    for (const key of CAMERA_KEYS) {
      const s = sampleCameraPath(key.t)
      for (let a = 0; a < 3; a++) {
        expect(s.position[a]).toBeCloseTo(key.position[a], 5)
        expect(s.target[a]).toBeCloseTo(key.target[a], 5)
      }
      expect(s.fov).toBeCloseTo(key.fov, 5)
    }
    expect(sampleCameraPath(-1)).toEqual(sampleCameraPath(0))
    expect(sampleCameraPath(2)).toEqual(sampleCameraPath(1))
    const nearEnd = sampleCameraPath(0.999)
    const end = sampleCameraPath(1)
    expect(Math.hypot(end.position[0] - nearEnd.position[0], end.position[2] - nearEnd.position[2])).toBeLessThan(0.01)
    for (let i = 1; i < CAMERA_KEYS.length; i++) expect(CAMERA_KEYS[i].t).toBeGreaterThan(CAMERA_KEYS[i - 1].t)
  })

  it('is continuous in position and velocity, stays above ground and never looks at itself', () => {
    const N = 4000
    const h = 1 / N
    let previous = sampleCameraPath(0)
    let previousSpeed = 0
    let maxStep = 0
    let maxSpeedJump = 0
    for (let i = 1; i <= N; i++) {
      const s = sampleCameraPath(i * h)
      const step = Math.hypot(s.position[0] - previous.position[0], s.position[1] - previous.position[1], s.position[2] - previous.position[2])
      maxStep = Math.max(maxStep, step)
      const speed = step / h
      if (i > 1) maxSpeedJump = Math.max(maxSpeedJump, Math.abs(speed - previousSpeed))
      previousSpeed = speed
      previous = s
      expect(s.position[1]).toBeGreaterThan(1)
      expect(s.fov).toBeGreaterThan(30)
      expect(s.fov).toBeLessThan(45)
      const look = Math.hypot(s.target[0] - s.position[0], s.target[1] - s.position[1], s.target[2] - s.position[2])
      expect(look).toBeGreaterThan(4)
    }
    // no teleporting between samples, and no sudden change of speed at the keys
    expect(maxStep).toBeLessThan(0.08)
    expect(maxSpeedJump).toBeLessThan(2.5)
  })

  it('is a pure function of progress (same frame from either direction)', () => {
    const forwards: string[] = []
    for (let i = 0; i <= 100; i++) forwards.push(JSON.stringify(sampleCameraPath(i / 100)))
    for (let i = 100; i >= 0; i--) expect(JSON.stringify(sampleCameraPath(i / 100))).toBe(forwards[i])
  })

  it('widens the field of view on portrait screens, within a limit', () => {
    expect(fovForAspect(36, 1.78)).toBe(36)
    expect(fovForAspect(36, 1.0)).toBeGreaterThan(36)
    expect(fovForAspect(36, 0.46)).toBeLessThanOrEqual(68)
  })
})

describe('lighting timeline', () => {
  it('runs from a misty sunrise through daylight to dusk', () => {
    const dawn = sampleLighting(0)
    const noon = sampleLighting(0.5)
    const dusk = sampleLighting(1)
    expect(dawn.fogDensity).toBeGreaterThan(noon.fogDensity * 2)
    expect(noon.keyElevation).toBeGreaterThan(dawn.keyElevation)
    expect(noon.keyIntensity).toBeGreaterThan(dawn.keyIntensity)
    expect(dusk.skyElevation).toBeLessThan(0)
    expect(dusk.lanternLight).toBeGreaterThan(0)
    expect(noon.lanternLight).toBe(0)
    for (let i = 1; i < LIGHTING_KEYS.length; i++) expect(LIGHTING_KEYS[i].t).toBeGreaterThanOrEqual(LIGHTING_KEYS[i - 1].t)
  })

  it('opens without washing the frame out: restrained scatter, haze and bloom at sunrise', () => {
    const dawn = sampleLighting(0)
    const day = sampleLighting(0.5)
    // The first camera looks towards the low sun, so the halo must stay modest.
    expect(dawn.bloomStrength).toBeLessThanOrEqual(0.1)
    expect(dawn.mieCoefficient).toBeLessThanOrEqual(0.005)
    expect(dawn.turbidity).toBeLessThanOrEqual(5)
    expect(dawn.fogDensity).toBeLessThan(0.01)
    // Still a misty morning next to midday.
    expect(dawn.fogDensity).toBeGreaterThan(day.fogDensity * 2)
    expect(sampleLighting(0.08).bloomStrength).toBeCloseTo(dawn.bloomStrength, 6)
    expect(sampleLighting(0.08).fogDensity).toBeCloseTo(dawn.fogDensity, 6)
  })

  it('changes smoothly and identically in both directions', () => {
    const N = 600
    let previous = sampleLighting(0)
    const forwards: string[] = [JSON.stringify(previous)]
    for (let i = 1; i <= N; i++) {
      const s = sampleLighting(i / N)
      forwards.push(JSON.stringify(s))
      expect(Math.abs(s.skyElevation - previous.skyElevation)).toBeLessThan(0.4)
      expect(Math.abs(Math.log(s.exposure) - Math.log(previous.exposure))).toBeLessThan(0.05)
      expect(Number.isInteger(s.keyColor)).toBe(true)
      expect(s.exposure).toBeGreaterThan(0)
      previous = s
    }
    for (let i = N; i >= 0; i--) expect(JSON.stringify(sampleLighting(i / N))).toBe(forwards[i])
    expect(environmentStep(0)).toBe(0)
    expect(environmentStep(1)).toBe(ENVIRONMENT_STEPS)
    expect(environmentStep(0.5)).toBe(environmentStep(0.5))
  })
})

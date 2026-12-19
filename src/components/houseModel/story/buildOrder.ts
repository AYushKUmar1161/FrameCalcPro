import * as THREE from 'three'
import type { BuiltHouseModel } from '../geometry/RusticLogHouseModel'
import { PIECE_PIVOT_ATTRIBUTE } from '../geometry/builders'
import { STAGE_COUNT, clamp01 } from './timeline'

export type HouseLayerKey = keyof BuiltHouseModel['layerGroups']

/** Per-vertex attribute consumed by the reveal shader: xyz = piece pivot, w = start progress + BUILD_TIME_OFFSET. */
export const BUILD_ATTRIBUTE = 'aBuild'
/** Offset added to the start time so geometry without the attribute (w = 0 or 1) reads as "always built". */
export const BUILD_TIME_OFFSET = 2
/** Scroll progress a single piece takes to settle into place. */
export const PIECE_DURATION = 0.02

export interface BuildSlot {
  /** Stage index (0..5) the piece belongs to. */
  stage: number
  /** Position inside the stage's build window, 0..1. */
  order: number
  /** Scroll progress at which the piece starts to appear. */
  start: number
}

const TWO_PI = Math.PI * 2
/** 0..1 going once around the house, starting at the rear and running clockwise seen from above. */
const around = (x: number, z: number): number => (Math.atan2(x, z) + Math.PI) / TWO_PI
const span = (v: number, min: number, max: number): number => clamp01((v - min) / (max - min))
const trailingIndex = (id: string | undefined): number => {
  const m = id ? /(\d+)$/.exec(id) : null
  return m ? Number(m[1]) : 1
}

/** Portion of a stage in which pieces may start, leaving room for the last one to settle. */
const usableStage = (): number => 1 - PIECE_DURATION * STAGE_COUNT * 1.25

function slot(stage: number, from: number, to: number, fraction: number): BuildSlot {
  const order = clamp01(from + (to - from) * clamp01(fraction))
  return { stage, order, start: (stage + order * usableStage()) / STAGE_COUNT }
}

/**
 * Decides when a piece is built, from the layer it lives in, the id of the registered
 * component around it and the piece's own centre. Pure and deterministic.
 *
 * Stage 1 foundation and floor, stage 2 log walls, stage 3 porch posts and roof,
 * stage 4 chimney, joinery, stairs and railings. Stages 0 and 5 place nothing.
 */
export function buildSlotFor(layer: HouseLayerKey, id: string | undefined, x: number, y: number, z: number): BuildSlot {
  switch (layer) {
    case 'foundation':
      if (id && id.startsWith('foundation-pier')) {
        // piers one after another, each rising stone by stone
        return slot(1, 0, 0.5, ((trailingIndex(id) - 1) / 16) * 0.82 + span(y, 0, 1.2) * 0.18)
      }
      return slot(1, 0.5, 0.68, span(x, -6, 6))
    case 'porch':
      if (id && id.startsWith('porch-column')) return slot(3, 0, 0.16, (trailingIndex(id) - 1) / 14)
      if (y < 1.8) return slot(1, 0.66, 1, span(x, -6.2, 6.2))
      return slot(3, 0.15, 0.26, span(x, -6, 6))
    case 'mainWalls':
      // course by course, with a slight lead along each wall
      return slot(2, 0, 1, span(y, 1.6, 8.3) * 0.96 + span(x, -5, 5) * 0.04)
    case 'roof':
      if (id === 'porch-hip-roof-skirt') return slot(3, 0.24, 0.46, around(x, z))
      if (id === 'central-front-gable') return slot(3, 0.34, 0.72, span(y, 5.4, 8.6))
      return slot(3, 0.46, 0.8, span(y, 5.6, 8.6) * 0.45 + span(x, -5, 5) * 0.55)
    case 'dormers':
      return slot(3, 0.78, 1, span(y, 6, 8.3) * 0.7 + (id === 'dormer-rear-small' ? 0.3 : 0))
    case 'chimney':
      return slot(4, 0, 0.42, span(y, 0, 10.2))
    case 'windows':
      return slot(4, 0.2, 0.56, around(x, z))
    case 'stairs':
      return slot(4, 0.3, 0.6, span(6.3 - z, 0, 2.6))
    case 'doors':
      return slot(4, 0.5, 0.62, span(y, 1.7, 4))
    case 'railings':
      return slot(4, 0.6, 0.9, around(x, z))
    case 'details':
      return slot(4, 0.86, 1, (trailingIndex(id) - 1) / 6)
  }
}

export interface BuildOrderSummary {
  /** Meshes that received build data. */
  meshes: number
  vertices: number
  /** Distinct pieces (unique pivots per mesh). */
  pieces: number
  /** Piece count per stage index. */
  piecesPerStage: number[]
  /** Earliest and latest start progress over all pieces. */
  firstStart: number
  lastStart: number
}

/**
 * Tags every vertex of the house with its piece pivot and build start time, and records
 * `userData.buildStage` / `userData.buildOrder` on each registered component. Geometry
 * is only annotated, never moved, so selection, layers and explode keep working.
 */
export function assignBuildOrder(house: BuiltHouseModel): BuildOrderSummary {
  const summary: BuildOrderSummary = {
    meshes: 0,
    vertices: 0,
    pieces: 0,
    piecesPerStage: new Array<number>(STAGE_COUNT).fill(0),
    firstStart: Infinity,
    lastStart: -Infinity,
  }

  for (const key of Object.keys(house.layerGroups) as HouseLayerKey[]) {
    const layer = house.layerGroups[key]
    for (const component of layer.children) {
      const id = typeof component.userData.houseId === 'string' ? (component.userData.houseId as string) : undefined
      let componentStage = Infinity
      let componentStart = Infinity

      component.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh) return
        const geo = mesh.geometry
        const pivot = geo.getAttribute(PIECE_PIVOT_ATTRIBUTE)
        if (!pivot) throw new Error(`House mesh "${mesh.name}" has no ${PIECE_PIVOT_ATTRIBUTE} attribute`)
        const count = pivot.count
        const data = new Float32Array(count * 4)
        let px = NaN
        let py = NaN
        let pz = NaN
        let current: BuildSlot | null = null
        const seen = new Set<string>()
        for (let i = 0; i < count; i++) {
          const x = pivot.getX(i)
          const y = pivot.getY(i)
          const z = pivot.getZ(i)
          if (!current || x !== px || y !== py || z !== pz) {
            px = x
            py = y
            pz = z
            current = buildSlotFor(key, id, x, y, z)
            const pieceKey = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
            if (!seen.has(pieceKey)) {
              seen.add(pieceKey)
              summary.pieces++
              summary.piecesPerStage[current.stage]++
              summary.firstStart = Math.min(summary.firstStart, current.start)
              summary.lastStart = Math.max(summary.lastStart, current.start)
            }
            if (current.start < componentStart) {
              componentStart = current.start
              componentStage = current.stage
            }
          }
          data[i * 4] = x
          data[i * 4 + 1] = y
          data[i * 4 + 2] = z
          data[i * 4 + 3] = current.start + BUILD_TIME_OFFSET
        }
        geo.setAttribute(BUILD_ATTRIBUTE, new THREE.BufferAttribute(data, 4))
        summary.meshes++
        summary.vertices += count
      })

      if (Number.isFinite(componentStart)) {
        component.userData.buildStage = componentStage
        component.userData.buildOrder = componentStart
      }
    }
  }
  return summary
}

/** How far a piece has settled (0 = not placed, 1 = in place) at a given scroll progress. */
export function pieceSettle(start: number, progress: number): number {
  const e = clamp01((progress - start) / PIECE_DURATION)
  return 1 - (1 - e) ** 3
}

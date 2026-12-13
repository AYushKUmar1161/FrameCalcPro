import * as THREE from 'three'
import { TEXTURE_TILE, type HouseMaterialSet } from '../materials/HouseMaterials'
import type { HouseComponentCategory, HouseObjectMetadata } from '../types'
import {
  PartBatch,
  createBox,
  createLogGeometry,
  createSlab,
  frameBetween,
  mulberry32,
  stoneTint,
  woodTint,
  type BoxOptions,
  type LogOptions,
  type Tint,
} from './builders'

export interface BuiltHouseModel {
  rootGroup: THREE.Group
  metadataMap: Map<THREE.Object3D, HouseObjectMetadata>
  layerGroups: {
    foundation: THREE.Group
    porch: THREE.Group
    railings: THREE.Group
    stairs: THREE.Group
    mainWalls: THREE.Group
    windows: THREE.Group
    doors: THREE.Group
    roof: THREE.Group
    dormers: THREE.Group
    chimney: THREE.Group
    details: THREE.Group
  }
  assembliesForExploded: {
    foundation: THREE.Group
    porch: THREE.Group
    mainHouse: THREE.Group
    upperStructure: THREE.Group
    roof: THREE.Group
  }
  /** World-space anchor points for practical light fixtures. */
  lightAnchors: {
    lanterns: THREE.Vector3[]
    windows: THREE.Vector3[]
  }
  /** Simple statistics about the generated model. */
  stats: {
    wallLogs: number
    stones: number
    triangles: number
  }
}

/** Principal dimensions (metres) shared with the viewer. */
export const HOUSE_DIMENSIONS = {
  deckTop: 1.69,
  deckHalfX: 5.8,
  deckHalfZ: 4.2,
  wallHalfX: 4.3,
  wallHalfZ: 2.8,
  ridgeY: 8.45,
  chimneyTop: 9.95,
  stairFootZ: 6.3,
} as const

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)

/**
 * Procedurally constructs the rustic log house, modelled on the 5 reference views:
 * stone piers, wraparound log porch, saddle-notched round-log walls, shake roof with a
 * front truss gable, two rear dormers and a fieldstone chimney.
 */
export function buildRusticLogHouse(materials: HouseMaterialSet): BuiltHouseModel {
  const M = materials
  const T = TEXTURE_TILE
  const rnd = mulberry32(20240611)
  let seedCounter = 1
  const nextSeed = (): number => seedCounter++

  const rootGroup = new THREE.Group()
  rootGroup.name = 'RusticLogHouse'

  const metadataMap = new Map<THREE.Object3D, HouseObjectMetadata>()

  const makeLayer = (name: string): THREE.Group => {
    const g = new THREE.Group()
    g.name = name
    return g
  }
  const foundationGroup = makeLayer('Layer_Foundation')
  const porchGroup = makeLayer('Layer_Porch')
  const railingsGroup = makeLayer('Layer_Railings')
  const stairsGroup = makeLayer('Layer_Stairs')
  const mainWallsGroup = makeLayer('Layer_MainWalls')
  const windowsGroup = makeLayer('Layer_Windows')
  const doorsGroup = makeLayer('Layer_Doors')
  const roofGroup = makeLayer('Layer_Roof')
  const dormersGroup = makeLayer('Layer_Dormers')
  const chimneyGroup = makeLayer('Layer_Chimney')
  const detailsGroup = makeLayer('Layer_Details')

  const explodedFoundation = makeLayer('Assembly_Foundation')
  const explodedPorch = makeLayer('Assembly_Porch')
  const explodedMainHouse = makeLayer('Assembly_MainHouse')
  const explodedUpperStructure = makeLayer('Assembly_UpperStructure')
  const explodedRoof = makeLayer('Assembly_Roof')

  const stats = { wallLogs: 0, stones: 0, triangles: 0 }
  const lightAnchors = { lanterns: [] as THREE.Vector3[], windows: [] as THREE.Vector3[] }

  const registerObject = (
    obj: THREE.Mesh | THREE.Group,
    id: string,
    name: string,
    category: HouseComponentCategory,
    materialDesc: string,
    positionDesc: string,
    dimDesc: string,
    description: string,
  ): void => {
    obj.userData.houseId = id
    obj.userData.category = category
    metadataMap.set(obj, {
      id,
      name,
      category,
      material: materialDesc,
      position: positionDesc,
      dimensions: dimDesc,
      description,
      source: 'Procedural model based on 5 reference views',
      mesh: obj,
    })
  }

  // --- Small construction helpers -------------------------------------------
  type LogExtra = Partial<LogOptions> & { tint?: Tint; capMat?: THREE.Material; spread?: number }

  const log = (
    batch: PartBatch,
    a: THREE.Vector3,
    b: THREE.Vector3,
    radius: number,
    mat: THREE.Material,
    o: LogExtra = {},
  ): void => {
    const { tint, capMat, spread, ...rest } = o
    const geo = createLogGeometry({ length: a.distanceTo(b), radius, seed: nextSeed(), ...rest })
    batch.addLog(geo, mat, capMat ?? M.logEndGrain, {
      matrix: frameBetween(a, b),
      tint: tint ?? woodTint(rnd, spread ?? 1),
    })
  }

  type BoxExtra = BoxOptions & { rot?: readonly [number, number, number]; tint?: Tint }

  const box = (
    batch: PartBatch,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    pos: readonly [number, number, number],
    o: BoxExtra = {},
  ): void => {
    const { rot, tint, ...rest } = o
    batch.add(createBox(w, h, d, { seed: nextSeed(), ...rest }), mat, {
      position: pos,
      rotation: rot,
      tint: tint ?? woodTint(rnd, 0.5),
    })
  }

  /** A board spanning two points (local Y kept upright). */
  const board = (
    batch: PartBatch,
    a: THREE.Vector3,
    b: THREE.Vector3,
    height: number,
    thickness: number,
    mat: THREE.Material,
    o: BoxExtra = {},
  ): void => {
    const { tint, rot: _rot, ...rest } = o
    void _rot
    batch.add(createBox(a.distanceTo(b), height, thickness, { seed: nextSeed(), ...rest }), mat, {
      matrix: frameBetween(a, b),
      tint: tint ?? woodTint(rnd, 0.5),
    })
  }

  /** A masonry shaft built from individually modelled, slightly irregular stones. */
  const stoneShaft = (
    batch: PartBatch,
    cx: number,
    cz: number,
    y0: number,
    y1: number,
    sx: number,
    sz: number,
    courseH: number,
  ): void => {
    box(batch, sx - 0.08, y1 - y0, sz - 0.08, M.mortar, [cx, (y0 + y1) / 2, cz], {
      bevel: 0,
      tileU: T.gravel,
      tileV: T.gravel,
      tint: [1, 1, 1],
    })
    const joint = 0.014
    let y = y0
    let course = 0
    while (y < y1 - 0.03) {
      let h = courseH * (0.8 + rnd() * 0.5)
      if (y1 - (y + h) < courseH * 0.5) h = y1 - y
      const alongX = course % 2 === 0
      const lenA = alongX ? sx : sz
      const lenB = alongX ? sz : sx
      for (const side of [-1, 1]) {
        const n = lenA > 0.9 ? (rnd() < 0.5 ? 3 : 2) : rnd() < 0.3 ? 1 : 2
        const cuts: number[] = [-lenA / 2]
        for (let k = 1; k < n; k++) cuts.push(-lenA / 2 + (lenA * (k + (rnd() - 0.5) * 0.45)) / n)
        cuts.push(lenA / 2)
        for (let k = 0; k < n; k++) {
          const bulgeB = (rnd() - 0.35) * 0.035
          const s0 = cuts[k] - (k === 0 ? (rnd() - 0.35) * 0.035 : 0)
          const s1 = cuts[k + 1] + (k === n - 1 ? (rnd() - 0.35) * 0.035 : 0)
          const wA = s1 - s0 - joint
          const dB = lenB / 2 + bulgeB - joint * 0.5
          const cA = (s0 + s1) / 2
          const cB = side * (lenB / 4 + bulgeB / 2 + joint * 0.25)
          const geo = createBox(alongX ? wA : dB, h - joint, alongX ? dB : wA, {
            bevel: 0.016 + rnd() * 0.014,
            tileU: T.stone,
            tileV: T.stone,
            seed: nextSeed(),
          })
          batch.add(geo, M.stoneMasonry, {
            position: [cx + (alongX ? cA : cB), y + h / 2, cz + (alongX ? cB : cA)],
            rotation: [0, (rnd() - 0.5) * 0.03, 0],
            tint: stoneTint(rnd),
          })
          stats.stones++
        }
      }
      y += h
      course++
    }
  }

  const D = HOUSE_DIMENSIONS
  const DECK_TOP = D.deckTop
  const PIER_TOP = 1.15

  // ============================================================================
  // 1. FOUNDATION: STONE PIERS, GIRDERS, SILLS
  // ============================================================================
  const pierPositions = [
    { x: -5.4, z: 3.8 },
    { x: -3.2, z: 3.8 },
    { x: -1.4, z: 3.8 },
    { x: 1.4, z: 3.8 },
    { x: 3.2, z: 3.8 },
    { x: 5.4, z: 3.8 },
    { x: -5.4, z: -3.8 },
    { x: -3.2, z: -3.8 },
    { x: -1.1, z: -3.8 },
    { x: 1.1, z: -3.8 },
    { x: 3.2, z: -3.8 },
    { x: 5.4, z: -3.8 },
    { x: -5.4, z: 0 },
    { x: 5.4, z: 0 },
    { x: -2.0, z: 0 },
    { x: 2.0, z: 0 },
  ]

  pierPositions.forEach((pos, idx) => {
    const b = new PartBatch()
    // footing pad
    box(b, 0.98, 0.1, 0.98, M.stoneCap, [pos.x, 0.03, pos.z], {
      bevel: 0.02,
      tileU: T.stone,
      tileV: T.stone,
      tint: [0.8, 0.8, 0.8],
    })
    stoneShaft(b, pos.x, pos.z, 0.08, PIER_TOP - 0.07, 0.78, 0.78, 0.2)
    // cap stone
    box(b, 0.86, 0.07, 0.86, M.stoneMasonry, [pos.x, PIER_TOP - 0.035, pos.z], {
      bevel: 0.02,
      tileU: T.stone,
      tileV: T.stone,
      tint: stoneTint(rnd),
    })
    const pier = b.build(`Pier_${idx + 1}`)
    registerObject(
      pier,
      `foundation-pier-${idx + 1}`,
      `Stone Pier #${idx + 1}`,
      'Foundation',
      'Fieldstone masonry (individual stones, recessed mortar)',
      `X: ${pos.x.toFixed(1)}, Z: ${pos.z.toFixed(1)}`,
      `0.8m × ${PIER_TOP.toFixed(2)}m × 0.8m`,
      'Stone foundation pier carrying the log girders of the elevated deck.',
    )
    foundationGroup.add(pier)
  })

  {
    // Log girders bearing on the pier caps, plus ground sills tying the piers together.
    const b = new PartBatch()
    for (const z of [-3.8, 0, 3.8]) {
      log(b, V(-5.98, PIER_TOP + 0.14, z), V(5.98, PIER_TOP + 0.14, z), 0.14, M.logWood, { taper: 0.97 })
    }
    for (const z of [-3.8, 3.8]) {
      log(b, V(-5.4, 0.14, z), V(5.4, 0.14, z), 0.1, M.logWood, { capStart: false, capEnd: false, spread: 1.4 })
    }
    for (const x of [-5.4, 5.4]) {
      log(b, V(x, 0.14, -3.8), V(x, 0.14, 3.8), 0.1, M.logWood, { capStart: false, capEnd: false, spread: 1.4 })
    }
    b.buildInto(foundationGroup)
  }

  // Split firewood stacked between the piers.
  const woodpilePositions = [
    { x: -4.3, z: 3.8, desc: 'Front-Left Under-Deck Firewood Stack' },
    { x: 4.3, z: 3.8, desc: 'Front-Right Under-Deck Firewood Stack' },
    { x: -2.15, z: -3.8, desc: 'Rear-Left Under-Deck Firewood Stack' },
    { x: 0, z: -3.8, desc: 'Rear-Center Under-Deck Firewood Stack' },
    { x: 2.15, z: -3.8, desc: 'Rear-Right Under-Deck Firewood Stack' },
    { x: 4.3, z: -3.8, desc: 'Rear-Right Corner Firewood Stack' },
  ]
  woodpilePositions.forEach((wp, idx) => {
    const b = new PartBatch()
    const narrow = Math.abs(wp.x) < 3
    const baseCount = narrow ? 4 : 6
    const rowsCount = narrow ? 3 : 4
    const r0 = 0.085
    for (let row = 0; row < rowsCount; row++) {
      const count = baseCount - row
      for (let i = 0; i < count; i++) {
        const r = r0 * (0.82 + rnd() * 0.3)
        const x = wp.x + (i - (count - 1) / 2) * r0 * 2.02 + (rnd() - 0.5) * 0.02
        const y = r0 + row * r0 * 1.74 + (rnd() - 0.5) * 0.01
        const len = 0.46 + rnd() * 0.12
        const zc = wp.z + (rnd() - 0.5) * 0.07
        log(b, V(x, y, zc - len / 2), V(x, y, zc + len / 2), r, M.firewoodBark, {
          capMat: M.firewoodEnd,
          taper: 0.96,
          wobble: 0.06,
          radialSegments: 9,
          chamfer: 0.008,
          tint: woodTint(rnd, 1.2),
        })
      }
    }
    const pile = b.build(`Firewood_${idx + 1}`)
    registerObject(
      pile,
      `firewood-stack-${idx + 1}`,
      wp.desc,
      'Details',
      'Split hardwood and cedar rounds',
      `X: ${wp.x.toFixed(1)}, Z: ${wp.z.toFixed(1)}`,
      narrow ? '0.7m × 0.5m × 0.5m' : '1.0m × 0.65m × 0.5m',
      'Firewood rounds stacked between the stone foundation piers.',
    )
    detailsGroup.add(pile)
  })

  // ============================================================================
  // 2. WRAPAROUND PORCH & DECK
  // ============================================================================
  {
    const b = new PartBatch()
    box(b, 11.52, 0.06, 8.32, M.porchDeck, [0, DECK_TOP - 0.03, 0], {
      bevel: 0.006,
      tileU: T.plankU,
      tileV: T.plankV,
      grain: 0,
      tint: [1, 1, 1],
    })
    const deck = b.build('DeckBoards')
    registerObject(
      deck,
      'porch-deck-platform',
      'Wraparound Porch Flooring',
      'Porch',
      'Weathered timber deck boards',
      `Y: ${DECK_TOP.toFixed(2)}m elevation`,
      '11.5m × 8.3m',
      'Continuous wraparound timber deck on log joists and girders.',
    )
    porchGroup.add(deck)
  }

  {
    const b = new PartBatch()
    // floor joists
    for (let i = 0; i < 15; i++) {
      const x = -5.18 + i * 0.74
      log(b, V(x, 1.53, -4.1), V(x, 1.53, 4.1), 0.1, M.logWood, { capStart: false, capEnd: false })
    }
    // rim logs (the visible deck edge), crossing at the corners with projecting ends
    for (const z of [-D.deckHalfZ, D.deckHalfZ]) {
      log(b, V(-6.2, 1.53, z), V(6.2, 1.53, z), 0.14, M.logWood, { taper: 0.97 })
    }
    for (const x of [-D.deckHalfX, D.deckHalfX]) {
      log(b, V(x, 1.46, -4.6), V(x, 1.46, 4.6), 0.14, M.logWood, { taper: 0.97 })
    }
    b.buildInto(porchGroup)
  }

  const columnPositions = [
    { x: -5.4, z: 3.8 },
    { x: -3.2, z: 3.8 },
    { x: -1.3, z: 3.8 },
    { x: 1.3, z: 3.8 },
    { x: 3.2, z: 3.8 },
    { x: 5.4, z: 3.8 },
    { x: -5.4, z: -3.8 },
    { x: -3.2, z: -3.8 },
    { x: -1.1, z: -3.8 },
    { x: 1.1, z: -3.8 },
    { x: 3.2, z: -3.8 },
    { x: 5.4, z: -3.8 },
    { x: -5.4, z: 0 },
    { x: 5.4, z: 0 },
  ]
  const HEADER_Y = 4.08
  const HEADER_R = 0.17

  columnPositions.forEach((pos, idx) => {
    const b = new PartBatch()
    log(b, V(pos.x, DECK_TOP - 0.02, pos.z), V(pos.x, HEADER_Y - 0.06, pos.z), 0.185, M.porchPost, {
      taper: 0.88,
      flare: 0.1,
      wobble: 0.04,
      bow: 0.012,
      capStart: false,
      capEnd: false,
      radialSegments: 18,
    })
    const col = b.build(`Column_${idx + 1}`)
    registerObject(
      col,
      `porch-column-${idx + 1}`,
      `Porch Column #${idx + 1}`,
      'Porch',
      'Peeled pine log',
      `X: ${pos.x.toFixed(1)}, Z: ${pos.z.toFixed(1)}`,
      `Ø 0.37m × ${(HEADER_Y - DECK_TOP).toFixed(2)}m`,
      'Round log column carrying the porch roof header beams.',
    )
    porchGroup.add(col)
  })

  {
    // Header beams with crossing, projecting ends.
    const b = new PartBatch()
    for (const z of [-3.8, 3.8]) {
      log(b, V(-5.85, HEADER_Y, z), V(5.85, HEADER_Y, z), HEADER_R, M.porchPost, { taper: 0.97 })
    }
    for (const x of [-5.4, 5.4]) {
      log(b, V(x, HEADER_Y - 0.03, -4.25), V(x, HEADER_Y - 0.03, 4.25), HEADER_R, M.porchPost, { taper: 0.97 })
    }
    b.buildInto(porchGroup)
  }

  // ============================================================================
  // 3. PORCH RAILINGS & BALUSTRADES
  // ============================================================================
  const RAIL_TOP = DECK_TOP + 0.92
  const RAIL_BOTTOM = DECK_TOP + 0.13

  const railSection = (b: PartBatch, p1: THREE.Vector3, p2: THREE.Vector3): void => {
    const dir = p2.clone().sub(p1)
    const len = dir.length()
    dir.normalize()
    const a = p1.clone().addScaledVector(dir, 0.14)
    const e = p2.clone().addScaledVector(dir, -0.14)
    const tint = woodTint(rnd, 0.8)
    log(b, a.clone().setY(a.y + RAIL_TOP), e.clone().setY(e.y + RAIL_TOP), 0.058, M.railingWood, {
      capStart: false,
      capEnd: false,
      taper: 0.97,
      radialSegments: 10,
      tint,
    })
    log(b, a.clone().setY(a.y + RAIL_BOTTOM), e.clone().setY(e.y + RAIL_BOTTOM), 0.048, M.railingWood, {
      capStart: false,
      capEnd: false,
      taper: 0.97,
      radialSegments: 8,
      tint,
    })
    const span = len - 0.28
    const n = Math.max(1, Math.round(span / 0.135) - 1)
    for (let i = 1; i <= n; i++) {
      const p = a.clone().addScaledVector(dir, (span * i) / (n + 1))
      log(b, p.clone().setY(p.y + RAIL_BOTTOM), p.clone().setY(p.y + RAIL_TOP), 0.026, M.railingWood, {
        capStart: false,
        capEnd: false,
        taper: 0.92,
        wobble: 0.05,
        radialSegments: 6,
        spread: 0.8,
      })
    }
  }

  const buildRailing = (points: [number, number][], id: string, name: string): void => {
    const b = new PartBatch()
    let total = 0
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = V(points[i][0], 0, points[i][1])
      const p2 = V(points[i + 1][0], 0, points[i + 1][1])
      total += p1.distanceTo(p2)
      railSection(b, p1, p2)
    }
    const group = b.build(`Railing_${id}`)
    const mid = points[Math.floor(points.length / 2)]
    registerObject(
      group,
      `railing-${id}`,
      name,
      'Railings',
      'Peeled log rails with round spindles',
      `Around (${mid[0].toFixed(1)}, ${mid[1].toFixed(1)})`,
      `Span: ${total.toFixed(1)}m × 0.92m high`,
      'Log porch balustrade: round top and bottom rails with individual round spindles between the columns.',
    )
    railingsGroup.add(group)
  }

  buildRailing(
    [
      [-5.4, 3.8],
      [-3.2, 3.8],
      [-1.3, 3.8],
    ],
    'front-left',
    'Front-Left Porch Balustrade',
  )
  buildRailing(
    [
      [1.3, 3.8],
      [3.2, 3.8],
      [5.4, 3.8],
    ],
    'front-right',
    'Front-Right Porch Balustrade',
  )
  buildRailing(
    [
      [-5.4, -3.8],
      [-3.2, -3.8],
      [-1.1, -3.8],
      [1.1, -3.8],
      [3.2, -3.8],
      [5.4, -3.8],
    ],
    'rear-full',
    'Rear Porch Balustrade',
  )
  buildRailing(
    [
      [-5.4, -3.8],
      [-5.4, 0],
      [-5.4, 3.8],
    ],
    'left-side',
    'Left Side Porch Balustrade',
  )
  buildRailing(
    [
      [5.4, 3.8],
      [5.4, 0],
      [5.4, -3.8],
    ],
    'right-side',
    'Right Side Porch Balustrade',
  )

  // ============================================================================
  // 4. CENTRAL FRONT STAIRCASE
  // ============================================================================
  const STAIR_TOP_Z = D.deckHalfZ + 0.14
  const STAIR_STEPS = 7
  const STAIR_RISE = DECK_TOP / (STAIR_STEPS + 1)
  const STAIR_RUN = 0.275
  const STAIR_FOOT_Z = STAIR_TOP_Z + STAIR_STEPS * STAIR_RUN
  {
    const b = new PartBatch()
    for (let i = 1; i <= STAIR_STEPS; i++) {
      const y = i * STAIR_RISE
      const z = STAIR_TOP_Z + (STAIR_STEPS - i + 0.5) * STAIR_RUN
      box(b, 2.24, 0.07, STAIR_RUN + 0.045, M.stairWood, [0, y - 0.035, z], {
        bevel: 0.014,
        segments: 2,
        grain: 0,
        tint: woodTint(rnd, 0.7),
      })
    }
    const slope = STAIR_RISE / STAIR_RUN
    const yAt = (z: number): number => DECK_TOP - STAIR_RISE - 0.07 - 0.12 - (z - (STAIR_TOP_Z + STAIR_RUN / 2)) * slope
    const zLow = STAIR_FOOT_Z + 0.02
    for (const x of [-1.0, 0, 1.0]) {
      log(b, V(x, yAt(STAIR_TOP_Z - 0.05), STAIR_TOP_Z - 0.05), V(x, Math.max(0.0, yAt(zLow)), zLow), 0.11, M.porchPost, {
        taper: 0.96,
        capStart: false,
      })
    }
    stairsGroup.add(b.build('StairFlight'))
  }
  {
    // handrails with spindles
    const b = new PartBatch()
    for (const sx of [-1, 1]) {
      const x = sx * 1.2
      const foot = V(x, 0, STAIR_FOOT_Z - 0.1)
      const topRail = V(sx * 1.3, RAIL_TOP, 3.86)
      const lowTop = foot.clone().setY(0.98)
      const dz = lowTop.z - topRail.z
      const railSlope = (topRail.y - lowTop.y) / dz
      log(b, lowTop, topRail, 0.058, M.railingWood, { capStart: false, capEnd: false, radialSegments: 10 })
      const lowB = lowTop.clone().setY(lowTop.y - 0.74)
      const topB = topRail.clone().setY(topRail.y - 0.74)
      log(b, lowB, topB, 0.045, M.railingWood, { capStart: false, capEnd: false, radialSegments: 8 })
      const n = Math.round(dz / 0.15)
      for (let i = 1; i < n; i++) {
        const k = i / n
        const z = lowTop.z - dz * k
        const px = x + (topRail.x - x) * k
        const yTop = lowTop.y + railSlope * dz * k
        log(b, V(px, yTop - 0.74, z), V(px, yTop, z), 0.026, M.railingWood, {
          capStart: false,
          capEnd: false,
          radialSegments: 6,
          spread: 0.8,
        })
      }
    }
    stairsGroup.add(b.build('StairRails'))
  }
  const stairsContainer = new THREE.Group()
  stairsContainer.name = 'FrontStaircase'
  while (stairsGroup.children.length > 0) stairsContainer.add(stairsGroup.children[0])
  registerObject(
    stairsContainer,
    'front-staircase-assembly',
    'Central Front Grand Staircase',
    'Stairs',
    'Timber treads on log stringers, log handrails',
    `Front center (Z: ${STAIR_TOP_Z.toFixed(1)}m to ${STAIR_FOOT_Z.toFixed(1)}m)`,
    `2.2m wide × ${STAIR_STEPS} treads × ${DECK_TOP.toFixed(2)}m rise`,
    'Open-riser entry stair: thick timber treads on three log stringers with spindled log handrails.',
  )
  stairsGroup.add(stairsContainer)

  // Newel posts at the stair foot
  for (const sx of [-1, 1]) {
    const b = new PartBatch()
    const x = sx * 1.2
    log(b, V(x, -0.05, STAIR_FOOT_Z - 0.1), V(x, 1.16, STAIR_FOOT_Z - 0.1), 0.1, M.porchPost, {
      capStart: false,
      taper: 0.9,
      flare: 0.08,
      chamfer: 0.05,
    })
    const newel = b.build(sx < 0 ? 'Newel_Left' : 'Newel_Right')
    registerObject(
      newel,
      sx < 0 ? 'newel-stair-left' : 'newel-stair-right',
      sx < 0 ? 'Left Stair Newel Post' : 'Right Stair Newel Post',
      'Railings',
      'Peeled log post',
      `X: ${x.toFixed(1)}, Z: ${(STAIR_FOOT_Z - 0.1).toFixed(1)}`,
      'Ø 0.2m × 1.2m',
      'Log newel post terminating the stair handrail at ground level.',
    )
    railingsGroup.add(newel)
  }

  // ============================================================================
  // 5. MAIN LOG WALLS (ROUND LOGS, SADDLE-NOTCHED CORNERS, CHINKING)
  // ============================================================================
  const WX = D.wallHalfX
  const WZ = D.wallHalfZ
  const LOG_R = 0.15
  const COURSE = 0.28
  const LOG_EXT = 0.5
  const RIDGE_Y = D.ridgeY
  const EAVE_Z = 3.05
  const EAVE_Y = 5.82
  const ROOF_M = (RIDGE_Y - EAVE_Y) / EAVE_Z
  const ROOF_T = 0.14
  const ROOF_TV = ROOF_T * Math.sqrt(1 + ROOF_M * ROOF_M)
  const ROOF_HALF_X = 4.95
  const mainRoofY = (z: number): number => RIDGE_Y - ROOF_M * Math.abs(z)

  interface Opening {
    a0: number
    a1: number
    y0: number
    y1: number
  }

  const DOOR_W = 1.24
  const DOOR_H = 2.13
  const frontOpenings: Opening[] = [
    { a0: -DOOR_W / 2 - 0.04, a1: DOOR_W / 2 + 0.04, y0: DECK_TOP - 0.2, y1: DECK_TOP + DOOR_H + 0.06 },
    { a0: -2.4 - 0.69, a1: -2.4 + 0.69, y0: 2.05 - 0.04, y1: 3.35 + 0.04 },
    { a0: 2.4 - 0.69, a1: 2.4 + 0.69, y0: 2.05 - 0.04, y1: 3.35 + 0.04 },
  ]
  const rearOpenings: Opening[] = [-2.6, -0.9, 0.9, 2.6].map((c) => ({ a0: c - 0.64, a1: c + 0.64, y0: 2.06, y1: 3.34 }))
  const sideOpenings: Opening[] = [
    { a0: -1.1 - 0.64, a1: -1.1 + 0.64, y0: 2.06, y1: 3.34 },
    { a0: 1.1 - 0.64, a1: 1.1 + 0.64, y0: 2.06, y1: 3.34 },
    { a0: -0.47, a1: 0.47, y0: 6.26, y1: 7.14 },
  ]

  {
    const b = new PartBatch()
    const course = (
      axis: 'x' | 'z',
      fixed: number,
      y: number,
      half: number,
      openings: Opening[],
      capEnds: boolean,
    ): void => {
      const tint = woodTint(rnd)
      const r = LOG_R * (0.95 + rnd() * 0.1)
      let segs: [number, number][] = [[-half, half]]
      for (const o of openings) {
        if (y + r * 0.55 > o.y0 && y - r * 0.55 < o.y1) {
          const next: [number, number][] = []
          for (const [s, e] of segs) {
            if (o.a1 <= s || o.a0 >= e) {
              next.push([s, e])
              continue
            }
            if (o.a0 - s > 0.12) next.push([s, o.a0])
            if (e - o.a1 > 0.12) next.push([o.a1, e])
          }
          segs = next
        }
      }
      const flip = rnd() < 0.5
      for (const [s, e] of segs) {
        const p0 = axis === 'x' ? V(s, y, fixed) : V(fixed, y, s)
        const p1 = axis === 'x' ? V(e, y, fixed) : V(fixed, y, e)
        const startCap = capEnds && s === -half
        const endCap = capEnds && e === half
        log(b, flip ? p1 : p0, flip ? p0 : p1, r, M.logWood, {
          tint,
          capStart: flip ? endCap : startCap,
          capEnd: flip ? startCap : endCap,
          taper: 0.975,
          wobble: 0.03,
          chamfer: 0.035,
        })
        // recessed chinking strip behind the log bulge
        const len = e - s
        const mid = (s + e) / 2
        const chinkTint: Tint = [0.9 + rnd() * 0.1, 0.9 + rnd() * 0.1, 0.9 + rnd() * 0.1]
        b.add(new THREE.BoxGeometry(axis === 'x' ? len : 0.17, COURSE, axis === 'x' ? 0.17 : len), M.chinking, {
          position: axis === 'x' ? [mid, y, fixed] : [fixed, y, mid],
          tint: chinkTint,
        })
      }
      stats.wallLogs++
    }

    // Front & rear walls: 15 courses
    for (let c = 0; c < 15; c++) {
      const y = 1.75 + c * COURSE
      course('x', WZ, y, WX + LOG_EXT, frontOpenings, true)
      course('x', -WZ, y, WX + LOG_EXT, rearOpenings, true)
    }
    // Side walls sit half a course higher (saddle-notched crossing) and continue up
    // into the gables, each course cut back to the roof line.
    for (let c = 0; ; c++) {
      const y = 1.75 + COURSE * 0.5 + c * COURSE
      const roofHalf = (RIDGE_Y - ROOF_TV - (y + LOG_R) - 0.02) / ROOF_M
      if (roofHalf < 0.45) break
      const half = Math.min(WZ + LOG_EXT, roofHalf)
      course('z', -WX, y, half, sideOpenings, true)
      course('z', WX, y, half, sideOpenings, true)
    }
    // Gable peak infill behind the top courses
    for (const x of [-WX, WX]) {
      const slab = createSlab(
        [V(x, 7.55, -0.8), V(x, 7.55, 0.8), V(x, RIDGE_Y - ROOF_TV, 0)],
        0.1,
        T.woodU,
        T.woodV,
        V(Math.sign(x), 0, 0),
      )
      b.add(slab.top, M.roofDeck, { tint: [0.8, 0.8, 0.8] })
      b.add(slab.rest, M.roofDeck, { tint: [0.8, 0.8, 0.8] })
    }
    // Purlin and ridge-pole ends projecting through the gables
    for (const sx of [-1, 1]) {
      const x0 = sx * (WX - 0.4)
      const x1 = sx * (ROOF_HALF_X - 0.08)
      log(b, V(x0, RIDGE_Y - ROOF_TV - 0.17, 0), V(x1, RIDGE_Y - ROOF_TV - 0.17, 0), 0.16, M.porchPost, {
        capStart: false,
      })
      for (const z of [-1.55, 1.55]) {
        const y = mainRoofY(z) - ROOF_TV - 0.145
        log(b, V(x0, y, z), V(x1, y, z), 0.13, M.porchPost, { capStart: false })
      }
    }
    b.buildInto(mainWallsGroup)
    mainWallsGroup.userData.logCount = stats.wallLogs
    mainWallsGroup.userData.logProfile = 'round'
  }

  registerObject(
    mainWallsGroup,
    'main-log-walls',
    'Horizontal Log Wall System',
    'Main Walls',
    'Peeled round pine logs with chinking',
    `Y: ${DECK_TOP.toFixed(2)}m to gable peaks`,
    `8.6m wide × 5.6m deep, ${stats.wallLogs} log courses`,
    'Stacked round-log walls with saddle-notched crossing corners, projecting log ends, chinking between courses and log gables.',
  )

  // ============================================================================
  // 6. DOORS & WINDOWS
  // ============================================================================
  const F = M.windowFrame
  const frameTint = (): Tint => woodTint(rnd, 0.35)

  const addGlazing = (b: PartBatch, w: number, h: number, z: number, backZ: number): void => {
    b.add(new THREE.PlaneGeometry(w, h), M.glass, { position: [0, 0, z] })
    b.add(new THREE.PlaneGeometry(w + 0.02, h + 0.02), M.interiorBackdrop, { position: [0, 0, backZ] })
  }

  const createWindow = (
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    rotY: number,
    id: string,
    name: string,
    posDesc: string,
    parent: THREE.Object3D = windowsGroup,
    panes: [number, number] = [2, 2],
  ): THREE.Group => {
    const b = new PartBatch()
    const z0 = -0.3
    const z1 = 0.165
    const dl = z1 - z0
    const zc = (z0 + z1) / 2
    // jamb liner
    box(b, 0.04, h + 0.08, dl, F, [-(w / 2 + 0.02), 0, zc], { grain: 1, bevel: 0.004, tint: frameTint() })
    box(b, 0.04, h + 0.08, dl, F, [w / 2 + 0.02, 0, zc], { grain: 1, bevel: 0.004, tint: frameTint() })
    box(b, w, 0.04, dl, F, [0, h / 2 + 0.02, zc], { bevel: 0.004, tint: frameTint() })
    box(b, w, 0.04, dl, F, [0, -h / 2 - 0.02, zc], { bevel: 0.004, tint: frameTint() })
    // exterior casing
    const cw = 0.11
    const ct = 0.05
    const cz = z1 + ct / 2
    box(b, cw, h + 0.1, ct, F, [-(w / 2 + cw / 2 + 0.02), 0, cz], { grain: 1, bevel: 0.012, tint: frameTint() })
    box(b, cw, h + 0.1, ct, F, [w / 2 + cw / 2 + 0.02, 0, cz], { grain: 1, bevel: 0.012, tint: frameTint() })
    box(b, w + 2 * cw + 0.14, cw + 0.02, ct + 0.02, F, [0, h / 2 + cw / 2 + 0.04, cz + 0.005], {
      bevel: 0.012,
      tint: frameTint(),
    })
    // sloped sill and apron
    box(b, w + 2 * cw + 0.18, 0.06, 0.22, F, [0, -h / 2 - 0.07, z1 + 0.04], {
      rot: [0.13, 0, 0],
      bevel: 0.014,
      segments: 2,
      tint: frameTint(),
    })
    box(b, w + 2 * cw, 0.09, 0.03, F, [0, -h / 2 - 0.155, z1 + 0.015], { bevel: 0.008, tint: frameTint() })
    // sash
    const sw = 0.05
    const sz = 0.03
    box(b, sw, h, 0.045, F, [-(w / 2 - sw / 2), 0, sz], { grain: 1, bevel: 0.006, tint: frameTint() })
    box(b, sw, h, 0.045, F, [w / 2 - sw / 2, 0, sz], { grain: 1, bevel: 0.006, tint: frameTint() })
    box(b, w - 2 * sw, sw, 0.045, F, [0, h / 2 - sw / 2, sz], { bevel: 0.006, tint: frameTint() })
    box(b, w - 2 * sw, sw + 0.015, 0.045, F, [0, -h / 2 + sw / 2 + 0.007, sz], { bevel: 0.006, tint: frameTint() })
    // muntins
    const gw = w - 2 * sw
    const gh = h - 2 * sw
    for (let i = 1; i < panes[0]; i++) {
      box(b, 0.024, gh, 0.03, F, [-gw / 2 + (gw * i) / panes[0], 0, sz], { grain: 1, bevel: 0.004, tint: frameTint() })
    }
    for (let j = 1; j < panes[1]; j++) {
      box(b, gw, j === 1 && panes[1] === 2 ? 0.036 : 0.024, 0.03, F, [0, -gh / 2 + (gh * j) / panes[1], sz], {
        bevel: 0.004,
        tint: frameTint(),
      })
    }
    addGlazing(b, gw, gh, sz - 0.005, z0 + 0.01)
    const winGroup = b.build(`Window_${id}`)
    winGroup.position.set(x, y, z)
    winGroup.rotation.y = rotY
    registerObject(
      winGroup,
      id,
      name,
      'Windows',
      'Stained timber frame, divided-light glazing',
      posDesc,
      `${w.toFixed(1)}m × ${h.toFixed(1)}m window`,
      'Divided-light window set into the log wall: jamb liner, exterior casing, sloped sill, sash and muntins.',
    )
    parent.add(winGroup)
    return winGroup
  }

  createWindow(1.3, 1.3, -2.4, 2.7, WZ, 0, 'window-front-left', 'Front-Left Main Window', 'Front Facade Left')
  createWindow(1.3, 1.3, 2.4, 2.7, WZ, 0, 'window-front-right', 'Front-Right Main Window', 'Front Facade Right')
  createWindow(1.2, 1.2, -WX, 2.7, 1.1, -Math.PI / 2, 'window-left-1', 'Left Facade Window #1', 'Left Side Wall')
  createWindow(1.2, 1.2, -WX, 2.7, -1.1, -Math.PI / 2, 'window-left-2', 'Left Facade Window #2', 'Left Side Wall')
  createWindow(1.2, 1.2, WX, 2.7, 1.1, Math.PI / 2, 'window-right-1', 'Right Facade Window #1', 'Right Side Wall')
  createWindow(1.2, 1.2, WX, 2.7, -1.1, Math.PI / 2, 'window-right-2', 'Right Facade Window #2', 'Right Side Wall')
  createWindow(1.2, 1.2, -2.6, 2.7, -WZ, Math.PI, 'window-rear-1', 'Rear Facade Window #1', 'Rear Wall Left')
  createWindow(1.2, 1.2, -0.9, 2.7, -WZ, Math.PI, 'window-rear-2', 'Rear Facade Window #2', 'Rear Wall Center-Left')
  createWindow(1.2, 1.2, 0.9, 2.7, -WZ, Math.PI, 'window-rear-3', 'Rear Facade Window #3', 'Rear Wall Center-Right')
  createWindow(1.2, 1.2, 2.6, 2.7, -WZ, Math.PI, 'window-rear-4', 'Rear Facade Window #4', 'Rear Wall Right')
  createWindow(0.8, 0.8, -WX, 6.7, 0, -Math.PI / 2, 'window-gable-left', 'Left Gable Loft Window', 'Left Gable')
  createWindow(0.8, 0.8, WX, 6.7, 0, Math.PI / 2, 'window-gable-right', 'Right Gable Loft Window', 'Right Gable')

  lightAnchors.windows.push(V(-2.4, 2.9, WZ + 0.9), V(2.4, 2.9, WZ + 0.9), V(0, 2.9, -WZ - 0.9))

  // Front entry door
  {
    const b = new PartBatch()
    const w = DOOR_W
    const h = DOOR_H
    const z0 = -0.3
    const z1 = 0.165
    const dl = z1 - z0
    const zc = (z0 + z1) / 2
    box(b, 0.045, h + 0.05, dl, F, [-(w / 2 + 0.022), 0, zc], { grain: 1, bevel: 0.004, tint: frameTint() })
    box(b, 0.045, h + 0.05, dl, F, [w / 2 + 0.022, 0, zc], { grain: 1, bevel: 0.004, tint: frameTint() })
    box(b, w, 0.045, dl, F, [0, h / 2 + 0.022, zc], { bevel: 0.004, tint: frameTint() })
    const cw = 0.13
    const cz = z1 + 0.028
    box(b, cw, h + 0.06, 0.055, F, [-(w / 2 + cw / 2 + 0.03), 0, cz], { grain: 1, bevel: 0.014, tint: frameTint() })
    box(b, cw, h + 0.06, 0.055, F, [w / 2 + cw / 2 + 0.03, 0, cz], { grain: 1, bevel: 0.014, tint: frameTint() })
    box(b, w + 2 * cw + 0.2, cw + 0.04, 0.075, F, [0, h / 2 + cw / 2 + 0.06, cz + 0.008], {
      bevel: 0.014,
      tint: frameTint(),
    })
    // threshold
    box(b, w + 0.1, 0.04, 0.34, F, [0, -h / 2 + 0.005, 0.05], { bevel: 0.01, tint: [0.7, 0.7, 0.7] })
    // door leaf
    const DW = M.doorWood
    const lz = 0.0
    const stile = 0.15
    const doorTint = (): Tint => woodTint(rnd, 0.3)
    box(b, stile, h - 0.03, 0.055, DW, [-(w / 2 - stile / 2), 0, lz], { grain: 1, bevel: 0.008, tint: doorTint() })
    box(b, stile, h - 0.03, 0.055, DW, [w / 2 - stile / 2, 0, lz], { grain: 1, bevel: 0.008, tint: doorTint() })
    const iw = w - 2 * stile
    const yTop = h / 2 - 0.015
    const yBot = -h / 2 + 0.015
    box(b, iw, 0.15, 0.055, DW, [0, yTop - 0.075, lz], { bevel: 0.008, tint: doorTint() })
    box(b, iw, 0.24, 0.055, DW, [0, yBot + 0.12, lz], { bevel: 0.008, tint: doorTint() })
    const lockY = -0.08
    box(b, iw, 0.16, 0.055, DW, [0, lockY, lz], { bevel: 0.008, tint: doorTint() })
    // lower plank panel
    const panelBottom = yBot + 0.24
    const panelTop = lockY - 0.08
    const ph = panelTop - panelBottom
    for (let i = 0; i < 4; i++) {
      const pw = iw / 4
      box(b, pw - 0.006, ph, 0.03, DW, [-iw / 2 + pw * (i + 0.5), (panelTop + panelBottom) / 2, lz - 0.006], {
        grain: 1,
        bevel: 0.006,
        tint: doorTint(),
      })
    }
    // upper glazed lights
    const glassBottom = lockY + 0.08
    const glassTop = yTop - 0.15
    const gh = glassTop - glassBottom
    const gy = (glassTop + glassBottom) / 2
    box(b, 0.03, gh, 0.035, DW, [0, gy, lz], { grain: 1, bevel: 0.004, tint: doorTint() })
    box(b, iw, 0.03, 0.035, DW, [0, gy, lz], { bevel: 0.004, tint: doorTint() })
    b.add(new THREE.PlaneGeometry(iw, gh), M.glass, { position: [0, gy, lz] })
    b.add(new THREE.PlaneGeometry(w, h), M.interiorBackdrop, { position: [0, 0, z0 + 0.01] })
    // hardware
    box(b, 0.045, 0.22, 0.012, M.metalFlue, [w / 2 - 0.075, lockY, lz + 0.034], {
      bevel: 0.004,
      tileU: 0.5,
      tileV: 0.5,
      tint: [0.5, 0.5, 0.5],
    })
    const lever = new THREE.CylinderGeometry(0.011, 0.011, 0.12, 8)
    b.add(lever, M.metalFlue, {
      position: [w / 2 - 0.12, lockY + 0.03, lz + 0.07],
      rotation: [0, 0, Math.PI / 2],
      tint: [0.5, 0.5, 0.5],
    })
    b.add(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8), M.metalFlue, {
      position: [w / 2 - 0.075, lockY + 0.03, lz + 0.05],
      rotation: [Math.PI / 2, 0, 0],
      tint: [0.5, 0.5, 0.5],
    })

    // Wall lanterns flanking the door
    const lanternY = 0.42
    for (const lx of [-1.0, 1.0]) {
      const iron = M.lanternIron
      const base: [number, number, number] = [lx, lanternY, 0.17]
      box(b, 0.1, 0.26, 0.02, iron, [base[0], base[1], base[2]], { bevel: 0.004, tileU: 0.5, tileV: 0.5, tint: [1, 1, 1] })
      box(b, 0.025, 0.025, 0.13, iron, [base[0], base[1] + 0.09, base[2] + 0.07], {
        bevel: 0.003,
        tileU: 0.5,
        tileV: 0.5,
        tint: [1, 1, 1],
      })
      const cx = base[0]
      const cy = base[1] - 0.02
      const cz2 = base[2] + 0.13
      for (const [px, pz] of [
        [-0.065, -0.065],
        [0.065, -0.065],
        [-0.065, 0.065],
        [0.065, 0.065],
      ]) {
        box(b, 0.012, 0.24, 0.012, iron, [cx + px, cy, cz2 + pz], { bevel: 0, tileU: 0.5, tileV: 0.5, tint: [1, 1, 1] })
      }
      box(b, 0.15, 0.014, 0.15, iron, [cx, cy - 0.12, cz2], { bevel: 0.003, tileU: 0.5, tileV: 0.5, tint: [1, 1, 1] })
      const hood = new THREE.ConeGeometry(0.13, 0.09, 4)
      b.add(hood, iron, { position: [cx, cy + 0.165, cz2], rotation: [0, Math.PI / 4, 0] })
      b.add(new THREE.CylinderGeometry(0.04, 0.05, 0.16, 10), M.lanternGlow, { position: [cx, cy - 0.02, cz2] })
    }

    const doorGroup = b.build('FrontDoor')
    const doorY = DECK_TOP + h / 2 + 0.02
    doorGroup.position.set(0, doorY, WZ)
    registerObject(
      doorGroup,
      'front-entry-door',
      'Front Entrance Timber Door',
      'Doors',
      'Stained plank door with glazed upper lights, iron hardware and lanterns',
      `Front center (Z: ${WZ.toFixed(1)}m)`,
      `${w.toFixed(2)}m × ${h.toFixed(2)}m`,
      'Frame-and-plank entry door with four glazed upper lights, lever handle and a pair of iron wall lanterns.',
    )
    doorsGroup.add(doorGroup)
    lightAnchors.lanterns.push(V(-1.0, doorY + lanternY, WZ + 0.42), V(1.0, doorY + lanternY, WZ + 0.42))
  }

  // ============================================================================
  // 7. PORCH HIP ROOF
  // ============================================================================
  const PORCH_EAVE_Y = 4.2
  const PORCH_WALL_Y = 4.95
  const PORCH_OUT_X = 5.95
  const PORCH_OUT_Z = 4.35
  const PORCH_IN_X = 4.45
  const PORCH_IN_Z = 2.85
  const PORCH_T = 0.09
  const PORCH_M = (PORCH_WALL_Y - PORCH_EAVE_Y) / (PORCH_OUT_Z - PORCH_IN_Z)

  const roofPlane = (b: PartBatch, pts: THREE.Vector3[], thickness: number, shade = 1): void => {
    const slab = createSlab(pts, thickness, T.shingleU, T.shingleV)
    const k = shade * (0.94 + rnd() * 0.1)
    b.add(slab.top, M.shingleRoof, { tint: [k, k, k] })
    b.add(slab.rest, M.roofDeck, { tint: [0.85, 0.85, 0.85] })
  }

  {
    const b = new PartBatch()
    const ey = PORCH_EAVE_Y
    const wy = PORCH_WALL_Y
    const ox = PORCH_OUT_X
    const oz = PORCH_OUT_Z
    const ix = PORCH_IN_X
    const iz = PORCH_IN_Z
    roofPlane(b, [V(-ox, ey, oz), V(ox, ey, oz), V(ix, wy, iz), V(-ix, wy, iz)], PORCH_T)
    roofPlane(b, [V(ox, ey, -oz), V(-ox, ey, -oz), V(-ix, wy, -iz), V(ix, wy, -iz)], PORCH_T)
    roofPlane(b, [V(-ox, ey, -oz), V(-ox, ey, oz), V(-ix, wy, iz), V(-ix, wy, -iz)], PORCH_T)
    roofPlane(b, [V(ox, ey, oz), V(ox, ey, -oz), V(ix, wy, -iz), V(ix, wy, iz)], PORCH_T)

    // hip rolls
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        log(b, V(sx * (ox + 0.03), ey + 0.02, sz * (oz + 0.03)), V(sx * ix, wy + 0.035, sz * iz), 0.06, M.shingleTrim, {
          capMat: M.shingleTrim,
          taper: 1,
          wobble: 0.01,
          radialSegments: 8,
          tint: [0.95, 0.95, 0.95],
        })
        // hip rafter underneath
        log(
          b,
          V(sx * (ox + 0.12), ey - 0.2, sz * (oz + 0.12)),
          V(sx * (ix - 0.1), wy - 0.2, sz * (iz - 0.1)),
          0.075,
          M.porchPost,
          {},
        )
      }
    }
    // fascia
    const fy = ey - 0.075
    const ft: Tint = [0.78, 0.78, 0.78]
    box(b, 2 * ox + 0.08, 0.15, 0.035, F, [0, fy, oz + 0.02], { bevel: 0.006, tint: ft })
    box(b, 2 * ox + 0.08, 0.15, 0.035, F, [0, fy, -oz - 0.02], { bevel: 0.006, tint: ft })
    box(b, 0.035, 0.15, 2 * oz + 0.08, F, [-ox - 0.02, fy, 0], { bevel: 0.006, grain: 2, tint: ft })
    box(b, 0.035, 0.15, 2 * oz + 0.08, F, [ox + 0.02, fy, 0], { bevel: 0.006, grain: 2, tint: ft })

    // log rafters, tails exposed under the eave
    const rafterY = (run: number): number => ey + run * PORCH_M - PORCH_T * 1.12 - 0.075
    for (let x = -5.55; x <= 5.56; x += 0.74) {
      const zStart = Math.max(WZ + 0.12, Math.abs(x) - 1.6 + 0.1)
      if (oz - zStart < 0.35) continue
      for (const sz of [-1, 1]) {
        log(
          b,
          V(x, rafterY(oz - zStart), sz * zStart),
          V(x, rafterY(-0.14), sz * (oz + 0.14)),
          0.062,
          M.porchPost,
          { capStart: false, taper: 0.92, radialSegments: 8 },
        )
      }
    }
    for (let z = -3.7; z <= 3.71; z += 0.74) {
      const xStart = Math.max(WX + 0.12, Math.abs(z) + 1.6 + 0.1)
      if (ox - xStart < 0.35) continue
      for (const sx of [-1, 1]) {
        log(
          b,
          V(sx * xStart, rafterY(ox - xStart), z),
          V(sx * (ox + 0.14), rafterY(-0.14), z),
          0.062,
          M.porchPost,
          { capStart: false, taper: 0.92, radialSegments: 8 },
        )
      }
    }
    const porchRoof = b.build('PorchRoof')
    registerObject(
      porchRoof,
      'porch-hip-roof-skirt',
      'Wraparound Porch Hip Roof',
      'Roof',
      'Weathered cedar shakes on log rafters',
      `Eave Y: ${ey.toFixed(1)}m, wall Y: ${wy.toFixed(2)}m`,
      '11.9m × 8.7m hip skirt',
      'Four-sided hip roof over the wraparound deck: shake-covered planes, hip rolls, fascia and exposed log rafter tails.',
    )
    roofGroup.add(porchRoof)
  }

  // ============================================================================
  // 8. FRONT TRUSS GABLE & LOFT BALCONY
  // ============================================================================
  const GABLE_M = 0.94
  const GABLE_HALF = 2.75
  const GABLE_FRONT_Z = 3.75
  const GABLE_WALL_Z = 2.0
  const GABLE_TV = ROOF_T * Math.sqrt(1 + GABLE_M * GABLE_M)
  const gableY = (dx: number): number => RIDGE_Y - GABLE_M * Math.abs(dx)
  const valleyZ = (dx: number): number => (Math.abs(dx) * GABLE_M) / ROOF_M
  const BALCONY_Y = 6.1
  {
    const b = new PartBatch()
    // roof planes, cut along the valleys where they meet the main roof
    for (const s of [-1, 1]) {
      roofPlane(
        b,
        [
          V(0, RIDGE_Y, 0),
          V(0, RIDGE_Y, GABLE_FRONT_Z),
          V(s * GABLE_HALF, gableY(GABLE_HALF), GABLE_FRONT_Z),
          V(s * GABLE_HALF, gableY(GABLE_HALF), valleyZ(GABLE_HALF)),
        ],
        ROOF_T,
      )
      // rake fascia
      board(
        b,
        V(s * (GABLE_HALF + 0.02), gableY(GABLE_HALF) - 0.1, GABLE_FRONT_Z + 0.02),
        V(0, RIDGE_Y - 0.1, GABLE_FRONT_Z + 0.02),
        0.2,
        0.04,
        F,
        { bevel: 0.006, tint: [0.78, 0.78, 0.78] },
      )
    }
    log(b, V(0, RIDGE_Y + 0.04, 0.1), V(0, RIDGE_Y + 0.04, GABLE_FRONT_Z + 0.04), 0.07, M.shingleTrim, {
      capMat: M.shingleTrim,
      taper: 1,
      wobble: 0.01,
      radialSegments: 8,
      tint: [0.95, 0.95, 0.95],
    })

    // king-post log truss in the gable face
    const TRUSS_Z = 3.46
    const TIE_Y = 6.0
    const rafterDrop = GABLE_TV + 0.16 / Math.cos(Math.atan(GABLE_M)) + 0.02
    const rafterY = (dx: number): number => gableY(dx) - rafterDrop
    log(b, V(-2.3, TIE_Y, TRUSS_Z), V(2.3, TIE_Y, TRUSS_Z), 0.17, M.porchPost, { taper: 0.97 })
    for (const s of [-1, 1]) {
      log(b, V(s * 2.66, rafterY(2.66), TRUSS_Z + 0.02), V(s * 0.05, rafterY(0.05), TRUSS_Z + 0.02), 0.15, M.porchPost, {
        capEnd: false,
        taper: 0.95,
      })
      // diagonal struts
      log(b, V(s * 0.12, TIE_Y + 0.2, TRUSS_Z - 0.02), V(s * 1.12, rafterY(1.12) - 0.05, TRUSS_Z - 0.02), 0.1, M.porchPost, {
        capStart: false,
        capEnd: false,
      })
      // purlins poking through the truss
      for (const dx of [0.95, 1.9]) {
        const y = gableY(dx) - GABLE_TV - 0.14
        log(b, V(s * dx, y, GABLE_WALL_Z - 0.1), V(s * dx, y, GABLE_FRONT_Z - 0.03), 0.12, M.porchPost, {
          capStart: false,
        })
      }
    }
    log(b, V(0, TIE_Y - 0.05, TRUSS_Z), V(0, rafterY(0) + 0.05, TRUSS_Z), 0.14, M.porchPost, {
      capStart: false,
      capEnd: false,
      taper: 0.94,
    })
    log(b, V(0, RIDGE_Y - GABLE_TV - 0.17, GABLE_WALL_Z - 0.1), V(0, RIDGE_Y - GABLE_TV - 0.17, GABLE_FRONT_Z - 0.03), 0.15, M.porchPost, {
      capStart: false,
    })

    // loft balcony: cantilevered log beams, deck boards, log balustrade
    for (const x of [-1.7, -0.6, 0.6, 1.7]) {
      log(b, V(x, BALCONY_Y - 0.2, WZ - 0.2), V(x, BALCONY_Y - 0.2, TRUSS_Z + 0.26), 0.12, M.porchPost, { capStart: false })
    }
    box(b, 4.5, 0.07, TRUSS_Z - GABLE_WALL_Z + 0.12, M.porchDeck, [0, BALCONY_Y - 0.035, (TRUSS_Z + GABLE_WALL_Z) / 2 + 0.04], {
      bevel: 0.006,
      tileU: T.plankU,
      tileV: T.plankV,
      tint: [0.95, 0.95, 0.95],
    })
    const railZ = TRUSS_Z - 0.2
    const railTop = BALCONY_Y + 0.8
    const railBot = BALCONY_Y + 0.14
    for (const s of [-1, 1]) {
      const xa = s * 0.16
      const xb = s * 1.42
      log(b, V(xa, railTop, railZ), V(xb, railTop, railZ), 0.05, M.railingWood, { capStart: false, capEnd: false, radialSegments: 9 })
      log(b, V(xa, railBot, railZ), V(xb, railBot, railZ), 0.042, M.railingWood, { capStart: false, capEnd: false, radialSegments: 8 })
      log(b, V(xb + s * 0.03, BALCONY_Y, railZ), V(xb + s * 0.03, railTop + 0.12, railZ), 0.075, M.porchPost, { capStart: false })
      for (let i = 1; i <= 8; i++) {
        const x = xa + ((xb - xa) * i) / 9
        log(b, V(x, railBot, railZ), V(x, railTop, railZ), 0.024, M.railingWood, {
          capStart: false,
          capEnd: false,
          radialSegments: 6,
          spread: 0.8,
        })
      }
    }

    // glazed gable wall behind the balcony
    const gz = GABLE_WALL_Z
    const wallY = (dx: number): number => gableY(dx) - GABLE_TV - 0.02
    const baseY = BALCONY_Y
    const halfBase = (RIDGE_Y - GABLE_TV - 0.02 - baseY) / GABLE_M
    const tri = (z: number, inset: number): THREE.BufferGeometry => {
      const hb = halfBase - inset
      const top = wallY(0) - inset
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute([-hb, baseY, z, hb, baseY, z, 0, top, z], 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0.05, 0.1, 0.95, 0.1, 0.5, 0.95], 2))
      return g
    }
    b.add(tri(gz, 0.05), M.glass)
    b.add(tri(gz - 0.38, -0.2), M.interiorBackdrop)
    box(b, halfBase * 2, 0.12, 0.12, F, [0, baseY + 0.06, gz], { bevel: 0.01, tint: frameTint() })
    for (const dx of [-1.5, -0.75, 0, 0.75, 1.5]) {
      const top = wallY(dx)
      if (top - baseY < 0.3) continue
      box(b, dx === 0 ? 0.12 : 0.09, top - baseY, 0.1, F, [dx, (top + baseY) / 2, gz], {
        grain: 1,
        bevel: 0.01,
        tint: frameTint(),
      })
    }
    const transomY = baseY + 1.05
    const transomHalf = (RIDGE_Y - GABLE_TV - 0.02 - transomY) / GABLE_M
    box(b, transomHalf * 2, 0.09, 0.1, F, [0, transomY, gz], { bevel: 0.01, tint: frameTint() })
    for (const s of [-1, 1]) {
      board(b, V(s * halfBase, baseY, gz), V(0, wallY(0), gz), 0.12, 0.12, F, { bevel: 0.01, tint: frameTint() })
    }

    const gable = b.build('FrontGable')
    registerObject(
      gable,
      'central-front-gable',
      'Upper Front Timber Gable & Balcony',
      'Roof',
      'Round-log king-post truss, glazed gable wall, log balustrade',
      `Upper facade center (Y: ${BALCONY_Y.toFixed(1)}m to ${RIDGE_Y.toFixed(2)}m)`,
      `${(GABLE_HALF * 2).toFixed(1)}m span × ${(RIDGE_Y - BALCONY_Y).toFixed(2)}m rise`,
      'Front cross gable with an exposed king-post log truss, purlin ends, a cantilevered loft balcony and a glazed gable wall.',
    )
    roofGroup.add(gable)
    lightAnchors.windows.push(V(0, BALCONY_Y + 1.0, GABLE_WALL_Z + 0.8))
  }

  // ============================================================================
  // 9. MAIN ROOF
  // ============================================================================
  {
    const b = new PartBatch()
    const hx = ROOF_HALF_X
    // rear slope (dormers intersect it)
    roofPlane(b, [V(-hx, RIDGE_Y, 0), V(hx, RIDGE_Y, 0), V(hx, EAVE_Y, -EAVE_Z), V(-hx, EAVE_Y, -EAVE_Z)], ROOF_T)
    // front slope in two pieces, cut along the valleys of the front gable
    const vx = (EAVE_Z * ROOF_M) / GABLE_M
    for (const s of [-1, 1]) {
      roofPlane(b, [V(0, RIDGE_Y, 0), V(s * hx, RIDGE_Y, 0), V(s * hx, EAVE_Y, EAVE_Z), V(s * vx, EAVE_Y, EAVE_Z)], ROOF_T)
    }
    // ridge roll
    log(b, V(-hx - 0.04, RIDGE_Y + 0.04, 0), V(hx + 0.04, RIDGE_Y + 0.04, 0), 0.075, M.shingleTrim, {
      capMat: M.shingleTrim,
      taper: 1,
      wobble: 0.01,
      radialSegments: 8,
      tint: [0.95, 0.95, 0.95],
    })
    // rake boards and eave fascia
    const ft: Tint = [0.78, 0.78, 0.78]
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        board(
          b,
          V(sx * (hx + 0.02), EAVE_Y - 0.1, sz * (EAVE_Z + 0.02)),
          V(sx * (hx + 0.02), RIDGE_Y - 0.1, 0),
          0.2,
          0.04,
          F,
          { bevel: 0.006, tint: ft },
        )
      }
    }
    box(b, 2 * hx + 0.08, 0.16, 0.035, F, [0, EAVE_Y - 0.13, -EAVE_Z - 0.02], { bevel: 0.006, tint: ft })
    for (const s of [-1, 1]) {
      const x0 = s * vx
      const x1 = s * (hx + 0.04)
      box(b, Math.abs(x1 - x0), 0.16, 0.035, F, [(x0 + x1) / 2, EAVE_Y - 0.13, EAVE_Z + 0.02], { bevel: 0.006, tint: ft })
    }
    // chimney flashing
    box(b, 1.16, 0.05, 1.3, M.metalFlue, [-3.2, mainRoofY(0.5) - 0.005, -0.5], {
      rot: [-Math.atan(ROOF_M), 0, 0],
      bevel: 0.004,
      tileU: 0.8,
      tileV: 0.8,
      tint: [0.75, 0.75, 0.75],
    })
    const mainRoof = b.build('MainRoof')
    registerObject(
      mainRoof,
      'main-roof-structure',
      'Main Pitched Gable Roof',
      'Roof',
      'Weathered cedar shakes, timber fascia and ridge roll',
      `Ridge Y: ${RIDGE_Y.toFixed(2)}m`,
      `${(hx * 2).toFixed(1)}m × ${(EAVE_Z * 2).toFixed(1)}m`,
      'Transverse gable roof with a real slab thickness, rake boards, eave fascia and a ridge roll; purlin ends project at the log gables.',
    )
    roofGroup.add(mainRoof)
  }

  // ============================================================================
  // 10. REAR ROOF DORMERS
  // ============================================================================
  interface DormerConfig {
    x: number
    halfW: number
    eaveY: number
    peakY: number
    zFace: number
    win: [number, number]
    id: string
    name: string
    posDesc: string
    dimDesc: string
    description: string
    kingPost: boolean
  }

  const buildDormer = (c: DormerConfig): void => {
    const b = new PartBatch()
    const dm = (c.peakY - c.eaveY) / c.halfW
    const dtv = 0.1 * Math.sqrt(1 + dm * dm)
    const sideOver = 0.28
    const zFront = c.zFace - 0.34
    const baseY = mainRoofY(c.zFace) - 0.05
    const dy = (dx: number): number => c.peakY - dm * Math.abs(dx) + dm * 0.06
    const zBack = (y: number): number => -(RIDGE_Y - y) / ROOF_M
    const dxMax = c.halfW + sideOver
    for (const s of [-1, 1]) {
      roofPlane(
        b,
        [
          V(c.x, dy(0), zBack(dy(0)) + 0.1),
          V(c.x, dy(0), zFront),
          V(c.x + s * dxMax, dy(dxMax), zFront),
          V(c.x + s * dxMax, dy(dxMax), zBack(dy(dxMax)) + 0.1),
        ],
        0.1,
      )
      // cheek wall
      const cheek = createSlab(
        [
          V(c.x + s * c.halfW, baseY, c.zFace),
          V(c.x + s * c.halfW, c.eaveY + 0.05, c.zFace),
          V(c.x + s * c.halfW, c.eaveY + 0.05, zBack(c.eaveY + 0.05) + 0.05),
        ],
        0.1,
        T.woodU,
        T.woodV,
        V(s, 0, 0),
      )
      b.add(cheek.top, M.logWood, { tint: [0.82, 0.8, 0.78] })
      b.add(cheek.rest, M.logWood, { tint: [0.82, 0.8, 0.78] })
      // rake fascia + barge log
      board(
        b,
        V(c.x + s * (dxMax + 0.02), dy(dxMax) - 0.08, zFront - 0.02),
        V(c.x, dy(0) - 0.08, zFront - 0.02),
        0.15,
        0.035,
        F,
        { bevel: 0.006, tint: [0.78, 0.78, 0.78] },
      )
      const drop = dtv + 0.1 / Math.cos(Math.atan(dm)) + 0.03
      log(
        b,
        V(c.x + s * (c.halfW + 0.2), dy(c.halfW + 0.2) - drop, c.zFace - 0.14),
        V(c.x + s * 0.03, dy(0.03) - drop, c.zFace - 0.14),
        0.09,
        M.porchPost,
        { capEnd: false },
      )
      // corner post
      log(b, V(c.x + s * (c.halfW - 0.02), baseY - 0.1, c.zFace - 0.06), V(c.x + s * (c.halfW - 0.02), c.eaveY, c.zFace - 0.06), 0.1, M.porchPost, {
        capStart: false,
        capEnd: false,
      })
    }
    log(b, V(c.x, dy(0) + 0.035, zBack(dy(0)) + 0.2), V(c.x, dy(0) + 0.035, zFront - 0.04), 0.06, M.shingleTrim, {
      capMat: M.shingleTrim,
      taper: 1,
      wobble: 0.01,
      radialSegments: 8,
      tint: [0.95, 0.95, 0.95],
    })
    // face wall: stacked short logs up to the eave, plank gable above
    const faceWinY = (baseY + c.eaveY) / 2 + 0.1
    for (let y = baseY + 0.1; y < c.eaveY - 0.05; y += 0.2) {
      const tint = woodTint(rnd)
      const besideWindow = Math.abs(y - faceWinY) < c.win[1] / 2 + 0.12
      if (!besideWindow) {
        // full-width log above / below the window opening
        log(b, V(c.x - c.halfW + 0.05, y, c.zFace), V(c.x + c.halfW - 0.05, y, c.zFace), 0.105, M.logWood, { capStart: false, capEnd: false, tint })
        continue
      }
      for (const s of [-1, 1]) {
        const x0 = c.x + s * (c.win[0] / 2 + 0.03)
        const x1 = c.x + s * (c.halfW - 0.05)
        if (Math.abs(x1 - x0) > 0.1) {
          log(b, V(x0, y, c.zFace), V(x1, y, c.zFace), 0.105, M.logWood, { capStart: false, capEnd: false, tint })
        }
      }
    }
    box(b, c.halfW * 2, c.eaveY - baseY + 0.1, 0.1, M.chinking, [c.x, (c.eaveY + baseY) / 2, c.zFace + 0.06], {
      bevel: 0,
      tint: [0.8, 0.8, 0.8],
    })
    const gableSlab = createSlab(
      [V(c.x - c.halfW, c.eaveY, c.zFace), V(c.x + c.halfW, c.eaveY, c.zFace), V(c.x, c.peakY - 0.03, c.zFace)],
      0.1,
      T.woodU,
      T.woodV,
      V(0, 0, -1),
    )
    b.add(gableSlab.top, M.roofDeck, { tint: [0.95, 0.9, 0.85] })
    b.add(gableSlab.rest, M.roofDeck, { tint: [0.95, 0.9, 0.85] })
    // tie log with projecting ends, optional king post
    log(b, V(c.x - c.halfW - 0.22, c.eaveY + 0.02, c.zFace - 0.12), V(c.x + c.halfW + 0.22, c.eaveY + 0.02, c.zFace - 0.12), 0.1, M.porchPost, {})
    if (c.kingPost) {
      log(b, V(c.x, c.eaveY + 0.05, c.zFace - 0.13), V(c.x, c.peakY - 0.2, c.zFace - 0.13), 0.08, M.porchPost, {
        capStart: false,
        capEnd: false,
      })
    }
    const dormer = b.build(`Dormer_${c.id}`)
    registerObject(dormer, c.id, c.name, 'Dormers', 'Log-framed gabled dormer, shake roof', c.posDesc, c.dimDesc, c.description)
    dormersGroup.add(dormer)
    createWindow(c.win[0], c.win[1], c.x, faceWinY, c.zFace + 0.12, Math.PI, `${c.id}-window`, `${c.name} Window`, c.posDesc, dormer)
  }

  buildDormer({
    x: 1.8,
    halfW: 1.2,
    eaveY: 7.15,
    peakY: 8.2,
    zFace: -2.72,
    win: [1.1, 0.82],
    id: 'dormer-rear-large',
    name: 'Main Rear Timber Dormer',
    posDesc: 'Rear slope right (X: 1.8m)',
    dimDesc: '2.4m wide × 2.1m high gabled dormer',
    description: 'Large rear gabled dormer with log corner posts, tie log, king post and a divided-light window lighting the loft.',
    kingPost: true,
  })
  buildDormer({
    x: -1.9,
    halfW: 0.8,
    eaveY: 6.95,
    peakY: 7.7,
    zFace: -2.72,
    win: [0.7, 0.6],
    id: 'dormer-rear-small',
    name: 'Secondary Rear Dormer',
    posDesc: 'Rear slope left (X: -1.9m)',
    dimDesc: '1.6m wide × 1.6m high gabled dormer',
    description: 'Smaller gabled dormer on the left of the rear slope.',
    kingPost: false,
  })

  // ============================================================================
  // 11. STONE CHIMNEY
  // ============================================================================
  {
    const b = new PartBatch()
    const cx = -3.2
    const cz = -0.5
    const top = 9.5
    stoneShaft(b, cx, cz, 0.02, top, 0.98, 0.98, 0.21)
    box(b, 1.2, 0.14, 1.2, M.stoneCap, [cx, top + 0.07, cz], { bevel: 0.025, segments: 2, tileU: T.stone, tileV: T.stone, tint: [0.92, 0.92, 0.92] })
    box(b, 1.04, 0.1, 1.04, M.stoneCap, [cx, top + 0.19, cz], { bevel: 0.03, segments: 2, tileU: T.stone, tileV: T.stone, tint: [0.85, 0.85, 0.85] })
    // clay flue liner
    b.add(new THREE.CylinderGeometry(0.2, 0.22, 0.22, 16, 1, true), M.stoneCap, {
      position: [cx, top + 0.35, cz],
      tint: [0.75, 0.52, 0.4],
    })
    // metal cowl on four legs
    for (const [lx, lz] of [
      [-0.36, 0.36],
      [0.36, 0.36],
      [-0.36, -0.36],
      [0.36, -0.36],
    ]) {
      b.add(new THREE.CylinderGeometry(0.016, 0.016, 0.3, 6), M.metalFlue, { position: [cx + lx, top + 0.39, cz + lz] })
    }
    box(b, 0.92, 0.03, 0.92, M.metalFlue, [cx, top + 0.55, cz], { bevel: 0.006, tileU: 0.8, tileV: 0.8, tint: [1, 1, 1] })
    const hood = new THREE.ConeGeometry(0.66, 0.16, 4)
    b.add(hood, M.metalFlue, { position: [cx, top + 0.645, cz], rotation: [0, Math.PI / 4, 0] })
    const chimney = b.build('StoneChimney')
    registerObject(
      chimney,
      'stone-chimney-shaft',
      'Stacked Stone Fireplace Chimney',
      'Chimney',
      'Fieldstone masonry, cast crown, clay flue, steel rain cap',
      `X: ${cx.toFixed(1)}m, Z: ${cz.toFixed(1)}m`,
      `1.0m × 1.0m × ${D.chimneyTop.toFixed(1)}m tall`,
      'Fieldstone chimney rising from grade through the rear roof slope, built from individually laid stones with a cast crown and a steel rain cap.',
    )
    chimneyGroup.add(chimney)
  }

  // ============================================================================
  // ASSEMBLY
  // ============================================================================
  explodedFoundation.add(foundationGroup)
  explodedFoundation.add(detailsGroup)

  explodedPorch.add(porchGroup)
  explodedPorch.add(railingsGroup)
  explodedPorch.add(stairsGroup)

  explodedMainHouse.add(mainWallsGroup)
  explodedMainHouse.add(doorsGroup)
  explodedMainHouse.add(windowsGroup)

  explodedRoof.add(roofGroup)
  explodedRoof.add(dormersGroup)
  explodedRoof.add(chimneyGroup)

  rootGroup.add(explodedFoundation)
  rootGroup.add(explodedPorch)
  rootGroup.add(explodedMainHouse)
  rootGroup.add(explodedUpperStructure)
  rootGroup.add(explodedRoof)

  rootGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh) {
      const g = mesh.geometry
      stats.triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3
    }
  })

  return {
    rootGroup,
    metadataMap,
    layerGroups: {
      foundation: foundationGroup,
      porch: porchGroup,
      railings: railingsGroup,
      stairs: stairsGroup,
      mainWalls: mainWallsGroup,
      windows: windowsGroup,
      doors: doorsGroup,
      roof: roofGroup,
      dormers: dormersGroup,
      chimney: chimneyGroup,
      details: detailsGroup,
    },
    assembliesForExploded: {
      foundation: explodedFoundation,
      porch: explodedPorch,
      mainHouse: explodedMainHouse,
      upperStructure: explodedUpperStructure,
      roof: explodedRoof,
    },
    lightAnchors,
    stats,
  }
}

/** Releases every geometry owned by a built house (materials are owned by the material set). */
export function disposeHouseModel(model: BuiltHouseModel): void {
  model.rootGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh) mesh.geometry.dispose()
  })
  model.metadataMap.clear()
}

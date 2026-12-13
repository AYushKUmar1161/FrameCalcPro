import { describe, it, expect } from 'vitest'
import { calculateFramingEstimate } from '../../../services/framingCalculator'
import { DEFAULT_FRAMING_SETTINGS } from '../../../data/constants'
import { getDefaultMaterialPrices } from '../../../data/defaultPrices'
import { demoProject } from '../../../data/demoProject'
import type { Opening, Project, Wall } from '../../../types/project'
import {
  derivePieces,
  reconcileWithEstimate,
  splitPlateRun,
  type CutPiece,
  type LumberSize,
  type PieceRole,
} from './pieces'

function createProject(overrides?: Partial<Project>): Project {
  return {
    id: 'cutlist-test',
    name: 'Cut List Test',
    projectType: 'exterior',
    measurementSystem: 'imperial',
    walls: [],
    openings: [],
    settings: { ...DEFAULT_FRAMING_SETTINGS },
    materialPrices: getDefaultMaterialPrices(),
    customTakeoffLines: [],
    lineOverrides: {},
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function select(pieces: CutPiece[], role: PieceRole, size?: LumberSize): CutPiece[] {
  return pieces.filter((p) => p.role === role && (size === undefined || p.size === size))
}

function lengths(pieces: CutPiece[]): number[] {
  return pieces.map((p) => p.lengthIn)
}

const wallA: Wall = { id: 'wa', name: 'Wall A', length: 12, height: 8 }
const wallB: Wall = { id: 'wb', name: 'Wall B', length: 10, height: 8 }
const door: Opening = {
  id: 'd1',
  type: 'door',
  name: 'Door',
  wallId: 'wa',
  width: 36,
  height: 80,
  quantity: 1,
  headerSize: '2x8',
}
const window48: Opening = {
  id: 'w1',
  type: 'window',
  name: 'Window',
  wallId: 'wb',
  width: 48,
  height: 48,
  quantity: 1,
  headerSize: '2x6',
}

describe('derivePieces: one 12 ft x 8 ft wall, 16" O.C., double top plate, one 3 ft door', () => {
  const project = createProject({ walls: [wallA], openings: [door] })
  const estimate = calculateFramingEstimate(project)
  const { pieces, notes } = derivePieces(project)

  it('cuts every full-height stud to wall height minus three plates', () => {
    // 96 - 1.5 (bottom) - 2 x 1.5 (double top) = 91.5
    const common = select(pieces, 'common-stud')
    expect(common).toHaveLength(10) // ceil(144 / 16) + 1
    expect(new Set(lengths(common))).toEqual(new Set([91.5]))
    expect(lengths(select(pieces, 'end-stud'))).toEqual([91.5, 91.5])
    expect(select(pieces, 'corner-stud')).toHaveLength(0) // a single wall has no corners
    expect(lengths(select(pieces, 'king-stud'))).toEqual([91.5, 91.5])
    expect(select(pieces, 'additional-stud')).toHaveLength(0)
  })

  it('cuts jacks to the underside of the header', () => {
    // Rough opening 80 + 3 = 83 from the subfloor, minus the 1.5 bottom plate.
    expect(lengths(select(pieces, 'jack-stud'))).toEqual([81.5, 81.5])
  })

  it('builds the header from two pieces of opening width + 3 in the header size', () => {
    const headers = select(pieces, 'header')
    expect(headers).toHaveLength(2)
    expect(lengths(headers)).toEqual([39, 39])
    expect(headers.every((p) => p.size === '2x8' && p.openingName === 'Door')).toBe(true)
  })

  it('adds the door-header cripples the estimate does not count, flagged as such', () => {
    // Plate underside 93, header top 83 + 7.25 = 90.25 -> 2.75; ceil(36 / 16) - 1 = 2.
    const cripples = select(pieces, 'cripple-above')
    expect(lengths(cripples)).toEqual([2.75, 2.75])
    expect(cripples.every((p) => !p.inEstimate)).toBe(true)
    expect(select(pieces, 'cripple-below')).toHaveLength(0)
    expect(select(pieces, 'sill')).toHaveLength(0)
  })

  it('produces one bottom and two top plates at wall length', () => {
    expect(lengths(select(pieces, 'bottom-plate'))).toEqual([144])
    expect(lengths(select(pieces, 'top-plate'))).toEqual([144, 144])
  })

  it('produces one block of spacing - 1.5 per stud bay', () => {
    const blocks = select(pieces, 'blocking')
    expect(blocks).toHaveLength(9) // ceil(144 / 16)
    expect(new Set(lengths(blocks))).toEqual(new Set([14.5]))
  })

  it('accounts for every piece and tags it with the wall and lumber size', () => {
    expect(pieces).toHaveLength(32) // 10 + 2 + 2 + 2 + 2 hdr + 2 cripple + 3 plates + 9 blocks
    expect(pieces.every((p) => p.wallId === 'wa' && p.wallName === 'Wall A')).toBe(true)
    expect(pieces.filter((p) => p.size === '2x4')).toHaveLength(30)
    expect(new Set(pieces.map((p) => p.id)).size).toBe(pieces.length)
    expect(notes).toEqual([])
  })

  it('reconciles with calculateFramingEstimate', () => {
    expect(estimate.studBreakdown.totalRequired).toBe(16)
    const rec = reconcileWithEstimate(pieces, estimate, project)
    expect(rec.studPieces).toBe(16)
    expect(rec.studsMatch).toBe(true)
    expect(rec.plateLength).toBeCloseTo(36, 6)
    expect(rec.estimatePlateLength).toBe(36)
    expect(rec.platesMatch).toBe(true)
    expect(rec.headerFeet).toBeCloseTo(6.5, 6)
    expect(rec.headersMatch).toBe(true)
    expect(rec.uncountedPieces).toBe(2)
    expect(rec.matches).toBe(true)
  })

  it('drops the uncounted pieces on request', () => {
    const counted = derivePieces(project, { includeUncounted: false }).pieces
    expect(counted).toHaveLength(30)
    expect(counted.every((p) => p.inEstimate)).toBe(true)
  })
})

describe('derivePieces: two walls with a window', () => {
  const project = createProject({ walls: [wallA, wallB], openings: [door, window48] })
  const estimate = calculateFramingEstimate(project)
  const { pieces } = derivePieces(project)
  const onB = pieces.filter((p) => p.wallId === 'wb')

  it('gives each wall three corner studs for a 3-stud corner', () => {
    expect(select(pieces, 'corner-stud')).toHaveLength(6)
    expect(select(onB, 'corner-stud')).toHaveLength(3)
  })

  it('frames the window at the standard head height', () => {
    // Head at 83, 2x6 header 5.5 deep, plate underside 93.
    expect(lengths(select(onB, 'jack-stud'))).toEqual([81.5, 81.5])
    expect(lengths(select(onB, 'header', '2x6'))).toEqual([51, 51])
    // Counted by the estimate: ceil(48 / 16) - 1 = 2 cripples, 93 - 88.5 = 4.5 long.
    const above = select(onB, 'cripple-above')
    expect(lengths(above)).toEqual([4.5, 4.5])
    expect(above.every((p) => p.inEstimate)).toBe(true)
    // Not counted: sill between the jacks, and cripples under it.
    // Sill top = 83 - (48 + 3) = 32; cripple = 32 - 1.5 sill - 1.5 plate = 29.
    expect(lengths(select(onB, 'sill'))).toEqual([48])
    const below = select(onB, 'cripple-below')
    expect(lengths(below)).toEqual([29, 29])
    expect(below.every((p) => !p.inEstimate)).toBe(true)
  })

  it('reconciles with the estimate', () => {
    // Base 10 + 9, end 4, corner 6, king 4, jack 4, cripples 2.
    expect(estimate.studBreakdown.totalRequired).toBe(39)
    const rec = reconcileWithEstimate(pieces, estimate, project)
    expect(rec.studPieces).toBe(39)
    expect(rec.plateLength).toBeCloseTo(66, 6)
    expect(rec.matches).toBe(true)
  })
})

describe('derivePieces: settings', () => {
  it('follows the single top plate, corner, blocking and additional-stud settings', () => {
    const project = createProject({
      walls: [wallA, wallB],
      settings: {
        ...DEFAULT_FRAMING_SETTINGS,
        topPlate: 'single',
        cornerType: 'california',
        blockingType: 'staggered',
        additionalStuds: 5,
        wallThickness: '2x6',
        studSpacing: '24',
      },
    })
    const { pieces } = derivePieces(project)
    expect(new Set(lengths(select(pieces, 'common-stud')))).toEqual(new Set([93])) // 96 - 3
    expect(select(pieces, 'corner-stud')).toHaveLength(4)
    expect(select(pieces, 'top-plate')).toHaveLength(2)
    const extra = select(pieces, 'additional-stud')
    expect(extra).toHaveLength(5)
    expect(extra.every((p) => p.wallId === null && p.lengthIn === 93)).toBe(true)
    // Bays: 6 and 5; staggered adds 15%: ceil(6.9) + ceil(5.75) = 7 + 6.
    const blocks = select(pieces, 'blocking')
    expect(blocks).toHaveLength(13)
    expect(blocks[0].lengthIn).toBe(22.5)
    expect(pieces.every((p) => p.size === '2x6')).toBe(true)
    const rec = reconcileWithEstimate(pieces, calculateFramingEstimate(project), project)
    expect(rec.matches).toBe(true)
  })

  it('emits no blocking when blocking is off', () => {
    const project = createProject({
      walls: [wallA],
      settings: { ...DEFAULT_FRAMING_SETTINGS, blockingType: 'none' },
    })
    expect(select(derivePieces(project).pieces, 'blocking')).toHaveLength(0)
  })

  it('multiplies opening framing by the opening quantity', () => {
    const project = createProject({ walls: [wallA, wallB], openings: [{ ...window48, quantity: 3 }] })
    const { pieces } = derivePieces(project)
    expect(select(pieces, 'king-stud')).toHaveLength(6)
    expect(select(pieces, 'jack-stud')).toHaveLength(6)
    expect(select(pieces, 'header')).toHaveLength(6)
    expect(select(pieces, 'sill')).toHaveLength(3)
    expect(select(pieces, 'cripple-above')).toHaveLength(6)
    expect(reconcileWithEstimate(pieces, calculateFramingEstimate(project), project).matches).toBe(true)
  })

  it('reports counted cripples that cannot exist instead of inventing them', () => {
    // A 2x12 header under an 8 ft double-plate wall reaches the plates.
    const project = createProject({
      walls: [wallA, wallB],
      openings: [{ ...window48, headerSize: '2x12' }],
    })
    const { pieces, notes } = derivePieces(project)
    expect(select(pieces, 'cripple-above')).toHaveLength(0)
    expect(notes.some((n) => n.includes('cripple'))).toBe(true)
    const rec = reconcileWithEstimate(pieces, calculateFramingEstimate(project), project)
    expect(rec.studsMatch).toBe(false)
    expect(rec.estimateStuds - rec.studPieces).toBe(2)
  })

  it('converts metric projects and reconciles plates in metres', () => {
    const project = createProject({
      measurementSystem: 'metric',
      walls: [{ id: 'm1', name: 'Metric wall', length: 3.6, height: 2.4 }],
    })
    const { pieces } = derivePieces(project)
    const plate = select(pieces, 'bottom-plate')[0]
    expect(plate.lengthIn).toBeCloseTo(3600 / 25.4, 6)
    expect(select(pieces, 'common-stud')[0].lengthIn).toBeCloseTo(2400 / 25.4 - 4.5, 6)
    const rec = reconcileWithEstimate(pieces, calculateFramingEstimate(project), project)
    expect(rec.plateLength).toBeCloseTo(10.8, 6)
    expect(rec.matches).toBe(true)
  })
})

describe('splitPlateRun', () => {
  it('leaves runs that fit alone', () => {
    expect(splitPlateRun(144, 192, 16)).toEqual([144])
    expect(splitPlateRun(192, 192, 16)).toEqual([192])
  })

  it('splits long runs into full lengths plus a remainder', () => {
    expect(splitPlateRun(480, 192, 16)).toEqual([192, 192, 96])
    expect(splitPlateRun(360, 192, 16)).toEqual([192, 168])
  })

  it('never leaves a splice stub shorter than 4 ft', () => {
    // 16 ft 2 in: a 2 in stub is moved back three stud spacings.
    expect(splitPlateRun(194, 192, 16)).toEqual([144, 50])
    const parts = splitPlateRun(194, 192, 16)
    expect(parts.reduce((a, b) => a + b, 0)).toBe(194)
  })
})

describe('demo project', () => {
  it('matches the estimate stud for stud and foot for foot', () => {
    const estimate = calculateFramingEstimate(demoProject)
    const { pieces, notes } = derivePieces(demoProject)
    const rec = reconcileWithEstimate(pieces, estimate, demoProject)
    expect(estimate.studBreakdown.totalRequired).toBe(150)
    expect(rec.studPieces).toBe(150)
    expect(rec.plateLength).toBeCloseTo(420, 6)
    expect(rec.estimatePlateLength).toBe(420)
    expect(rec.matches).toBe(true)
    expect(notes).toEqual([])
    // 40 ft plates are split for 16 ft stock: 192 + 192 + 96 per course.
    const north = pieces.filter((p) => p.wallId === 'wall-north-demo' && p.role === 'bottom-plate')
    expect(lengths(north)).toEqual([192, 192, 96])
  })
})

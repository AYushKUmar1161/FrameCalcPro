import { describe, it, expect } from 'vitest'
import { calculateFramingEstimate } from './framingCalculator'
import type { Project, Wall, Opening } from '../types/project'
import { DEFAULT_FRAMING_SETTINGS } from '../data/constants'
import { getDefaultMaterialPrices } from '../data/defaultPrices'

function createMockProject(overrides?: Partial<Project>): Project {
  return {
    id: 'test-project-1',
    name: 'Test Project',
    projectType: 'exterior',
    measurementSystem: 'imperial',
    walls: [],
    openings: [],
    settings: { ...DEFAULT_FRAMING_SETTINGS },
    materialPrices: getDefaultMaterialPrices(),
    customTakeoffLines: [],
    lineOverrides: {},
    notes: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  }
}

describe('Framing Calculator', () => {
  it('handles empty walls gracefully with zero totals', () => {
    const project = createMockProject({ walls: [] })
    const estimate = calculateFramingEstimate(project)

    expect(estimate.geometry.totalWallLength).toBe(0)
    expect(estimate.geometry.totalWallArea).toBe(0)
    expect(estimate.studBreakdown.totalRequired).toBe(0)
    expect(estimate.plateBreakdown.totalBoardsRequired).toBe(0)
    expect(estimate.sheathing?.sheetsRequired ?? 0).toBe(0)
    expect(estimate.estimatedTotal).toBe(project.materialPrices.miscHardware)
  })

  it('calculates studs and plates accurately for a 2-wall corner configuration', () => {
    // Two 12ft walls = 24ft total wall length, 8ft height, 16" O.C., double top plate, 10% waste
    const w1: Wall = { id: 'w1', name: 'Wall 1', length: 12, height: 8 }
    const w2: Wall = { id: 'w2', name: 'Wall 2', length: 12, height: 8 }
    const project = createMockProject({
      walls: [w1, w2],
      settings: {
        ...DEFAULT_FRAMING_SETTINGS,
        studSpacing: '16',
        topPlate: 'double',
        cornerType: '3-stud',
        blockingType: 'mid-height',
        boardLength: 16,
        wastePercent: 10,
      },
    })

    const estimate = calculateFramingEstimate(project)

    // Two 12ft walls (144 inches each). Each wall: ceil(144/16) + 1 = 10 studs. 2 walls = 20 base studs
    expect(estimate.studBreakdown.baseStuds).toBe(20)
    // End studs: 2 per wall * 2 walls = 4
    expect(estimate.studBreakdown.endStuds).toBe(4)
    // Corner studs: 2 walls * 3 studs = 6 studs
    expect(estimate.studBreakdown.cornerStuds).toBe(6)
    // Base total studs = 20 + 4 + 6 = 30 studs required
    expect(estimate.studBreakdown.totalRequired).toBe(30)
    // With 10% waste: ceil(30 * 1.1) = 33 studs
    expect(estimate.studBreakdown.totalWithWaste).toBe(33)

    // Plates: bottom plate (24 LF) + double top plate (48 LF) = 72 LF total
    expect(estimate.plateBreakdown.totalLinearFeet).toBe(72)
    expect(estimate.plateBreakdown.bottomPlateLinearFeet).toBe(24)
    expect(estimate.plateBreakdown.topPlateLinearFeet).toBe(48)
    // Standard 16ft boards: bottom = ceil(24/16) = 2 boards, top = ceil(48/16) = 3 boards. Total = 5 boards
    expect(estimate.plateBreakdown.totalBoardsRequired).toBe(5)
  })

  it('calculates single vs double top plate differences', () => {
    const wall: Wall = { id: 'w1', name: 'Interior Wall', length: 16, height: 8 }
    const singlePlateProj = createMockProject({
      walls: [wall],
      settings: { ...DEFAULT_FRAMING_SETTINGS, topPlate: 'single' },
    })
    const doublePlateProj = createMockProject({
      walls: [wall],
      settings: { ...DEFAULT_FRAMING_SETTINGS, topPlate: 'double' },
    })

    const singleEst = calculateFramingEstimate(singlePlateProj)
    const doubleEst = calculateFramingEstimate(doublePlateProj)

    // Single: 1 bottom (16 LF) + 1 top (16 LF) = 32 LF
    expect(singleEst.plateBreakdown.totalLinearFeet).toBe(32)
    // Double: 1 bottom (16 LF) + 2 top (32 LF) = 48 LF
    expect(doubleEst.plateBreakdown.totalLinearFeet).toBe(48)
  })

  it('calculates opening framing including king, jack, cripples and headers', () => {
    const wall: Wall = { id: 'w1', name: 'Exterior Wall', length: 20, height: 8 }
    const door: Opening = {
      id: 'd1',
      name: 'Entry Door',
      type: 'door',
      wallId: 'w1',
      width: 36, // 36"
      height: 80, // 80"
      quantity: 1,
      headerSize: '2x8',
    }

    const project = createMockProject({
      walls: [wall],
      openings: [door],
      settings: { ...DEFAULT_FRAMING_SETTINGS, wastePercent: 0 },
    })

    const estimate = calculateFramingEstimate(project)

    // Opening framing: 2 king studs + 2 jack studs = 4 studs
    expect(estimate.studBreakdown.doorKingStuds).toBe(2)
    expect(estimate.studBreakdown.doorJackStuds).toBe(2)
    expect(estimate.openingDetails.length).toBe(1)
    expect(estimate.openingDetails[0].roughOpeningWidth).toBe(39) // 36" + 3" allowance
    expect(estimate.openingDetails[0].roughOpeningHeight).toBe(83) // 80" + 3" allowance

    // Header breakdown: 1 opening of 36" width + 3" allowance = 39" = 3.25 ft per piece. Double header = 6.5 LF
    expect(estimate.headerBreakdowns.length).toBe(1)
    expect(estimate.headerBreakdowns[0].linearFeet).toBeCloseTo(6.5, 1)

    // Sheathing area: gross = 20 * 8 = 160 sq ft. Door opening = (36*80)/144 = 20 sq ft. Net = 140 sq ft.
    expect(estimate.geometry.totalWallArea).toBe(160)
    expect(estimate.sheathing?.totalWallArea).toBe(160)
    expect(estimate.sheathing?.openingArea).toBe(20)
    expect(estimate.sheathing?.netArea).toBe(140)
  })

  it('supports various corner framing configurations', () => {
    const walls: Wall[] = [
      { id: 'w1', name: 'W1', length: 20, height: 8 },
      { id: 'w2', name: 'W2', length: 20, height: 8 },
      { id: 'w3', name: 'W3', length: 20, height: 8 },
      { id: 'w4', name: 'W4', length: 20, height: 8 },
    ]

    const threeStud = calculateFramingEstimate(
      createMockProject({
        walls,
        settings: { ...DEFAULT_FRAMING_SETTINGS, cornerType: '3-stud' },
      }),
    )
    const calif = calculateFramingEstimate(
      createMockProject({
        walls,
        settings: { ...DEFAULT_FRAMING_SETTINGS, cornerType: 'california' },
      }),
    )
    const twoStud = calculateFramingEstimate(
      createMockProject({
        walls,
        settings: { ...DEFAULT_FRAMING_SETTINGS, cornerType: '2-stud' },
      }),
    )

    // 4 walls / corners: 3-stud = 12 studs, california = 8 studs, 2-stud = 4 studs
    expect(threeStud.studBreakdown.cornerStuds).toBe(12)
    expect(calif.studBreakdown.cornerStuds).toBe(8)
    expect(twoStud.studBreakdown.cornerStuds).toBe(4)
  })

  it('supports blocking types and additional backing studs', () => {
    const wall: Wall = { id: 'w1', name: 'Wall', length: 24, height: 8 }

    const withMidBlocking = calculateFramingEstimate(
      createMockProject({
        walls: [wall],
        settings: { ...DEFAULT_FRAMING_SETTINGS, blockingType: 'mid-height' },
      }),
    )
    const noBlocking = calculateFramingEstimate(
      createMockProject({
        walls: [wall],
        settings: { ...DEFAULT_FRAMING_SETTINGS, blockingType: 'none' },
      }),
    )

    expect(withMidBlocking.blocking.linearFeet).toBe(24)
    expect(noBlocking.blocking.linearFeet).toBe(0)

    const withExtraStuds = calculateFramingEstimate(
      createMockProject({
        walls: [wall],
        settings: { ...DEFAULT_FRAMING_SETTINGS, additionalStuds: 8 },
      }),
    )
    expect(withExtraStuds.studBreakdown.additionalStuds).toBe(8)
  })

  it('correctly sets sheathing material to OSB or Plywood', () => {
    const wall: Wall = { id: 'w1', name: 'Wall', length: 20, height: 8 }

    const osbProj = calculateFramingEstimate(
      createMockProject({
        walls: [wall],
        settings: { ...DEFAULT_FRAMING_SETTINGS, sheathingType: 'osb' },
      }),
    )
    const plyProj = calculateFramingEstimate(
      createMockProject({
        walls: [wall],
        settings: { ...DEFAULT_FRAMING_SETTINGS, sheathingType: 'plywood' },
      }),
    )

    const osbLine = osbProj.materialLines.find((l) => l.id === 'line-sheathing')
    const plyLine = plyProj.materialLines.find((l) => l.id === 'line-sheathing')

    expect(osbLine?.material).toContain('OSB')
    expect(plyLine?.material).toContain('Plywood')
  })

  it('allows line overrides for custom quantities and prices', () => {
    const wall: Wall = { id: 'w1', name: 'Wall', length: 20, height: 8 }
    const project = createMockProject({
      walls: [wall],
      lineOverrides: {
        'line-studs': {
          unitCost: 9.99,
          quantity: 50,
        },
      },
    })

    const estimate = calculateFramingEstimate(project)
    const studLine = estimate.materialLines.find((l) => l.id === 'line-studs')

    expect(studLine?.unitCost).toBe(9.99)
    expect(studLine?.quantity).toBe(50)
    expect(studLine?.totalCost).toBe(499.5)
  })

  it('provides category cost breakdown that matches total estimated cost', () => {
    const wall: Wall = { id: 'w1', name: 'Wall', length: 30, height: 9 }
    const door: Opening = {
      id: 'd1',
      name: 'Door',
      type: 'door',
      wallId: 'w1',
      width: 36,
      height: 84,
      quantity: 1,
      headerSize: '2x10',
    }

    const project = createMockProject({
      walls: [wall],
      openings: [door],
    })

    const estimate = calculateFramingEstimate(project)

    const categorySum = estimate.categoryCosts.reduce((sum, c) => sum + c.cost, 0)
    // categorySum + miscHardware = estimatedTotal
    expect(categorySum + estimate.miscHardware).toBeCloseTo(estimate.estimatedTotal, 2)
  })
})

describe('Framing Calculator — unit handling', () => {
  const FT_PER_M = 1 / 0.3048

  function imperialHouse(): Project {
    return createMockProject({
      walls: [
        { id: 'a', name: 'A', length: 40, height: 8 },
        { id: 'b', name: 'B', length: 30, height: 8 },
      ],
      openings: [
        { id: 'o1', type: 'door', name: 'Door', wallId: 'a', width: 36, height: 80, quantity: 1, headerSize: '2x8' },
        { id: 'o2', type: 'window', name: 'Window', wallId: 'b', width: 48, height: 48, quantity: 2, headerSize: '2x6' },
      ],
    })
  }

  /** The same building entered in metres and millimetres. */
  function metricHouse(): Project {
    const imp = imperialHouse()
    return {
      ...imp,
      measurementSystem: 'metric',
      walls: imp.walls.map((w) => ({ ...w, length: w.length / FT_PER_M, height: w.height / FT_PER_M })),
      openings: imp.openings.map((o) => ({ ...o, width: o.width * 25.4, height: o.height * 25.4 })),
    }
  }

  it('matches the demo house worked out by hand', () => {
    const project = createMockProject({
      walls: [
        { id: 'n', name: 'North', length: 40, height: 8 },
        { id: 's', name: 'South', length: 40, height: 8 },
        { id: 'e', name: 'East', length: 30, height: 8 },
        { id: 'w', name: 'West', length: 30, height: 8 },
      ],
      openings: [
        { id: '1', type: 'door', name: 'Front', wallId: 'n', width: 36, height: 80, quantity: 1, headerSize: '2x8' },
        { id: '2', type: 'door', name: 'Back', wallId: 's', width: 36, height: 80, quantity: 1, headerSize: '2x8' },
        { id: '3', type: 'window', name: 'Living', wallId: 'n', width: 48, height: 48, quantity: 1, headerSize: '2x6' },
        { id: '4', type: 'window', name: 'Bed', wallId: 'e', width: 36, height: 48, quantity: 1, headerSize: '2x6' },
      ],
    })
    const est = calculateFramingEstimate(project)
    // 110 layout + 8 end + 12 corner + 8 king + 8 jack = 146 full studs, plus 12 cripples:
    // two over each of the four headers and two under each of the two window sills.
    expect(est.studBreakdown.crippleStuds).toBe(12)
    expect(est.studBreakdown.totalRequired).toBe(158)
    // The four 29 in sill cripples fill one stud with three, so two studs cover all twelve.
    expect(est.studBreakdown.toBuy).toBe(148)
    expect(est.studBreakdown.totalWithWaste).toBe(163)
    expect(est.sills).toMatchObject({ pieces: 2, linearFeet: 7, boardsRequired: 1 })
    expect(est.plateBreakdown.totalLinearFeet).toBe(420)
    expect(est.plateBreakdown.totalWithWaste).toBe(47)
    expect(est.subtotal).toBe(172460)
    expect(est.estimatedTotal).toBe(175960)
  })

  it('gives a metric project the same quantities and cost as its imperial twin', () => {
    const imp = calculateFramingEstimate(imperialHouse())
    const met = calculateFramingEstimate(metricHouse())

    expect(met.studBreakdown).toEqual(imp.studBreakdown)
    expect(met.plateBreakdown.bottomBoardsRequired).toBe(imp.plateBreakdown.bottomBoardsRequired)
    expect(met.plateBreakdown.topBoardsRequired).toBe(imp.plateBreakdown.topBoardsRequired)
    expect(met.plateBreakdown.totalWithWaste).toBe(imp.plateBreakdown.totalWithWaste)
    expect(met.blocking.boardsRequired).toBe(imp.blocking.boardsRequired)
    expect(met.blocking.linearFeet).toBeCloseTo(imp.blocking.linearFeet, 1)
    expect(met.fasteners.estimatedPounds).toBeCloseTo(imp.fasteners.estimatedPounds, 1)
    expect(met.sheathing?.sheetsWithWaste).toBe(imp.sheathing?.sheetsWithWaste)
    expect(met.headerBreakdowns.map((h) => h.boardsWithWaste)).toEqual(
      imp.headerBreakdowns.map((h) => h.boardsWithWaste),
    )
    expect(met.estimatedTotal).toBeCloseTo(imp.estimatedTotal, 2)
  })

  it('divides feet by the board length for metric walls (regression: metres were divided by feet)', () => {
    // 30.48 m of wall is exactly 100 ft: 10 bottom-plate boards at 10 ft, not ceil(30.48 / 10) = 4.
    const project = createMockProject({
      measurementSystem: 'metric',
      walls: [{ id: 'm', name: 'Long wall', length: 30.48, height: 2.4384 }],
    })
    const est = calculateFramingEstimate(project)
    expect(est.plateBreakdown.bottomBoardsRequired).toBe(10)
    expect(est.plateBreakdown.topBoardsRequired).toBe(20)
    expect(est.blocking.boardsRequired).toBe(10)
    expect(est.blocking.linearFeet).toBeCloseTo(100, 2)
  })

  it('reports metric geometry in both the project unit and feet', () => {
    const project = createMockProject({
      measurementSystem: 'metric',
      walls: [{ id: 'm', name: 'Wall', length: 3.6, height: 2.4 }],
    })
    const { geometry, plateBreakdown, materialLines } = calculateFramingEstimate(project)
    expect(geometry.totalWallLength).toBe(3.6)
    expect(geometry.totalWallLengthFt).toBeCloseTo(11.81, 2)
    expect(geometry.totalWallAreaDisplay).toBeCloseTo(8.64, 2)
    expect(geometry.totalWallArea).toBeCloseTo(93, 0)
    // Plate lengths stay in the project unit (the cut list reconciles in metres).
    expect(plateBreakdown.totalLinearFeet).toBeCloseTo(10.8, 6)
    // Material lines always carry feet.
    expect(materialLines.find((l) => l.id === 'line-plate-bottom')?.linearFeet).toBeCloseTo(11.81, 2)
  })

  it('leaves imperial geometry fields equal to the entered values', () => {
    const { geometry } = calculateFramingEstimate(imperialHouse())
    expect(geometry.totalWallLength).toBe(70)
    expect(geometry.totalWallLengthFt).toBe(70)
    expect(geometry.totalWallAreaDisplay).toBe(geometry.totalWallArea)
  })

  it('ignores openings whose wall was removed, in studs, headers and sheathing alike', () => {
    const base = imperialHouse()
    const withOrphan: Project = {
      ...base,
      openings: [
        ...base.openings,
        { id: 'ghost', type: 'door', name: 'Ghost', wallId: 'deleted-wall', width: 72, height: 80, quantity: 3, headerSize: 'lvl' },
      ],
    }
    const a = calculateFramingEstimate(base)
    const b = calculateFramingEstimate(withOrphan)
    expect(b.estimatedTotal).toBe(a.estimatedTotal)
    expect(b.headerBreakdowns).toEqual(a.headerBreakdowns)
    expect(b.sheathing).toEqual(a.sheathing)
    expect(b.geometry.openingCount).toBe(a.geometry.openingCount)
  })

  it('falls back to 16 in spacing when a custom spacing is zero, negative or not a number', () => {
    const walls: Wall[] = [{ id: 'w', name: 'W', length: 16, height: 8 }]
    const at16 = calculateFramingEstimate(createMockProject({ walls })).studBreakdown.baseStuds
    for (const bad of [0, -4, Number.NaN]) {
      const est = calculateFramingEstimate(
        createMockProject({
          walls,
          settings: { ...DEFAULT_FRAMING_SETTINGS, studSpacing: 'custom', customStudSpacing: bad },
        }),
      )
      expect(est.studBreakdown.baseStuds).toBe(at16)
    }
  })

  it('makes every takeoff row multiply out: order quantity × unit cost = line total', () => {
    const est = calculateFramingEstimate(imperialHouse())
    for (const line of est.materialLines) {
      expect(line.totalCost).toBeCloseTo(line.quantityWithWaste * line.unitCost, 2)
    }
    const fasteners = est.materialLines.find((l) => l.id === 'line-fasteners')
    expect(fasteners?.unitCost).toBe(getDefaultMaterialPrices().fasteners)
    expect(fasteners?.quantityWithWaste).toBe(est.fasteners.estimatedPoundsWithWaste)
    const sum = est.materialLines.reduce((t, l) => t + l.totalCost, 0)
    expect(est.subtotal).toBeCloseTo(sum, 2)
    expect(est.estimatedTotal).toBeCloseTo(sum + est.miscHardware, 2)
  })

  it('describes assumptions in millimetres for metric projects', () => {
    const { assumptions } = calculateFramingEstimate(metricHouse())
    expect(assumptions.studSpacing).toContain('406 mm')
    expect(assumptions.standardBoardLength).toContain('3.05 m')
    expect(assumptions.roughOpeningAllowance).toContain('76 mm')
    const imperial = calculateFramingEstimate(imperialHouse()).assumptions
    expect(imperial.studSpacing).toBe('16" on center')
    expect(imperial.standardBoardLength).toBe('10 ft')
  })

  it('rounds a custom spacing typed in millimetres instead of printing the raw inch value', () => {
    const base = metricHouse()
    const project = {
      ...base,
      settings: { ...base.settings, studSpacing: 'custom' as const, customStudSpacing: 450 / 25.4 },
    }
    const { assumptions } = calculateFramingEstimate(project)
    expect(assumptions.studSpacing).toBe('450 mm (17.72") on center')
  })
})

describe('Framing Calculator: buying the right boards', () => {
  const wall = (id: string, length: number, height: number): Wall => ({ id, name: id, length, height })
  const opening = (over: Partial<Opening>): Opening =>
    ({ id: 'o', name: 'Opening', type: 'door', wallId: 'a', width: 36, height: 80, quantity: 1, headerSize: '2x10', ...over }) as Opening
  const estimate = (walls: Wall[], openings: Opening[] = [], wastePercent = 0) =>
    calculateFramingEstimate(
      createMockProject({ walls, openings, settings: { ...DEFAULT_FRAMING_SETTINGS, wastePercent } }),
    )

  it('never bills a header from boards too short to cut it', () => {
    // A 16 ft garage door needs two 16'-3" pieces: 8 ft boards cannot make either.
    const [header] = estimate([wall('a', 24, 8)], [opening({ width: 192, height: 84 })]).headerBreakdowns
    expect(header).toMatchObject({ stockLengthFt: 18, boardsRequired: 2 })
    const price8 = getDefaultMaterialPrices().header2x10
    expect(header.unitCost).toBe((price8 * 18) / 8)
    expect(header.totalCost).toBe(2 * header.unitCost)
  })

  it('picks the board length that wastes least', () => {
    // Two 5'-3" pieces: one 12 ft board instead of two 8 ft boards.
    const [header] = estimate([wall('a', 24, 8)], [opening({ width: 60 })]).headerBreakdowns
    expect(header).toMatchObject({ stockLengthFt: 12, boardsRequired: 1 })
  })

  it('buys longer studs only for the walls that need them', () => {
    const est = estimate([wall('a', 40, 8), wall('b', 20, 10)])
    expect(est.studBreakdown.stock.map((g) => g.stockLengthFt)).toEqual([8, 10])
    expect(est.studBreakdown.stock.reduce((n, g) => n + g.boardsRequired, 0)).toBe(est.studBreakdown.totalRequired)
    const lines = est.materialLines.filter((l) => l.id.startsWith('line-studs'))
    expect(lines.map((l) => [l.id, l.size])).toEqual([
      ['line-studs', '2x4 × 8 ft'],
      ['line-studs-10ft', '2x4 × 10 ft'],
    ])
    expect(lines[1].unitCost).toBe((lines[0].unitCost * 10) / 8)
  })

  it('counts cripples over a door header and none where the header meets the plates', () => {
    const over = estimate([wall('a', 24, 9)], [opening({ headerSize: '2x8' })])
    expect(over.studBreakdown.crippleStuds).toBe(2)
    const tight = estimate([wall('a', 24, 8)], [opening({ headerSize: '2x12' })])
    expect(tight.studBreakdown.crippleStuds).toBe(0)
  })
})

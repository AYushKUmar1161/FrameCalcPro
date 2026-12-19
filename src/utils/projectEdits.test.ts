import { describe, expect, it } from 'vitest'
import type { Project } from '../types/project'
import type { PropertyTypeId } from '../types/propertyType'
import { PROPERTY_TYPES_LIST } from '../data/propertyTypes'
import { calculateFramingEstimate } from '../services/framingCalculator'
import {
  addCustomLine,
  applyLineEdit,
  buildStarterLayout,
  createDraftProject,
  duplicateWall,
  removeCustomLine,
  removeWall,
  resetLineOverride,
  settingsForPropertyType,
} from './projectEdits'
import { checkOpeningFit } from './validation'

function project(): Project {
  const draft = createDraftProject('imperial')
  return {
    ...draft,
    name: 'Test',
    walls: [
      { id: 'w1', name: 'North wall', length: 20, height: 8 },
      { id: 'w2', name: 'South wall', length: 20, height: 8 },
    ],
    openings: [
      { id: 'o1', type: 'door', name: 'Front door', wallId: 'w1', width: 36, height: 80, quantity: 1, headerSize: '2x8' },
      { id: 'o2', type: 'window', name: 'Window', wallId: 'w1', width: 48, height: 48, quantity: 2, headerSize: '2x6' },
      { id: 'o3', type: 'window', name: 'Back window', wallId: 'w2', width: 36, height: 48, quantity: 1, headerSize: '2x6' },
    ],
    customTakeoffLines: [
      { id: 'c1', category: 'Hardware', material: 'Anchor bolts', size: 'Each', quantity: 10, linearFeet: 0, unitCost: 5 },
    ],
  }
}

describe('takeoff line edits', () => {
  it('stores an edit to a calculated line as an override and leaves the input untouched', () => {
    const before = project()
    const after = applyLineEdit(before, { id: 'line-fasteners' }, { quantity: 99 })
    expect(after.lineOverrides).toEqual({ 'line-fasteners': { quantity: 99 } })
    expect(before.lineOverrides).toEqual({})
  })

  it('merges a later edit into the same override', () => {
    let p = applyLineEdit(project(), { id: 'line-fasteners' }, { quantity: 99 })
    p = applyLineEdit(p, { id: 'line-fasteners' }, { unitCost: 12.5 })
    expect(p.lineOverrides?.['line-fasteners']).toEqual({ quantity: 99, unitCost: 12.5 })
  })

  it('changes a custom line directly, not through an override', () => {
    const p = applyLineEdit(project(), { id: 'c1', isCustom: true }, { unitCost: 7 })
    expect(p.customTakeoffLines[0]).toMatchObject({ quantity: 10, unitCost: 7 })
    expect(p.lineOverrides).toEqual({})
  })

  it('returns the same project for an empty edit', () => {
    const p = project()
    expect(applyLineEdit(p, { id: 'line-fasteners' }, {})).toBe(p)
  })

  it('an override changes the estimate and resetting restores it exactly', () => {
    const base = project()
    const baseTotal = calculateFramingEstimate(base).estimatedTotal
    const line = calculateFramingEstimate(base).materialLines[0]
    const edited = applyLineEdit(base, line, { unitCost: line.unitCost + 100 })
    const editedEstimate = calculateFramingEstimate(edited)
    expect(editedEstimate.estimatedTotal).toBeGreaterThan(baseTotal)
    expect(editedEstimate.materialLines.find((l) => l.id === line.id)?.isOverridden).toBe(true)

    const reset = resetLineOverride(edited, line.id)
    expect(reset.lineOverrides).toEqual({})
    expect(calculateFramingEstimate(reset).estimatedTotal).toBe(baseTotal)
    expect(resetLineOverride(reset, line.id)).toBe(reset)
  })

  it('adds and removes custom lines', () => {
    const added = addCustomLine(project(), {
      id: 'c2', category: 'Hardware', material: 'House wrap', size: 'Roll', quantity: 2, linearFeet: 0, unitCost: 40,
    })
    expect(added.customTakeoffLines.map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(removeCustomLine(added, 'c1').customTakeoffLines.map((c) => c.id)).toEqual(['c2'])
  })
})

describe('wall edits', () => {
  it('deleting a wall deletes its openings and nothing else', () => {
    const { project: after, removedOpenings } = removeWall(project(), 'w1')
    expect(after.walls.map((w) => w.id)).toEqual(['w2'])
    expect(after.openings.map((o) => o.id)).toEqual(['o3'])
    expect(removedOpenings.map((o) => o.name)).toEqual(['Front door', 'Window'])
    // No orphan is left for the calculator to trip over.
    expect(calculateFramingEstimate(after).geometry.openingCount).toBe(1)
  })

  it('deleting an unknown wall changes nothing', () => {
    const before = project()
    const { project: after, removedOpenings } = removeWall(before, 'nope')
    expect(after.walls).toHaveLength(2)
    expect(after.openings).toHaveLength(3)
    expect(removedOpenings).toEqual([])
  })

  it('names duplicates so they can be told apart, without copying openings', () => {
    const first = duplicateWall(project(), project().walls[0])
    expect(first.copy.name).toBe('North wall (copy)')
    expect(first.copy.id).not.toBe('w1')
    const second = duplicateWall(first.project, first.copy)
    expect(second.copy.name).toBe('North wall (copy 2)')
    expect(second.project.walls).toHaveLength(4)
    expect(second.project.openings).toHaveLength(3)
  })
})

describe('drafts and building-type defaults', () => {
  it('creates an empty, unsaved project with usable settings and prices', () => {
    const draft = createDraftProject('metric', 'commercial')
    expect(draft).toMatchObject({ name: '', measurementSystem: 'metric', projectType: 'commercial', walls: [], openings: [] })
    expect(draft.settings.wallThickness).toBe('2x6')
    expect(draft.materialPrices.stud2x4).toBeGreaterThan(0)
    expect(calculateFramingEstimate(draft).studBreakdown.totalRequired).toBe(0)
  })

  it('applies a type\'s framing defaults and keeps the other settings', () => {
    const base = { ...createDraftProject().settings, wastePercent: 17, includeSheathing: false }
    const next = settingsForPropertyType('garage-adu', base)
    expect(next.wastePercent).toBe(17)
    expect(next.includeSheathing).toBe(false)
    expect(['2x4', '2x6']).toContain(next.wallThickness)
  })

  const types = PROPERTY_TYPES_LIST.map((t) => t.id) as PropertyTypeId[]

  it.each(types.flatMap((t) => [[t, 'imperial'], [t, 'metric']] as const))(
    'starter layout for %s (%s) has four walls and only openings that fit',
    (type, system) => {
      const { walls, openings } = buildStarterLayout(type, system)
      expect(walls).toHaveLength(4)
      expect(new Set(walls.map((w) => w.id)).size).toBe(4)
      expect(openings.length).toBeGreaterThan(0)
      for (const opening of openings) {
        const wall = walls.find((w) => w.id === opening.wallId)
        expect(wall).toBeDefined()
        const others = openings.filter((o) => o.wallId === opening.wallId && o.id !== opening.id)
        expect(checkOpeningFit(opening, wall!, system, others)).toEqual({})
      }
    },
  )

  it('converts the starter layout to metres and millimetres', () => {
    const imperial = buildStarterLayout('residential', 'imperial')
    const metric = buildStarterLayout('residential', 'metric')
    expect(imperial.walls[0]).toMatchObject({ length: 40, height: 8 })
    expect(metric.walls[0]).toMatchObject({ length: 12.2, height: 2.4 })
    expect(imperial.openings[0]).toMatchObject({ width: 36, height: 80 })
    expect(metric.openings[0]).toMatchObject({ width: 910, height: 2030 })
    // Same building, so the estimates should be close.
    const estimate = (layout: typeof imperial, system: 'imperial' | 'metric') =>
      calculateFramingEstimate({ ...createDraftProject(system), ...layout }).studBreakdown.totalRequired
    const a = estimate(imperial, 'imperial')
    const b = estimate(metric, 'metric')
    expect(Math.abs(a - b) / a).toBeLessThan(0.05)
  })
})

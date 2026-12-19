import type {
  CustomTakeoffLine,
  FramingSettings,
  MeasurementSystem,
  Opening,
  Project,
  Wall,
} from '../types/project'
import type { PropertyTypeId } from '../types/propertyType'
import { DEFAULT_FRAMING_SETTINGS, FEET_PER_METER, MM_PER_INCH } from '../data/constants'
import { getDefaultMaterialPrices } from '../data/defaultPrices'
import { getPropertyTypeConfig } from '../data/propertyTypes'
import { generateId } from './id'
import { checkOpeningFit } from './validation'

/**
 * Pure edits to a project. Each returns a new project and never touches
 * storage, so pages and the quick calculator share one set of rules.
 */

export interface LineEdit {
  quantity?: number
  unitCost?: number
}

/** Edits a takeoff line: a custom line is changed itself, a calculated one gets an override. */
export function applyLineEdit(
  project: Project,
  line: { id: string; isCustom?: boolean },
  edit: LineEdit,
): Project {
  if (edit.quantity === undefined && edit.unitCost === undefined) return project
  if (line.isCustom) {
    return {
      ...project,
      customTakeoffLines: project.customTakeoffLines.map((c) =>
        c.id === line.id
          ? { ...c, quantity: edit.quantity ?? c.quantity, unitCost: edit.unitCost ?? c.unitCost }
          : c,
      ),
    }
  }
  const overrides = project.lineOverrides ?? {}
  return {
    ...project,
    lineOverrides: {
      ...overrides,
      [line.id]: {
        ...overrides[line.id],
        ...(edit.quantity !== undefined ? { quantity: edit.quantity } : {}),
        ...(edit.unitCost !== undefined ? { unitCost: edit.unitCost } : {}),
      },
    },
  }
}

/** Removes a hand edit so the line follows the calculation again. */
export function resetLineOverride(project: Project, lineId: string): Project {
  if (!project.lineOverrides?.[lineId]) return project
  const next = { ...project.lineOverrides }
  delete next[lineId]
  return { ...project, lineOverrides: next }
}

export function addCustomLine(project: Project, line: CustomTakeoffLine): Project {
  return { ...project, customTakeoffLines: [...project.customTakeoffLines, line] }
}

export function removeCustomLine(project: Project, lineId: string): Project {
  return {
    ...project,
    customTakeoffLines: project.customTakeoffLines.filter((c) => c.id !== lineId),
  }
}

/** Deletes a wall together with the openings in it, which cannot exist without it. */
export function removeWall(
  project: Project,
  wallId: string,
): { project: Project; removedOpenings: Opening[] } {
  const removedOpenings = project.openings.filter((o) => o.wallId === wallId)
  return {
    removedOpenings,
    project: {
      ...project,
      walls: project.walls.filter((w) => w.id !== wallId),
      openings: project.openings.filter((o) => o.wallId !== wallId),
    },
  }
}

/** "North wall (copy)", then "(copy 2)", … */
export function duplicateWall(project: Project, wall: Wall): { project: Project; copy: Wall } {
  const names = new Set(project.walls.map((w) => w.name))
  const base = wall.name.replace(/ \(copy( \d+)?\)$/i, '')
  let name = `${base} (copy)`
  for (let n = 2; names.has(name); n++) name = `${base} (copy ${n})`
  const copy: Wall = { ...wall, id: generateId(), name }
  return { copy, project: { ...project, walls: [...project.walls, copy] } }
}

/** Framing defaults that go with a building type. Other settings are kept. */
export function settingsForPropertyType(
  type: PropertyTypeId,
  previous: FramingSettings,
): FramingSettings {
  const config = getPropertyTypeConfig(type)
  return {
    ...previous,
    wallThickness: config.defaultWallThickness,
    studSpacing: config.defaultStudSpacing,
    topPlate: config.defaultTopPlate,
  }
}

/** An unsaved, empty project for the quick calculator. */
export function createDraftProject(
  measurementSystem: MeasurementSystem = 'imperial',
  type: PropertyTypeId = 'residential',
): Project {
  const now = new Date().toISOString()
  return {
    id: generateId(),
    name: '',
    projectType: type,
    measurementSystem,
    walls: [],
    openings: [],
    settings: settingsForPropertyType(type, { ...DEFAULT_FRAMING_SETTINGS }),
    materialPrices: getDefaultMaterialPrices(),
    customTakeoffLines: [],
    lineOverrides: {},
    notes: '',
    createdAt: now,
    updatedAt: now,
  }
}

function feetToProjectLength(feet: number, system: MeasurementSystem): number {
  // Metric layouts are rounded to 0.1 m so the numbers look like ones a person would type.
  return system === 'imperial' ? feet : Math.round((feet / FEET_PER_METER) * 10) / 10
}

function inchesToProjectSmall(inches: number, system: MeasurementSystem): number {
  // Metric openings are rounded to 10 mm.
  return system === 'imperial' ? inches : Math.round((inches * MM_PER_INCH) / 10) * 10
}

/**
 * A typical four-wall layout with example openings for a building type, in
 * the project's units. Each opening goes on the first wall it still fits;
 * one that fits nowhere is left out.
 */
export function buildStarterLayout(
  type: PropertyTypeId,
  system: MeasurementSystem,
): { walls: Wall[]; openings: Opening[] } {
  const config = getPropertyTypeConfig(type)
  const height = feetToProjectLength(config.defaultWallHeight, system)
  const length = feetToProjectLength(config.defaultDimensions.length, system)
  const width = feetToProjectLength(config.defaultDimensions.width, system)
  const walls: Wall[] = [
    { id: generateId(), name: 'Front wall', length, height },
    { id: generateId(), name: 'Back wall', length, height },
    { id: generateId(), name: 'Left wall', length: width, height },
    { id: generateId(), name: 'Right wall', length: width, height },
  ]

  const openings: Opening[] = []
  for (const template of config.defaultOpenings) {
    const size = {
      width: inchesToProjectSmall(template.width, system),
      height: inchesToProjectSmall(template.height, system),
      quantity: template.quantity,
    }
    const wall = walls.find((candidate) => {
      const others = openings.filter((o) => o.wallId === candidate.id)
      return Object.keys(checkOpeningFit(size, candidate, system, others)).length === 0
    })
    if (!wall) continue
    openings.push({
      id: generateId(),
      type: template.type,
      name: template.name,
      wallId: wall.id,
      headerSize: template.headerSize,
      ...size,
    })
  }
  return { walls, openings }
}

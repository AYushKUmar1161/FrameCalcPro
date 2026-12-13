import type { Project } from '../../../types/project'
import { DEFAULT_FRAMING_SETTINGS, DEFAULT_MATERIAL_PRICES } from '../../../data/constants'
import { addSegment, createEmptyDoc } from './doc'
import type { NodeRef, PlanScale, Point, TakeoffDoc } from './types'

/** Deterministic id generator for tests. */
export function sequentialIds(prefix = 'id'): () => string {
  let n = 0
  return () => `${prefix}-${++n}`
}

/** Traces a closed polygon the way the wall tool does, click by click. */
export function traceLoop(
  points: readonly Point[],
  scale: PlanScale | null,
  defaultWallHeightIn = 96,
  ids: () => string = sequentialIds('t'),
): TakeoffDoc {
  let doc: TakeoffDoc = { ...createEmptyDoc(defaultWallHeightIn), scale }
  let startNodeId: string | null = null
  let last: NodeRef = { point: points[0] }
  for (let i = 1; i <= points.length; i++) {
    const closing = i === points.length
    const to: NodeRef =
      closing && startNodeId ? { nodeId: startNodeId } : { point: points[i % points.length] }
    const added = addSegment(doc, last, to, ids)
    if (!added) throw new Error(`segment ${i} was rejected`)
    doc = added.doc
    startNodeId ??= added.fromNodeId
    last = { nodeId: added.toNodeId }
  }
  return doc
}

export function createTestProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'project-1',
    name: 'Test Project',
    projectType: 'exterior',
    measurementSystem: 'imperial',
    walls: [],
    openings: [],
    settings: { ...DEFAULT_FRAMING_SETTINGS },
    materialPrices: { ...DEFAULT_MATERIAL_PRICES },
    customTakeoffLines: [],
    lineOverrides: {},
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

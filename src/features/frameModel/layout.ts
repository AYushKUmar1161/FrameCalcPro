import type { Project } from '../../types/project'
import { lengthToInches } from '../../utils/units'
import type { StoredSession } from '../planTakeoff/lib/types'

/** Where a wall stands. Everything is in inches; y is up and the plan is the x/z plane. */
export interface WallPlacement {
  wallId: string
  x: number
  z: number
  /** Direction the wall runs in on the plan, in radians from +x towards +z. */
  angle: number
}

/**
 * - traced: positions come from the floor plan the user traced
 * - rectangle: four walls in two equal pairs, assumed to enclose a rectangle
 * - lineup: the project does not say where walls meet, so they stand side by side
 */
export type LayoutKind = 'traced' | 'rectangle' | 'lineup'

export interface WallLayout {
  kind: LayoutKind
  walls: WallPlacement[]
  /** Traced opening centres, as a fraction along the wall, by project opening id. */
  openingAt: Map<string, number>
}

/** Gap between walls standing side by side. */
const LINEUP_GAP_IN = 72

function tracedLayout(project: Project, session: StoredSession | null): WallLayout | null {
  const scale = session?.doc.scale
  if (!session || !scale) return null
  const nodes = new Map(session.doc.nodes.map((n) => [n.id, n]))
  const byProjectWall = new Map<string, WallPlacement>()
  for (const wall of session.doc.walls) {
    const projectId = session.links.walls[wall.id]
    const a = nodes.get(wall.a)
    const b = nodes.get(wall.b)
    if (!projectId || !a || !b) continue
    byProjectWall.set(projectId, {
      wallId: projectId,
      x: a.x / scale.pixelsPerInch,
      z: a.y / scale.pixelsPerInch,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    })
  }
  const walls = project.walls.map((w) => byProjectWall.get(w.id))
  // A wall typed in by hand has no place on the plan, so a partial tracing is no layout.
  if (!walls.every((w): w is WallPlacement => w !== undefined)) return null

  const openingAt = new Map<string, number>()
  for (const opening of session.doc.openings) {
    const projectId = session.links.openings[opening.id]
    if (projectId) openingAt.set(projectId, opening.t)
  }
  return { kind: 'traced', walls, openingAt }
}

function rectangleLayout(project: Project): WallLayout | null {
  if (project.walls.length !== 4) return null
  const sorted = project.walls
    .map((w) => ({ id: w.id, length: lengthToInches(w.length, project.measurementSystem) }))
    .sort((a, b) => b.length - a.length)
  const [long1, long2, short1, short2] = sorted
  if (Math.abs(long1.length - long2.length) > 1 || Math.abs(short1.length - short2.length) > 1) return null
  const w = long1.length
  const d = short1.length
  return {
    kind: 'rectangle',
    openingAt: new Map(),
    walls: [
      { wallId: long1.id, x: 0, z: d, angle: 0 },
      { wallId: long2.id, x: w, z: 0, angle: Math.PI },
      { wallId: short1.id, x: w, z: d, angle: -Math.PI / 2 },
      { wallId: short2.id, x: 0, z: 0, angle: Math.PI / 2 },
    ],
  }
}

export function layoutWalls(project: Project, session: StoredSession | null): WallLayout {
  return (
    tracedLayout(project, session) ??
    rectangleLayout(project) ?? {
      kind: 'lineup',
      openingAt: new Map(),
      walls: project.walls.map((w, i) => ({ wallId: w.id, x: 0, z: i * LINEUP_GAP_IN, angle: 0 })),
    }
  )
}

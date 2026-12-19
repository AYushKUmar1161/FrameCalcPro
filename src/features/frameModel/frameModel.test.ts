import { describe, expect, it } from 'vitest'
import { demoProject } from '../../data/demoProject'
import type { Opening, Project } from '../../types/project'
import { calculateFramingEstimate } from '../../services/framingCalculator'
import { derivePieces, type PieceRole } from '../cutlist/lib/pieces'
import type { StoredSession } from '../planTakeoff/lib/types'
import { layoutWalls } from './layout'
import { frameWall, type Member } from './members'

const frame = (project: Project) => project.walls.map((w) => frameWall(w, project, new Map()))
const all = (project: Project): Member[] => frame(project).flatMap((f) => f.members)

describe('frameWall', () => {
  it('draws the same opening framing, at the same lengths, as the cut list', () => {
    const members = all(demoProject)
    const { pieces } = derivePieces(demoProject)
    const roles: PieceRole[] = ['king-stud', 'jack-stud', 'cripple-above', 'cripple-below', 'header', 'sill']
    for (const role of roles) {
      const drawn = members.filter((m) => m.role === role).map((m) => Math.max(m.sizeAlong, m.sizeUp))
      const cut = pieces.filter((p) => p.role === role).map((p) => p.lengthIn)
      const sort = (list: number[]) => list.map((n) => Number(n.toFixed(3))).sort((a, b) => a - b)
      expect(sort(drawn), role).toEqual(sort(cut))
    }
  })

  it('never draws more studs than the estimate counts', () => {
    const studs = all(demoProject).filter((m) => m.role.endsWith('-stud') || m.role.startsWith('cripple'))
    expect(studs.length).toBeLessThanOrEqual(calculateFramingEstimate(demoProject).studBreakdown.totalRequired)
  })

  it('keeps lumber inside the wall and never through another piece', () => {
    for (const { members } of frame(demoProject)) {
      const wall = demoProject.walls.find((w) => w.id === members[0].wallId)!
      const lumber = members.filter((m) => m.role !== 'sheathing')
      for (const m of lumber) {
        expect(m.along - m.sizeAlong / 2).toBeGreaterThanOrEqual(-1e-6)
        expect(m.along + m.sizeAlong / 2).toBeLessThanOrEqual(wall.length * 12 + 1e-6)
        expect(m.up + m.sizeUp / 2).toBeLessThanOrEqual(wall.height * 12 + 1e-6)
      }
      const overlap = (a: Member, b: Member) =>
        (a.sizeAlong + b.sizeAlong) / 2 - Math.abs(a.along - b.along) > 1e-3 &&
        (a.sizeUp + b.sizeUp) / 2 - Math.abs(a.up - b.up) > 1e-3 &&
        (a.sizeAcross + b.sizeAcross) / 2 - Math.abs(a.across - b.across) > 1e-3
      lumber.forEach((a, i) =>
        lumber.slice(i + 1).forEach((b) => {
          expect(overlap(a, b), `${a.role} at ${a.along} and ${b.role} at ${b.along}`).toBe(false)
        }),
      )
    }
  })

  it('reports openings that do not fit instead of drawing them', () => {
    const wall = { id: 'w', name: 'W', length: 6, height: 8 }
    const opening: Opening = { id: 'o', type: 'door', name: 'Wide door', wallId: 'w', width: 96, height: 80, quantity: 1, headerSize: '2x8' }
    const framed = frameWall(wall, { ...demoProject, walls: [wall], openings: [opening] }, new Map())
    expect(framed.unplaced).toEqual(['Wide door'])
    expect(framed.members.some((m) => m.openingName)).toBe(false)
  })
})

describe('layoutWalls', () => {
  it('closes four paired walls into a rectangle', () => {
    const { kind, walls } = layoutWalls(demoProject, null)
    expect(kind).toBe('rectangle')
    const lengths = new Map(demoProject.walls.map((w) => [w.id, w.length * 12]))
    const corners = walls.flatMap((w) => {
      const l = lengths.get(w.wallId)!
      return [[w.x, w.z], [w.x + Math.cos(w.angle) * l, w.z + Math.sin(w.angle) * l]]
    })
    // every corner is shared by exactly two wall ends
    const counts = new Map<string, number>()
    for (const [x, z] of corners) {
      const key = `${Math.round(x)},${Math.round(z)}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    expect([...counts.values()]).toEqual([2, 2, 2, 2])
  })

  it('uses traced positions when every wall was traced, and only then', () => {
    const [a, b] = demoProject.walls
    const project = { ...demoProject, walls: [a, b] }
    const session = {
      doc: {
        scale: { pixelsPerInch: 2, source: 'preset', label: '' },
        nodes: [{ id: 'n1', x: 100, y: 0 }, { id: 'n2', x: 1060, y: 0 }, { id: 'n3', x: 1060, y: 960 }],
        walls: [{ id: 't1', a: 'n1', b: 'n2' }, { id: 't2', a: 'n2', b: 'n3' }],
        openings: [{ id: 'to', t: 0.25 }],
      },
      links: { walls: { t1: a.id, t2: b.id }, openings: { to: 'po' } },
    } as unknown as StoredSession
    const layout = layoutWalls(project, session)
    expect(layout.kind).toBe('traced')
    expect(layout.walls[0]).toMatchObject({ x: 50, z: 0, angle: 0 })
    expect(layout.walls[1].angle).toBeCloseTo(Math.PI / 2)
    expect(layout.openingAt.get('po')).toBe(0.25)
    expect(layoutWalls({ ...project, walls: demoProject.walls.slice(0, 3) }, session).kind).toBe('lineup')
  })
})

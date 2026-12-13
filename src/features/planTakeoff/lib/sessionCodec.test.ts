import { describe, expect, it } from 'vitest'
import { addOpening } from './doc'
import { parseSession, serializeSession } from './sessionCodec'
import { traceLoop } from './testUtils'
import type { StoredSession } from './types'

function sampleSession(): StoredSession {
  const doc = traceLoop(
    [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 200 },
      { x: 0, y: 200 },
    ],
    { pixelsPerInch: 1.5, source: 'preset', label: '1/4" = 1\'-0"' },
  )
  return {
    version: 1,
    doc: addOpening(doc, {
      id: 'o1',
      kind: 'window',
      name: 'Window 1',
      wallId: doc.walls[0].id,
      t: 0.5,
      widthIn: 36,
      heightIn: 48,
      headerSize: '2x6',
    }),
    plan: {
      kind: 'pdf',
      fileName: 'plan.pdf',
      width: 1800,
      height: 1200,
      pageNumber: 2,
      pageCount: 5,
      pixelsPerPaperInch: 150,
    },
    links: { walls: { a: 'b' }, openings: {} },
    angleSnap: false,
    planOpacity: 0.6,
  }
}

describe('session codec', () => {
  it('round-trips a session', () => {
    const session = sampleSession()
    expect(parseSession(serializeSession(session))).toEqual(session)
  })

  it('rejects garbage', () => {
    expect(parseSession(null)).toBeNull()
    expect(parseSession('')).toBeNull()
    expect(parseSession('not json')).toBeNull()
    expect(parseSession('[]')).toBeNull()
    expect(parseSession('{"version":2}')).toBeNull()
    expect(parseSession('{"version":1,"doc":{}}')).toBeNull()
  })

  it('drops malformed walls, openings and numbers instead of failing', () => {
    const raw = JSON.parse(serializeSession(sampleSession())) as {
      doc: { walls: unknown[]; openings: unknown[]; nodes: unknown[]; scale: unknown }
      plan: unknown
      planOpacity: unknown
    }
    const wallCount = raw.doc.walls.length
    raw.doc.walls.push({ id: 'ghost', name: 'Ghost', a: 'missing', b: 'also-missing', heightIn: 96 })
    raw.doc.walls.push({ id: 'bad', name: 'Bad', a: 1, b: 2, heightIn: 'tall' })
    raw.doc.openings.push({
      id: 'o2',
      kind: 'door',
      name: 'Door',
      wallId: 'ghost',
      t: 0.5,
      widthIn: 36,
      heightIn: 80,
      headerSize: '2x8',
    })
    raw.doc.openings.push({
      id: 'o3',
      kind: 'hatch',
      name: 'Hatch',
      wallId: 'x',
      t: 0.5,
      widthIn: 36,
      heightIn: 80,
      headerSize: '2x8',
    })
    raw.doc.nodes.push({ id: 'nan', x: null, y: 4 })
    raw.doc.scale = { pixelsPerInch: -1 }
    raw.plan = { kind: 'video' }
    raw.planOpacity = 7
    const parsed = parseSession(JSON.stringify(raw))
    expect(parsed).not.toBeNull()
    expect(parsed?.doc.walls).toHaveLength(wallCount)
    expect(parsed?.doc.openings).toHaveLength(1)
    expect(parsed?.doc.nodes).toHaveLength(4)
    expect(parsed?.doc.scale).toBeNull()
    expect(parsed?.plan).toBeNull()
    expect(parsed?.planOpacity).toBe(1)
  })
})

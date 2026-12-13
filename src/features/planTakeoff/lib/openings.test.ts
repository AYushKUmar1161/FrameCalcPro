import { describe, expect, it } from 'vitest'
import { findOpeningIssues, resolveOpeningCenter } from './openings'

describe('resolveOpeningCenter', () => {
  const wall = { wallLengthIn: 144, widthIn: 36, others: [] }

  it('keeps a position that already fits', () => {
    expect(resolveOpeningCenter({ ...wall, desiredCenterIn: 72 })).toBe(72)
  })

  it('never extends past the wall ends', () => {
    expect(resolveOpeningCenter({ ...wall, desiredCenterIn: 2 })).toBe(18)
    expect(resolveOpeningCenter({ ...wall, desiredCenterIn: -50 })).toBe(18)
    expect(resolveOpeningCenter({ ...wall, desiredCenterIn: 143 })).toBe(126)
    expect(resolveOpeningCenter({ ...wall, desiredCenterIn: 900 })).toBe(126)
  })

  it('keeps the requested clearance from the wall ends', () => {
    expect(resolveOpeningCenter({ ...wall, desiredCenterIn: 0, clearanceIn: 3 })).toBe(21)
    expect(resolveOpeningCenter({ ...wall, desiredCenterIn: 144, clearanceIn: 3 })).toBe(123)
  })

  it('returns null when the opening cannot fit the wall', () => {
    expect(resolveOpeningCenter({ ...wall, wallLengthIn: 30, desiredCenterIn: 15 })).toBeNull()
    expect(
      resolveOpeningCenter({ ...wall, wallLengthIn: 40, desiredCenterIn: 20, clearanceIn: 3 }),
    ).toBeNull()
    expect(resolveOpeningCenter({ ...wall, widthIn: 0, desiredCenterIn: 20 })).toBeNull()
  })

  it('allows an opening exactly as long as the free space', () => {
    expect(resolveOpeningCenter({ ...wall, wallLengthIn: 36, desiredCenterIn: 5 })).toBe(18)
  })

  it('slides out of another opening to the nearest free side', () => {
    const others = [{ centerIn: 72, widthIn: 36 }]
    expect(resolveOpeningCenter({ ...wall, others, desiredCenterIn: 70 })).toBe(36)
    expect(resolveOpeningCenter({ ...wall, others, desiredCenterIn: 75 })).toBe(108)
  })

  it('does not overlap after resolving', () => {
    const others = [{ centerIn: 40, widthIn: 30 }, { centerIn: 110, widthIn: 30 }]
    for (let desired = 0; desired <= 144; desired += 1) {
      const center = resolveOpeningCenter({
        wallLengthIn: 144,
        widthIn: 24,
        others,
        desiredCenterIn: desired,
        clearanceIn: 3,
      })
      expect(center).not.toBeNull()
      if (center === null) continue
      expect(center - 12).toBeGreaterThanOrEqual(3 - 1e-6)
      expect(center + 12).toBeLessThanOrEqual(141 + 1e-6)
      for (const other of others) {
        const gap = Math.abs(center - other.centerIn) - (24 + other.widthIn) / 2
        expect(gap).toBeGreaterThanOrEqual(3 - 1e-6)
      }
    }
  })

  it('returns null when other openings leave no room', () => {
    const others = [{ centerIn: 36, widthIn: 60 }, { centerIn: 108, widthIn: 60 }]
    expect(resolveOpeningCenter({ ...wall, others, desiredCenterIn: 72 })).toBeNull()
  })

  it('skips a gap that is too narrow and uses the next free space', () => {
    const others = [{ centerIn: 20, widthIn: 30 }, { centerIn: 60, widthIn: 30 }]
    // The 10" gap between the two existing openings cannot take 36".
    expect(resolveOpeningCenter({ ...wall, others, desiredCenterIn: 40 })).toBe(93)
  })
})

describe('findOpeningIssues', () => {
  const walls = [{ id: 'w', lengthIn: 144, heightIn: 96 }]
  const base = { wallId: 'w', widthIn: 36, heightIn: 80 }

  it('accepts openings that fit', () => {
    const issues = findOpeningIssues(walls, [
      { id: 'a', ...base, t: 0.25 },
      { id: 'b', ...base, t: 0.75 },
    ])
    expect(issues.size).toBe(0)
  })

  it('flags an opening that runs past the wall end', () => {
    const issues = findOpeningIssues(walls, [{ id: 'a', ...base, t: 0.95 }])
    expect(issues.get('a')).toBe('past-wall-end')
  })

  it('flags overlapping openings', () => {
    const issues = findOpeningIssues(walls, [
      { id: 'a', ...base, t: 0.4 },
      { id: 'b', ...base, t: 0.5 },
    ])
    expect(issues.get('a')).toBe('overlaps-opening')
    expect(issues.get('b')).toBe('overlaps-opening')
  })

  it('does not flag openings that only touch', () => {
    const issues = findOpeningIssues(walls, [
      { id: 'a', ...base, t: 36 / 144 },
      { id: 'b', ...base, t: 72 / 144 },
    ])
    expect(issues.size).toBe(0)
  })

  it('flags openings wider or taller than the wall, or orphaned', () => {
    const issues = findOpeningIssues(walls, [
      { id: 'wide', wallId: 'w', widthIn: 144, heightIn: 80, t: 0.5 },
      { id: 'tall', wallId: 'w', widthIn: 36, heightIn: 96, t: 0.2 },
      { id: 'lost', wallId: 'gone', widthIn: 36, heightIn: 80, t: 0.5 },
    ])
    expect(issues.get('wide')).toBe('wider-than-wall')
    expect(issues.get('tall')).toBe('taller-than-wall')
    expect(issues.get('lost')).toBe('missing-wall')
  })
})

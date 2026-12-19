import { describe, expect, it } from 'vitest'
import { countLabel, formatDate, formatSizeLabel } from './projectDisplay'

describe('project display helpers', () => {
  it('writes lumber sizes with a multiplication sign', () => {
    expect(formatSizeLabel('2x6')).toBe('2×6')
    expect(formatSizeLabel('2X8 × 8 ft')).toBe('2×8 × 8 ft')
    expect(formatSizeLabel('4x8')).toBe('4×8')
  })

  it('leaves sizes without a dimension pair alone', () => {
    expect(formatSizeLabel('LVL')).toBe('LVL')
    expect(formatSizeLabel('Each')).toBe('Each')
    expect(formatSizeLabel('per lb')).toBe('per lb')
    expect(formatSizeLabel('Box of 6')).toBe('Box of 6')
  })

  it('pluralises counts', () => {
    expect(countLabel(1, 'wall')).toBe('1 wall')
    expect(countLabel(0, 'wall')).toBe('0 walls')
    expect(countLabel(2, 'opening')).toBe('2 openings')
  })

  it('formats dates unambiguously and survives bad input', () => {
    expect(formatDate('2026-03-05T10:00:00.000Z')).toMatch(/^\d{1,2} Mar 2026$/)
    expect(formatDate('nonsense')).toBe('Unknown date')
  })
})

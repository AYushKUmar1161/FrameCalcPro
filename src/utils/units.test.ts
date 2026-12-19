import { describe, expect, it } from 'vitest'
import {
  feetToDisplayLength,
  formatBoardLength,
  formatLinear,
  formatSmallLength,
  formatStudSpacing,
  getDimensionDefaults,
  getLinearUnitLabel,
  lengthToFeet,
} from './units'

describe('unit helpers', () => {
  it('converts wall-scale lengths to feet and back', () => {
    expect(lengthToFeet(10, 'imperial')).toBe(10)
    expect(lengthToFeet(3.048, 'metric')).toBeCloseTo(10, 6)
    expect(feetToDisplayLength(10, 'imperial')).toBe(10)
    expect(feetToDisplayLength(10, 'metric')).toBeCloseTo(3.048, 6)
  })

  it('formats running lengths in the project unit', () => {
    expect(formatLinear(35.4, 'imperial')).toBe('35.4 LF')
    expect(formatLinear(35.433, 'metric')).toBe('10.8 m')
    expect(formatLinear(1234.5, 'imperial')).toBe('1,234.5 LF')
    expect(formatLinear(Number.NaN, 'metric')).toBe('0.0 m')
    expect(getLinearUnitLabel('imperial')).toBe('LF')
    expect(getLinearUnitLabel('metric')).toBe('m')
  })

  it('formats small lengths, spacing and board lengths', () => {
    expect(formatSmallLength(36, 'imperial')).toBe('36"')
    expect(formatSmallLength(39.5, 'imperial')).toBe('39.5"')
    expect(formatSmallLength(36, 'metric')).toBe('914 mm')
    expect(formatStudSpacing(16, 'imperial')).toBe('16" O.C.')
    expect(formatStudSpacing(16, 'metric')).toBe('406 mm O.C.')
    expect(formatBoardLength(10, 'imperial')).toBe('10 ft')
    expect(formatBoardLength(10, 'metric')).toBe('3.05 m')
  })

  it('gives unit-appropriate starting dimensions', () => {
    expect(getDimensionDefaults('imperial')).toMatchObject({ wallHeight: 8, doorWidth: 36, doorHeight: 80 })
    expect(getDimensionDefaults('metric')).toMatchObject({ wallHeight: 2.4, doorWidth: 900, doorHeight: 2030 })
  })
})

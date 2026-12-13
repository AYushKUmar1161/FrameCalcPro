import { describe, expect, it } from 'vitest'
import {
  formatFeetInches,
  formatMeters,
  formatRealArea,
  formatRealLength,
  formatSmallLength,
  parseFeetInches,
  parseLength,
  parseMetricLength,
} from './lengths'

describe('parseFeetInches', () => {
  it.each([
    [`24'6"`, 294],
    [`24' 6"`, 294],
    [`24' 6 1/2"`, 294.5],
    [`24'-6"`, 294],
    [`24' - 6 1/2"`, 294.5],
    [`24'6`, 294],
    [`24'`, 288],
    ['24.5', 294],
    ['24', 288],
    ['.5', 6],
    ['24-6', 294],
    ['24-6 1/2', 294.5],
    [`6"`, 6],
    [`6 1/2"`, 6.5],
    [`6-1/2"`, 6.5],
    [`3/4"`, 0.75],
    [`0' 3/4"`, 0.75],
    ['24 ft 6 in', 294],
    ['24ft 6in', 294],
    ['24 feet 6 inches', 294],
    ['10 in', 10],
    ['  24′ 6″  ', 294],
    [`24' 6''`, 294],
    [`24.5'`, 294],
    [`24' 6.25"`, 294.25],
  ])('parses %s as %d inches', (input, inches) => {
    expect(parseFeetInches(input)).toBeCloseTo(inches, 9)
  })

  it.each([
    '',
    '   ',
    'abc',
    'twenty four feet',
    `24'6"x`,
    `24' 13"`,
    `24' 12"`,
    '24-12',
    `1/0"`,
    `24' 1/0"`,
    '-5',
    `-5'`,
    '24--6',
    `24' 6" 3"`,
    '24 6',
    '24 1/2',
    `'6"`,
    '1e3',
    'NaN',
    'Infinity',
    `24"6'`,
    '24,5',
  ])('rejects %j', (input) => {
    expect(parseFeetInches(input)).toBeNull()
  })

  it('treats a bare number as inches when asked', () => {
    expect(parseFeetInches('36', 'in')).toBe(36)
    expect(parseFeetInches(`3'`, 'in')).toBe(36)
    expect(parseFeetInches(`36"`, 'ft')).toBe(36)
  })
})

describe('parseMetricLength', () => {
  it.each([
    ['7.5', 7500 / 25.4],
    ['7,5', 7500 / 25.4],
    ['7.5m', 7500 / 25.4],
    ['7.5 M', 7500 / 25.4],
    ['750 cm', 7500 / 25.4],
    ['7500mm', 7500 / 25.4],
    ['.5', 500 / 25.4],
  ])('parses %s', (input, inches) => {
    expect(parseMetricLength(input)).toBeCloseTo(inches, 9)
  })

  it('treats a bare number as millimetres when asked', () => {
    expect(parseMetricLength('900', 'mm')).toBeCloseTo(900 / 25.4, 9)
    expect(parseMetricLength('0.9m', 'mm')).toBeCloseTo(900 / 25.4, 9)
  })

  it.each(['', 'abc', '7.5 ft', '-2', '7..5', '7 5', `24'6"`, '1e3'])(
    'rejects %j',
    (input) => {
      expect(parseMetricLength(input)).toBeNull()
    },
  )
})

describe('parseLength', () => {
  it('dispatches on the measurement system', () => {
    expect(parseLength(`24' 6"`, 'imperial')).toBe(294)
    expect(parseLength('2.54', 'metric')).toBeCloseTo(100, 9)
    expect(parseLength(`24' 6"`, 'metric')).toBeNull()
  })

  it('uses the small unit for bare numbers on request', () => {
    expect(parseLength('36', 'imperial', { small: true })).toBe(36)
    expect(parseLength('914.4', 'metric', { small: true })).toBeCloseTo(36, 9)
  })
})

describe('formatting', () => {
  it('formats feet and inches to the nearest half inch by default', () => {
    expect(formatFeetInches(294)).toBe(`24' 6"`)
    expect(formatFeetInches(294.5)).toBe(`24' 6 1/2"`)
    expect(formatFeetInches(288)).toBe(`24' 0"`)
    expect(formatFeetInches(6)).toBe(`6"`)
    expect(formatFeetInches(0.5)).toBe(`1/2"`)
    expect(formatFeetInches(0)).toBe(`0' 0"`)
  })

  it('carries rounding into the next foot instead of printing 12 inches', () => {
    expect(formatFeetInches(287.9)).toBe(`24' 0"`)
    expect(formatFeetInches(11.99)).toBe(`1' 0"`)
  })

  it('reduces fractions', () => {
    expect(formatFeetInches(36.25, 8)).toBe(`3' 0 1/4"`)
    expect(formatFeetInches(36.375, 8)).toBe(`3' 0 3/8"`)
    expect(formatFeetInches(36.5, 16)).toBe(`3' 0 1/2"`)
  })

  it('round-trips through the parser', () => {
    for (const inches of [0.5, 6, 36, 80, 294, 294.5, 1234.5]) {
      expect(parseFeetInches(formatFeetInches(inches))).toBeCloseTo(inches, 9)
    }
  })

  it('formats metric lengths and areas', () => {
    expect(formatMeters(288)).toBe('7.32 m')
    expect(formatRealLength(288, 'metric')).toBe('7.32 m')
    expect(formatRealLength(288, 'imperial')).toBe(`24' 0"`)
    expect(formatSmallLength(36, 'metric')).toBe('914 mm')
    expect(formatSmallLength(36, 'imperial')).toBe(`3' 0"`)
    expect(formatRealArea(720 * 144, 'imperial')).toBe('720.0 sq ft')
    expect(formatRealArea(720 * 144, 'metric')).toBe('66.89 sq m')
  })
})

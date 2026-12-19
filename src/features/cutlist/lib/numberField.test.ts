import { describe, it, expect } from 'vitest'
import { numberFieldError } from './numberField'

describe('numberFieldError', () => {
  it('accepts numbers inside the range, including the limits', () => {
    expect(numberFieldError('0.125', { min: 0, max: 1 })).toBeNull()
    expect(numberFieldError('0', { min: 0, max: 1 })).toBeNull()
    expect(numberFieldError('1', { min: 0, max: 1 })).toBeNull()
    expect(numberFieldError('  12 ', {})).toBeNull()
  })

  it('explains an empty or non-numeric entry', () => {
    expect(numberFieldError('', {})).toBe('Enter a number.')
    expect(numberFieldError('   ', {})).toBe('Enter a number.')
    expect(numberFieldError('abc', {})).toBe('Enter a number.')
    expect(numberFieldError('1e999', {})).toBe('Enter a number.')
  })

  it('names the limit that was broken', () => {
    expect(numberFieldError('-1', { min: 0 })).toBe('Must be 0 or more.')
    expect(numberFieldError('5', { min: 0, max: 1 })).toBe('Must be 1 or less.')
    expect(numberFieldError('0', { min: 1 })).toBe('Must be 1 or more.')
  })

  it('rejects fractions where a whole number is needed', () => {
    expect(numberFieldError('1.5', { min: 1, integer: true })).toBe('Enter a whole number.')
    expect(numberFieldError('3', { min: 1, integer: true })).toBeNull()
  })
})

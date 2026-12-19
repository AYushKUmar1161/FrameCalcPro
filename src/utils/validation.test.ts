import { describe, expect, it } from 'vitest'
import {
  MAX_OPENING_COUNT,
  checkOpeningFit,
  parseDecimalInput,
  validateMoneyInput,
  validateOpeningCountInput,
  validateOpeningDimensionInput,
  validateQuantityInput,
  validateStudSpacing,
  validateWallDimensionInput,
  validateWastePercent,
} from './validation'

describe('parseDecimalInput', () => {
  it.each([
    ['12', 12],
    [' 12.5 ', 12.5],
    ['12,5', 12.5],
    ['.5', 0.5],
    ['0', 0],
    ['-3', -3],
    ['007', 7],
  ])('reads %j as %d', (raw, expected) => {
    expect(parseDecimalInput(raw)).toBe(expected)
  })

  it.each(['', '   ', 'abc', '12abc', '1e5', '1,234.5', '1.2.3', '--1', 'NaN', 'Infinity', '٣'])(
    'rejects %j instead of guessing',
    (raw) => {
      expect(Number.isNaN(parseDecimalInput(raw))).toBe(true)
    },
  )

  it('handles non-string input', () => {
    expect(parseDecimalInput(4)).toBe(4)
    expect(Number.isNaN(parseDecimalInput(Number.POSITIVE_INFINITY))).toBe(true)
    expect(Number.isNaN(parseDecimalInput(null))).toBe(true)
    expect(Number.isNaN(parseDecimalInput(undefined))).toBe(true)
  })
})

describe('wall dimensions', () => {
  it('accepts sensible values in either system, including a decimal comma', () => {
    expect(validateWallDimensionInput('24', 'length', 'imperial')).toEqual({ valid: true, value: 24 })
    expect(validateWallDimensionInput('7,3', 'length', 'metric')).toEqual({ valid: true, value: 7.3 })
    expect(validateWallDimensionInput('2.4', 'height', 'metric')).toEqual({ valid: true, value: 2.4 })
  })

  it.each([
    ['', /Enter the wall length in ft/],
    ['abc', /must be a number/],
    ['0', /greater than zero/],
    ['-4', /greater than zero/],
    ['99999', /exceeds maximum of 500 ft/],
  ])('rejects length %j', (raw, message) => {
    const result = validateWallDimensionInput(raw, 'length', 'imperial')
    expect(result.valid).toBe(false)
    expect(result.message).toMatch(message)
  })

  it('uses metric limits and units for metric projects', () => {
    expect(validateWallDimensionInput('', 'height', 'metric').message).toMatch(/in m\./)
    expect(validateWallDimensionInput('11', 'height', 'metric').message).toMatch(/maximum of 10 m/)
    expect(validateWallDimensionInput('151', 'length', 'metric').message).toMatch(/maximum of 150 m/)
  })
})

describe('opening inputs', () => {
  it('validates dimensions with the right unit in the message', () => {
    expect(validateOpeningDimensionInput('36', 'Width', 'imperial')).toEqual({ valid: true, value: 36 })
    expect(validateOpeningDimensionInput('', 'Width', 'imperial').message).toMatch(/in inches/)
    expect(validateOpeningDimensionInput('', 'Height', 'metric').message).toMatch(/in millimetres/)
    expect(validateOpeningDimensionInput('0', 'Width', 'metric').valid).toBe(false)
    expect(validateOpeningDimensionInput('-900', 'Width', 'metric').valid).toBe(false)
    expect(validateOpeningDimensionInput('wide', 'Width', 'metric').message).toMatch(/must be a number/)
  })

  it('requires a whole-number quantity within bounds', () => {
    expect(validateOpeningCountInput('3')).toEqual({ valid: true, value: 3 })
    for (const raw of ['', '0', '-1', '1.5', 'two', String(MAX_OPENING_COUNT + 1)]) {
      expect(validateOpeningCountInput(raw).valid).toBe(false)
    }
  })
})

describe('checkOpeningFit', () => {
  const wall = { length: 12, height: 8 } // 144" x 96"

  it('accepts an ordinary door', () => {
    expect(checkOpeningFit({ width: 36, height: 80, quantity: 1 }, wall, 'imperial')).toEqual({})
  })

  it('puts a too-tall opening on the height field, not the width field', () => {
    const errors = checkOpeningFit({ width: 36, height: 96, quantity: 1 }, wall, 'imperial')
    expect(errors.width).toBeUndefined()
    expect(errors.height).toMatch(/Too tall.*needs 99".*wall is 96" high/)
  })

  it('rejects an opening wider than the wall', () => {
    const errors = checkOpeningFit({ width: 150, height: 80, quantity: 1 }, wall, 'imperial')
    expect(errors.width).toMatch(/Too wide.*needs 153".*wall is 144" long/)
  })

  it('counts the framing allowance: 142" does not fit a 144" wall, 141" does', () => {
    expect(checkOpeningFit({ width: 142, height: 80, quantity: 1 }, wall, 'imperial').width).toBeDefined()
    expect(checkOpeningFit({ width: 141, height: 80, quantity: 1 }, wall, 'imperial')).toEqual({})
  })

  it('blames quantity when several identical openings overflow the wall', () => {
    const errors = checkOpeningFit({ width: 36, height: 80, quantity: 4 }, wall, 'imperial')
    expect(errors.quantity).toMatch(/would need 156" in total/)
    expect(errors.width).toBeUndefined()
  })

  it('accounts for the other openings already on the wall', () => {
    const others = [{ width: 60, height: 48, quantity: 1 }, { width: 36, height: 80, quantity: 1 }]
    // others need 63 + 39 = 102"; a 36" door needs 39" more = 141" (fits)…
    expect(checkOpeningFit({ width: 36, height: 80, quantity: 1 }, wall, 'imperial', others)).toEqual({})
    // …but a 48" window needs 51" more = 153" (does not).
    expect(checkOpeningFit({ width: 48, height: 48, quantity: 1 }, wall, 'imperial', others).width).toMatch(
      /would need 153" in total/,
    )
  })

  it('works in millimetres and metres for metric projects', () => {
    const metricWall = { length: 3, height: 2.4 }
    expect(checkOpeningFit({ width: 900, height: 2030, quantity: 1 }, metricWall, 'metric')).toEqual({})
    const tooWide = checkOpeningFit({ width: 3200, height: 2030, quantity: 1 }, metricWall, 'metric')
    expect(tooWide.width).toMatch(/needs 3276 mm.*wall is 3000 mm long/)
    const tooTall = checkOpeningFit({ width: 900, height: 2400, quantity: 1 }, metricWall, 'metric')
    expect(tooTall.height).toMatch(/needs 2476 mm.*wall is 2400 mm high/)
    // The classic unit bug: 36 means 36 mm here, not 36 inches.
    expect(checkOpeningFit({ width: 36, height: 80, quantity: 1 }, metricWall, 'metric')).toEqual({})
  })
})

describe('money, quantity, waste and spacing', () => {
  it('parses prices, rounding to cents', () => {
    expect(validateMoneyInput('350')).toEqual({ valid: true, value: 350 })
    expect(validateMoneyInput('12,345')).toEqual({ valid: true, value: 12.35 })
    expect(validateMoneyInput('0')).toEqual({ valid: true, value: 0 })
    expect(validateMoneyInput('').message).toBe('Price must be a number.')
    expect(validateMoneyInput('-1').message).toBe('Price cannot be negative.')
    expect(validateMoneyInput('1000000000').message).toBe('Price is too large.')
    expect(validateMoneyInput('abc', 'Unit cost').message).toBe('Unit cost must be a number.')
  })

  it('parses takeoff quantities', () => {
    expect(validateQuantityInput('12.5')).toEqual({ valid: true, value: 12.5 })
    expect(validateQuantityInput('-2').valid).toBe(false)
    expect(validateQuantityInput('999999999').valid).toBe(false)
    expect(validateQuantityInput('').valid).toBe(false)
  })

  it('bounds waste to 0–100%', () => {
    expect(validateWastePercent(0).valid).toBe(true)
    expect(validateWastePercent(12.5).valid).toBe(true)
    expect(validateWastePercent(100).valid).toBe(true)
    expect(validateWastePercent(-1).valid).toBe(false)
    expect(validateWastePercent(101).valid).toBe(false)
    expect(validateWastePercent(Number.NaN).valid).toBe(false)
  })

  it('bounds stud spacing to 4–48 inches', () => {
    expect(validateStudSpacing(16).valid).toBe(true)
    expect(validateStudSpacing(19.2).valid).toBe(true)
    expect(validateStudSpacing(0).valid).toBe(false)
    expect(validateStudSpacing(-16).valid).toBe(false)
    expect(validateStudSpacing(60).valid).toBe(false)
    expect(validateStudSpacing(Number.NaN).valid).toBe(false)
  })
})

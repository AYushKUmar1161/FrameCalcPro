import { INCHES_PER_FOOT, MM_PER_INCH } from '../../../data/constants'
import type { MeasurementSystem } from '../../../types/project'

const SIXTEENTHS = 16

function fraction(sixteenths: number): string {
  if (sixteenths === 0) return ''
  let numerator = sixteenths
  let denominator = SIXTEENTHS
  while (numerator % 2 === 0) {
    numerator /= 2
    denominator /= 2
  }
  return `${numerator}/${denominator}`
}

/** Inches as a tape-measure reading to the nearest 1/16, e.g. `91 1/2"`. */
export function formatInches(inches: number): string {
  const total = Math.round(inches * SIXTEENTHS)
  const whole = Math.floor(total / SIXTEENTHS)
  const frac = fraction(total - whole * SIXTEENTHS)
  if (!frac) return `${whole}"`
  return whole === 0 ? `${frac}"` : `${whole} ${frac}"`
}

/**
 * A cut length for people holding a tape: feet-inches to the nearest 1/16 for
 * imperial projects (`7' 7 1/2"`), whole millimetres for metric ones.
 */
export function formatCutLength(inches: number, system: MeasurementSystem): string {
  if (system === 'metric') return `${Math.round(inches * MM_PER_INCH)} mm`
  const total = Math.round(inches * SIXTEENTHS)
  const feet = Math.floor(total / (SIXTEENTHS * INCHES_PER_FOOT))
  const rest = total - feet * SIXTEENTHS * INCHES_PER_FOOT
  const whole = Math.floor(rest / SIXTEENTHS)
  const frac = fraction(rest - whole * SIXTEENTHS)
  const inchPart = frac ? (whole === 0 ? `${frac}"` : `${whole} ${frac}"`) : `${whole}"`
  if (feet === 0) return inchPart
  if (whole === 0 && !frac) return `${feet}'`
  return `${feet}' ${inchPart}`
}

/** A stock board length the way a yard sells it: `16 ft` or `4.8 m`. */
export function formatStockLength(inches: number, system: MeasurementSystem): string {
  if (system === 'metric') {
    const metres = (inches * MM_PER_INCH) / 1000
    return `${Number(metres.toFixed(2))} m`
  }
  const feet = inches / INCHES_PER_FOOT
  return `${Number(feet.toFixed(2))} ft`
}

/** Total run of lumber: linear feet or metres. */
export function formatRunLength(inches: number, system: MeasurementSystem): string {
  if (system === 'metric') {
    return `${((inches * MM_PER_INCH) / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })} m`
  }
  return `${(inches / INCHES_PER_FOOT).toLocaleString('en-US', { maximumFractionDigits: 1 })} LF`
}

export function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`
}

/** Small lengths (kerf, trim, offcut threshold) in the unit the user edits. */
export function inchesToSmallUnit(inches: number, system: MeasurementSystem): number {
  const value = system === 'metric' ? inches * MM_PER_INCH : inches
  return Math.round(value * 1000) / 1000
}

export function smallUnitToInches(value: number, system: MeasurementSystem): number {
  return system === 'metric' ? value / MM_PER_INCH : value
}

export function smallUnitLabel(system: MeasurementSystem): string {
  return system === 'metric' ? 'mm' : 'in'
}

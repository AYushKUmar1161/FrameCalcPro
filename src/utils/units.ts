import type { MeasurementSystem } from '../types/project'
import {
  FEET_PER_METER,
  INCHES_PER_FOOT,
  MM_PER_INCH,
} from '../data/constants'

export function lengthToInches(
  value: number,
  system: MeasurementSystem,
): number {
  if (system === 'imperial') {
    return value * INCHES_PER_FOOT
  }
  return value * 1000 / MM_PER_INCH
}

export function inchesToDisplayLength(
  inches: number,
  system: MeasurementSystem,
): number {
  if (system === 'imperial') {
    return inches / INCHES_PER_FOOT
  }
  return (inches * MM_PER_INCH) / 1000
}

export function areaToSqFeet(
  length: number,
  height: number,
  system: MeasurementSystem,
): number {
  const lengthIn = lengthToInches(length, system)
  const heightIn = lengthToInches(height, system)
  return (lengthIn * heightIn) / (INCHES_PER_FOOT * INCHES_PER_FOOT)
}

export function sqFeetToDisplayArea(
  sqFt: number,
  system: MeasurementSystem,
): number {
  if (system === 'imperial') return sqFt
  return sqFt / (FEET_PER_METER * FEET_PER_METER)
}

export function formatLength(
  value: number,
  system: MeasurementSystem,
  decimals = 1,
): string {
  if (system === 'imperial') {
    const feet = Math.floor(value)
    const inches = Math.round((value - feet) * INCHES_PER_FOOT)
    if (inches === 0) return `${feet} ft`
    if (inches === INCHES_PER_FOOT) return `${feet + 1} ft`
    return `${feet}' ${inches}"`
  }
  return `${value.toFixed(decimals)} m`
}

export function formatArea(
  value: number,
  system: MeasurementSystem,
  decimals = 1,
): string {
  if (system === 'imperial') {
    return `${value.toFixed(decimals)} sq ft`
  }
  return `${value.toFixed(decimals)} sq m`
}

export function getLengthUnitLabel(system: MeasurementSystem): string {
  return system === 'imperial' ? 'ft' : 'm'
}

export function getAreaUnitLabel(system: MeasurementSystem): string {
  return system === 'imperial' ? 'sq ft' : 'sq m'
}

export function getSmallLengthUnitLabel(system: MeasurementSystem): string {
  return system === 'imperial' ? 'in' : 'mm'
}

export function smallLengthToInches(
  value: number,
  system: MeasurementSystem,
): number {
  if (system === 'imperial') return value
  return value / MM_PER_INCH
}

export function inchesToSmallDisplayLength(
  inches: number,
  system: MeasurementSystem,
): number {
  if (system === 'imperial') return inches
  return inches * MM_PER_INCH
}

/** Wall-scale length (ft or m) to feet. */
export function lengthToFeet(value: number, system: MeasurementSystem): number {
  return lengthToInches(value, system) / INCHES_PER_FOOT
}

/** Feet to the project's wall-scale unit (ft or m). */
export function feetToDisplayLength(feet: number, system: MeasurementSystem): number {
  return inchesToDisplayLength(feet * INCHES_PER_FOOT, system)
}

/** "35.4 LF" for imperial projects, "10.8 m" for metric ones. Input is feet. */
export function formatLinear(
  feet: number,
  system: MeasurementSystem,
  decimals = 1,
): string {
  const value = feetToDisplayLength(feet, system)
  const text = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(value) ? value : 0)
  return system === 'imperial' ? `${text} LF` : `${text} m`
}

/** Label for a running-length column: "LF" or "m". */
export function getLinearUnitLabel(system: MeasurementSystem): string {
  return system === 'imperial' ? 'LF' : 'm'
}

/** A length given in inches, shown in the project's small unit: `36"` or `914 mm`. */
export function formatSmallLength(inches: number, system: MeasurementSystem): string {
  if (system === 'imperial') {
    const rounded = Math.round(inches * 10) / 10
    return `${rounded}"`
  }
  return `${Math.round(inches * MM_PER_INCH)} mm`
}

/** Stud spacing label: `16" O.C.` or `406 mm O.C.` (spacing is stored in inches). */
export function formatStudSpacing(inches: number, system: MeasurementSystem): string {
  return `${formatSmallLength(inches, system)} O.C.`
}

/** Board length label (stored in feet): `10 ft` or `3.05 m`. */
export function formatBoardLength(feet: number, system: MeasurementSystem): string {
  if (system === 'imperial') return `${feet} ft`
  return `${(feet / FEET_PER_METER).toFixed(2)} m`
}

/** Sensible starting values for new walls and openings in each system. */
export function getDimensionDefaults(system: MeasurementSystem) {
  return system === 'imperial'
    ? { wallHeight: 8, doorWidth: 36, doorHeight: 80, windowWidth: 48, windowHeight: 48 }
    : { wallHeight: 2.4, doorWidth: 900, doorHeight: 2030, windowWidth: 1200, windowHeight: 1200 }
}

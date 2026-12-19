import type { MeasurementSystem } from '../types/project'
import {
  MAX_WALL_HEIGHT_FT,
  MAX_WALL_HEIGHT_M,
  MAX_WALL_LENGTH_FT,
  MAX_WALL_LENGTH_M,
} from '../data/constants'

export interface ValidationResult {
  valid: boolean
  message?: string
}

export function validateWallLength(
  value: number,
  system: MeasurementSystem,
): ValidationResult {
  if (!Number.isFinite(value) || value <= 0) {
    return { valid: false, message: 'Length must be greater than zero.' }
  }
  const max = system === 'imperial' ? MAX_WALL_LENGTH_FT : MAX_WALL_LENGTH_M
  if (value > max) {
    return {
      valid: false,
      message: `Length exceeds maximum of ${max} ${system === 'imperial' ? 'ft' : 'm'}.`,
    }
  }
  return { valid: true }
}

export function validateWallHeight(
  value: number,
  system: MeasurementSystem,
): ValidationResult {
  if (!Number.isFinite(value) || value <= 0) {
    return { valid: false, message: 'Height must be greater than zero.' }
  }
  const max = system === 'imperial' ? MAX_WALL_HEIGHT_FT : MAX_WALL_HEIGHT_M
  if (value > max) {
    return {
      valid: false,
      message: `Height exceeds maximum of ${max} ${system === 'imperial' ? 'ft' : 'm'}.`,
    }
  }
  return { valid: true }
}

export function validateOpeningDimension(
  value: number,
  label: string,
): ValidationResult {
  if (!Number.isFinite(value) || value <= 0) {
    return { valid: false, message: `${label} must be greater than zero.` }
  }
  return { valid: true }
}

export function validateQuantity(value: number): ValidationResult {
  if (!Number.isFinite(value) || value < 1 || !Number.isInteger(value)) {
    return { valid: false, message: 'Quantity must be at least 1.' }
  }
  return { valid: true }
}

export function validatePrice(value: number): ValidationResult {
  if (!Number.isFinite(value) || value < 0) {
    return { valid: false, message: 'Price must be zero or greater.' }
  }
  return { valid: true }
}

export function validateWaste(value: number): ValidationResult {
  if (!Number.isFinite(value) || value < 0) {
    return { valid: false, message: 'Waste must be zero or greater.' }
  }
  return { valid: true }
}

export function validateProjectName(name: string): ValidationResult {
  if (!name.trim()) {
    return { valid: false, message: 'Project name is required.' }
  }
  return { valid: true }
}

export function validateRequiredString(
  value: string,
  label: string,
): ValidationResult {
  if (!value.trim()) {
    return { valid: false, message: `${label} is required.` }
  }
  return { valid: true }
}

export function validateOpeningAgainstWall(
  openingWidthIn: number,
  openingHeightIn: number,
  wallLengthIn: number,
  wallHeightIn: number,
): ValidationResult {
  if (openingWidthIn >= wallLengthIn) {
    return {
      valid: false,
      message: `Opening width (${openingWidthIn}") cannot exceed or equal wall length (${wallLengthIn}").`,
    }
  }
  if (openingHeightIn >= wallHeightIn) {
    return {
      valid: false,
      message: `Opening height (${openingHeightIn}") cannot exceed or equal wall height (${wallHeightIn}").`,
    }
  }
  return { valid: true }
}

/**
 * Parses a number typed by a person. Accepts a decimal comma ("3,5") and
 * surrounding spaces; anything that is not a plain decimal number (empty
 * text, letters, "1e5", thousands separators) is NaN so callers can show an
 * error instead of silently using a partial value.
 */
export function parseDecimalInput(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : Number.NaN
  if (raw == null) return Number.NaN
  const text = String(raw).trim().replace(',', '.')
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return Number.NaN
  return Number(text)
}

export const MAX_PRICE = 100_000_000
export const MAX_QUANTITY = 100_000
export const MAX_OPENING_COUNT = 500
export const MAX_WASTE_PERCENT = 100
export const MIN_STUD_SPACING_IN = 4
export const MAX_STUD_SPACING_IN = 48

/** Price/unit-cost check with an upper bound, returning a field-ready message. */
export function validateMoneyInput(raw: string, label = 'Price'): ValidationResult & { value: number } {
  const value = parseDecimalInput(raw)
  if (Number.isNaN(value)) return { valid: false, value, message: `${label} must be a number.` }
  if (value < 0) return { valid: false, value, message: `${label} cannot be negative.` }
  if (value > MAX_PRICE) return { valid: false, value, message: `${label} is too large.` }
  return { valid: true, value: Math.round(value * 100) / 100 }
}

/** Quantity check for takeoff lines (decimals allowed, e.g. pounds of nails). */
export function validateQuantityInput(raw: string, label = 'Quantity'): ValidationResult & { value: number } {
  const value = parseDecimalInput(raw)
  if (Number.isNaN(value)) return { valid: false, value, message: `${label} must be a number.` }
  if (value < 0) return { valid: false, value, message: `${label} cannot be negative.` }
  if (value > MAX_QUANTITY) return { valid: false, value, message: `${label} is too large.` }
  return { valid: true, value }
}

export function validateWastePercent(value: number): ValidationResult {
  if (!Number.isFinite(value)) return { valid: false, message: 'Waste must be a number.' }
  if (value < 0) return { valid: false, message: 'Waste cannot be negative.' }
  if (value > MAX_WASTE_PERCENT) {
    return { valid: false, message: `Waste cannot exceed ${MAX_WASTE_PERCENT}%.` }
  }
  return { valid: true }
}

export function validateStudSpacing(inches: number): ValidationResult {
  if (!Number.isFinite(inches)) return { valid: false, message: 'Spacing must be a number.' }
  if (inches < MIN_STUD_SPACING_IN || inches > MAX_STUD_SPACING_IN) {
    return {
      valid: false,
      message: `Spacing must be between ${MIN_STUD_SPACING_IN} and ${MAX_STUD_SPACING_IN} inches.`,
    }
  }
  return { valid: true }
}

// ---------------------------------------------------------------------------
// Typed-text validators used by the forms. Each returns the parsed value and
// a message that can be shown next to the field.
// ---------------------------------------------------------------------------

export type ParsedField = ValidationResult & { value: number }

/** Wall length or height typed by a person, in the project's unit (ft or m). */
export function validateWallDimensionInput(
  raw: string,
  kind: 'length' | 'height',
  system: MeasurementSystem,
): ParsedField {
  const label = kind === 'length' ? 'Length' : 'Height'
  const unit = system === 'imperial' ? 'ft' : 'm'
  if (!raw.trim()) return { valid: false, value: Number.NaN, message: `Enter the wall ${kind} in ${unit}.` }
  const value = parseDecimalInput(raw)
  if (Number.isNaN(value)) {
    return { valid: false, value, message: `${label} must be a number, like ${system === 'imperial' ? '12.5' : '3.6'}.` }
  }
  const check = kind === 'length' ? validateWallLength(value, system) : validateWallHeight(value, system)
  if (!check.valid) return { valid: false, value, message: check.message }
  return { valid: true, value }
}

/** Opening width or height typed by a person, in the project's small unit (in or mm). */
export function validateOpeningDimensionInput(
  raw: string,
  label: string,
  system: MeasurementSystem,
): ParsedField {
  const unit = system === 'imperial' ? 'inches' : 'millimetres'
  if (!raw.trim()) return { valid: false, value: Number.NaN, message: `Enter the ${label.toLowerCase()} in ${unit}.` }
  const value = parseDecimalInput(raw)
  if (Number.isNaN(value)) return { valid: false, value, message: `${label} must be a number.` }
  if (value <= 0) return { valid: false, value, message: `${label} must be greater than zero.` }
  return { valid: true, value }
}

/** Whole-number count of identical openings. */
export function validateOpeningCountInput(raw: string): ParsedField {
  const value = parseDecimalInput(raw)
  if (Number.isNaN(value)) return { valid: false, value, message: 'Quantity must be a whole number.' }
  if (!Number.isInteger(value) || value < 1) {
    return { valid: false, value, message: 'Quantity must be a whole number, 1 or more.' }
  }
  if (value > MAX_OPENING_COUNT) {
    return { valid: false, value, message: `Quantity cannot exceed ${MAX_OPENING_COUNT}.` }
  }
  return { valid: true, value }
}

const ROUGH_OPENING_ALLOWANCE_IN = 3
const INCHES_PER_METRE = 1000 / 25.4

function wallInches(value: number, system: MeasurementSystem): number {
  return system === 'imperial' ? value * 12 : value * INCHES_PER_METRE
}

function smallInches(value: number, system: MeasurementSystem): number {
  return system === 'imperial' ? value : value / 25.4
}

function showSmall(inches: number, system: MeasurementSystem): string {
  return system === 'imperial'
    ? `${Math.round(inches * 10) / 10}"`
    : `${Math.round(inches * 25.4)} mm`
}

export interface OpeningSize {
  /** Width and height in the project's small unit (in or mm). */
  width: number
  height: number
  quantity: number
}

export interface OpeningFitErrors {
  width?: string
  height?: string
  quantity?: string
}

/**
 * Checks that an opening physically fits its wall, alongside the other
 * openings already on that wall. Each opening takes its width plus the 3"
 * rough-opening allowance. Messages use the project's own units.
 */
export function checkOpeningFit(
  opening: OpeningSize,
  wall: { length: number; height: number },
  system: MeasurementSystem,
  othersOnWall: readonly OpeningSize[] = [],
): OpeningFitErrors {
  const errors: OpeningFitErrors = {}
  const wallLengthIn = wallInches(wall.length, system)
  const wallHeightIn = wallInches(wall.height, system)
  const roughWidthIn = smallInches(opening.width, system) + ROUGH_OPENING_ALLOWANCE_IN
  const roughHeightIn = smallInches(opening.height, system) + ROUGH_OPENING_ALLOWANCE_IN
  const tolerance = 1e-6

  if (roughHeightIn > wallHeightIn + tolerance) {
    errors.height = `Too tall for this wall. With the framing allowance it needs ${showSmall(roughHeightIn, system)}; the wall is ${showSmall(wallHeightIn, system)} high.`
  }

  if (roughWidthIn > wallLengthIn + tolerance) {
    errors.width = `Too wide for this wall. With the framing allowance it needs ${showSmall(roughWidthIn, system)}; the wall is ${showSmall(wallLengthIn, system)} long.`
    return errors
  }

  const othersIn = othersOnWall.reduce(
    (sum, o) => sum + (smallInches(o.width, system) + ROUGH_OPENING_ALLOWANCE_IN) * o.quantity,
    0,
  )
  const totalIn = roughWidthIn * opening.quantity + othersIn
  if (totalIn > wallLengthIn + tolerance) {
    const message = `The openings on this wall would need ${showSmall(totalIn, system)} in total; the wall is ${showSmall(wallLengthIn, system)} long.`
    if (opening.quantity > 1) errors.quantity = message
    else errors.width = message
  }
  return errors
}

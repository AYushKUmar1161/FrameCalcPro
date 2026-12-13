import type { MeasurementSystem } from '../../../types/project'
import { INCHES_PER_FOOT, MM_PER_INCH } from '../../../data/constants'

const INCHES_PER_METER = 1000 / MM_PER_INCH
const SQ_INCHES_PER_SQ_FOOT = INCHES_PER_FOOT * INCHES_PER_FOOT
const SQ_INCHES_PER_SQ_METER = INCHES_PER_METER * INCHES_PER_METER

const NUMBER = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`

/** Which unit a bare number (no unit mark) means. */
export type BareImperialUnit = 'ft' | 'in'
export type BareMetricUnit = 'm' | 'mm'

function normalizeImperial(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[′’‘`]/g, "'")
    .replace(/[″”“]/g, '"')
    .replace(/''/g, '"')
    .replace(/\s*(?:feet|foot|ft)\.?/g, "'")
    .replace(/\s*(?:inches|inch|in)\.?/g, '"')
    .replace(/\s+/g, ' ')
}

/** Parses `6`, `6.5`, `6 1/2`, `6-1/2` or `1/2` (no unit mark) as inches. */
function parseInchesPart(raw: string): number | null {
  const s = raw.trim()
  const plain = new RegExp(`^${NUMBER}$`).exec(s)
  if (plain) return Number(plain[0])
  const fraction = /^(?:(\d+)[\s-]+)?(\d+)\s*\/\s*(\d+)$/.exec(s)
  if (fraction) {
    const denominator = Number(fraction[3])
    if (denominator === 0) return null
    return Number(fraction[1] ?? 0) + Number(fraction[2]) / denominator
  }
  return null
}

/**
 * Parses an imperial length and returns inches, or null when the text is not
 * a length. Accepts `24'6"`, `24' 6 1/2"`, `24'-6"`, `24 ft 6 in`, `24'`,
 * `6"`, `6 1/2"`, `24-6` (feet-inches) and a bare number such as `24.5`,
 * which means feet unless `bareUnit` is `'in'`.
 */
export function parseFeetInches(
  input: string,
  bareUnit: BareImperialUnit = 'ft',
): number | null {
  const s = normalizeImperial(input)
  if (!s) return null

  const withFeet = new RegExp(`^(${NUMBER}) ?' ?-? ?(.*)$`).exec(s)
  if (withFeet) {
    const feet = Number(withFeet[1])
    let rest = withFeet[2].trim()
    if (rest === '') return feet * INCHES_PER_FOOT
    if (rest.endsWith('"')) rest = rest.slice(0, -1)
    const inches = parseInchesPart(rest)
    if (inches === null || inches >= INCHES_PER_FOOT) return null
    return feet * INCHES_PER_FOOT + inches
  }

  if (s.endsWith('"')) {
    return parseInchesPart(s.slice(0, -1))
  }

  if (new RegExp(`^${NUMBER}$`).test(s)) {
    return Number(s) * (bareUnit === 'in' ? 1 : INCHES_PER_FOOT)
  }

  const dashed = /^(\d+) ?- ?(.+)$/.exec(s)
  if (dashed) {
    const inches = parseInchesPart(dashed[2])
    if (inches === null || inches >= INCHES_PER_FOOT) return null
    return Number(dashed[1]) * INCHES_PER_FOOT + inches
  }

  return null
}

/**
 * Parses a metric length and returns inches, or null. Accepts `7.5`, `7,5`,
 * `7.5 m`, `750cm` and `7500 mm`. A bare number means metres unless
 * `bareUnit` is `'mm'`.
 */
export function parseMetricLength(
  input: string,
  bareUnit: BareMetricUnit = 'm',
): number | null {
  const s = input.trim().toLowerCase()
  const match = /^(\d+(?:[.,]\d+)?|[.,]\d+)\s*(mm|cm|m)?$/.exec(s)
  if (!match) return null
  const value = Number(match[1].replace(',', '.'))
  if (!Number.isFinite(value)) return null
  const unit = match[2] ?? bareUnit
  const mm = unit === 'mm' ? value : unit === 'cm' ? value * 10 : value * 1000
  return mm / MM_PER_INCH
}

export interface ParseLengthOptions {
  /** Treat bare numbers as the small unit (inches / millimetres). */
  small?: boolean
}

/** Parses user text in the project's measurement system; returns inches. */
export function parseLength(
  input: string,
  system: MeasurementSystem,
  options: ParseLengthOptions = {},
): number | null {
  const inches =
    system === 'imperial'
      ? parseFeetInches(input, options.small ? 'in' : 'ft')
      : parseMetricLength(input, options.small ? 'mm' : 'm')
  if (inches === null || !Number.isFinite(inches)) return null
  return inches
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

/**
 * Formats inches as feet and inches, rounded to the nearest
 * `1/denominator` inch: `294` → `24' 6"`, `294.5` → `24' 6 1/2"`.
 */
export function formatFeetInches(inches: number, denominator = 2): string {
  if (!Number.isFinite(inches)) return '—'
  const sign = inches < 0 ? '-' : ''
  const units = Math.round(Math.abs(inches) * denominator)
  const unitsPerFoot = INCHES_PER_FOOT * denominator
  const feet = Math.floor(units / unitsPerFoot)
  const remainder = units - feet * unitsPerFoot
  const whole = Math.floor(remainder / denominator)
  const numerator = remainder - whole * denominator
  let inchText = String(whole)
  if (numerator > 0) {
    const divisor = gcd(numerator, denominator)
    const fraction = `${numerator / divisor}/${denominator / divisor}`
    inchText = whole > 0 || feet > 0 ? `${whole} ${fraction}` : fraction
  }
  if (feet === 0 && units > 0) return `${sign}${inchText}"`
  return `${sign}${feet}' ${inchText}"`
}

export function formatMeters(inches: number, decimals = 2): string {
  if (!Number.isFinite(inches)) return '—'
  return `${(inches / INCHES_PER_METER).toFixed(decimals)} m`
}

export function formatMillimeters(inches: number): string {
  if (!Number.isFinite(inches)) return '—'
  return `${Math.round(inches * MM_PER_INCH)} mm`
}

/** Formats a wall-scale length: `24' 6"` or `7.47 m`. */
export function formatRealLength(
  inches: number,
  system: MeasurementSystem,
): string {
  return system === 'imperial' ? formatFeetInches(inches) : formatMeters(inches)
}

/** Formats an opening-scale length: `3' 0"` or `914 mm`. */
export function formatSmallLength(
  inches: number,
  system: MeasurementSystem,
): string {
  return system === 'imperial'
    ? formatFeetInches(inches, 8)
    : formatMillimeters(inches)
}

export function squareInchesToDisplayArea(
  squareInches: number,
  system: MeasurementSystem,
): number {
  return system === 'imperial'
    ? squareInches / SQ_INCHES_PER_SQ_FOOT
    : squareInches / SQ_INCHES_PER_SQ_METER
}

export function formatRealArea(
  squareInches: number,
  system: MeasurementSystem,
): string {
  const value = squareInchesToDisplayArea(squareInches, system)
  return system === 'imperial'
    ? `${value.toFixed(1)} sq ft`
    : `${value.toFixed(2)} sq m`
}

export function feetToInches(feet: number): number {
  return feet * INCHES_PER_FOOT
}

export function metersToInches(meters: number): number {
  return meters * INCHES_PER_METER
}

export function inchesToFeet(inches: number): number {
  return inches / INCHES_PER_FOOT
}

export function inchesToMeters(inches: number): number {
  return inches / INCHES_PER_METER
}

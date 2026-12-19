import { formatMoney } from './currency'

export function safeNumber(value: number, fallback = 0): number {
  if (!Number.isFinite(value) || Number.isNaN(value)) return fallback
  return value
}

export function applyWaste(required: number, wastePercentage: number): number {
  const safe = safeNumber(required)
  const waste = safeNumber(wastePercentage)
  if (safe <= 0) return 0
  return Math.ceil(safe * (1 + waste / 100) - 1e-9)
}

export function ceilDiv(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0
  // Small tolerance absorbs floating-point noise from unit conversion.
  return Math.ceil(numerator / denominator - 1e-9) || 0
}

export function boardPurchaseQty(
  linearFeet: number,
  boardLengthFeet: number,
): number {
  if (linearFeet <= 0 || boardLengthFeet <= 0) return 0
  return ceilDiv(linearFeet, boardLengthFeet)
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(safeNumber(value) * factor) / factor
}

export function sum(numbers: number[]): number {
  return numbers.reduce((acc, n) => acc + safeNumber(n), 0)
}

/**
 * Formats an amount in the workspace currency (see `utils/currency.ts`).
 * The currency is a display unit: no conversion is applied.
 */
export function formatCurrency(value: number): string {
  return formatMoney(safeNumber(value))
}

export function formatNumber(value: number, decimals = 0): string {
  const safe = safeNumber(value)
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe)
}

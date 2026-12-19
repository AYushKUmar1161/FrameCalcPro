/**
 * Workspace display currency.
 *
 * The currency is a display unit only: prices are stored as plain numbers and
 * are never converted when the currency changes. The choice is kept in
 * localStorage so it applies to every project on this device.
 */

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD'

export interface CurrencyOption {
  code: CurrencyCode
  /** Human label for pickers, e.g. "US Dollar". */
  label: string
  /** Locale used for digit grouping. */
  locale: string
  /** Symbol as shown on screen. */
  symbol: string
  /**
   * Prefix that is safe in jsPDF's built-in fonts (WinAnsi only): a symbol
   * where one exists in that encoding, otherwise the ISO code.
   */
  pdfPrefix: string
}

export const CURRENCIES: readonly CurrencyOption[] = [
  { code: 'INR', label: 'Indian Rupee', locale: 'en-IN', symbol: '₹', pdfPrefix: 'INR ' },
  { code: 'USD', label: 'US Dollar', locale: 'en-US', symbol: '$', pdfPrefix: '$' },
  { code: 'EUR', label: 'Euro', locale: 'en-IE', symbol: '€', pdfPrefix: 'EUR ' },
  { code: 'GBP', label: 'British Pound', locale: 'en-GB', symbol: '£', pdfPrefix: 'GBP ' },
  { code: 'CAD', label: 'Canadian Dollar', locale: 'en-US', symbol: 'CA$', pdfPrefix: 'CA$' },
  { code: 'AUD', label: 'Australian Dollar', locale: 'en-US', symbol: 'A$', pdfPrefix: 'A$' },
]

export const DEFAULT_CURRENCY: CurrencyCode = 'INR'
export const CURRENCY_STORAGE_KEY = 'framecalcpro_currency_v1'

const listeners = new Set<() => void>()
let cached: CurrencyCode | null = null

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && CURRENCIES.some((c) => c.code === value)
}

function readStored(): CurrencyCode {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_CURRENCY
    const raw = localStorage.getItem(CURRENCY_STORAGE_KEY)
    return isCurrencyCode(raw) ? raw : DEFAULT_CURRENCY
  } catch {
    return DEFAULT_CURRENCY
  }
}

/** The currently selected workspace currency. */
export function getCurrency(): CurrencyCode {
  if (cached === null) cached = readStored()
  return cached
}

export function getCurrencyOption(code: CurrencyCode = getCurrency()): CurrencyOption {
  return CURRENCIES.find((c) => c.code === code) ?? CURRENCIES[0]
}

/** Persists the workspace currency and notifies subscribers. */
export function setCurrency(code: CurrencyCode): void {
  if (!isCurrencyCode(code)) return
  cached = code
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CURRENCY_STORAGE_KEY, code)
  } catch {
    // Storage unavailable (private mode / quota): keep the in-memory choice.
  }
  listeners.forEach((listener) => listener())
}

export function subscribeCurrency(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Drops the in-memory copy so the next read comes from storage (tests, storage events). */
export function resetCurrencyCache(): void {
  cached = null
  listeners.forEach((listener) => listener())
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0
}

/** Formats an amount for the screen in the given (or current) currency. */
export function formatMoney(value: number, code: CurrencyCode = getCurrency()): string {
  const option = getCurrencyOption(code)
  return new Intl.NumberFormat(option.locale, {
    style: 'currency',
    currency: option.code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(finite(value))
}

/** Digits only, grouped for the currency's locale, always two decimals. */
export function formatAmount(value: number, code: CurrencyCode = getCurrency()): string {
  const option = getCurrencyOption(code)
  return new Intl.NumberFormat(option.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(finite(value))
}

/**
 * Formats an amount using only characters available in jsPDF's built-in
 * fonts, e.g. "INR 1,75,180.00" or "$1,234.50".
 */
export function formatMoneyForPdf(value: number, code: CurrencyCode = getCurrency()): string {
  const option = getCurrencyOption(code)
  const safe = finite(value)
  const sign = safe < 0 ? '-' : ''
  return `${sign}${option.pdfPrefix}${formatAmount(Math.abs(safe), code)}`
}

export function getCurrencySymbol(code: CurrencyCode = getCurrency()): string {
  return getCurrencyOption(code).symbol
}

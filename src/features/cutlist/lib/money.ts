import { formatCurrency } from '../../../utils/calculations'

/**
 * The app formats money through `formatCurrency`, which owns the currency
 * choice. These helpers read the currency back out of its output so the cut
 * list never hard-codes one.
 */

const SYMBOL_TO_CODE: Record<string, string> = {
  '₹': 'INR',
  '$': 'USD',
  'US$': 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  'JP¥': 'JPY',
  'CN¥': 'CNY',
  'A$': 'AUD',
  'CA$': 'CAD',
  'NZ$': 'NZD',
  'HK$': 'HKD',
  'S$': 'SGD',
  'R$': 'BRL',
  'MX$': 'MXN',
  '₩': 'KRW',
  '₽': 'RUB',
  '₺': 'TRY',
  '₪': 'ILS',
  '₦': 'NGN',
  '₱': 'PHP',
  '₫': 'VND',
  '฿': 'THB',
  'zł': 'PLN',
  'kr': 'SEK',
  'R': 'ZAR',
  'Rs': 'INR',
  'AED': 'AED',
  'CHF': 'CHF',
}

/** Everything in a formatted amount that is not a digit, separator, sign or space. */
function symbolOf(formatted: string): string {
  return formatted.replace(/[\d.,'\s  −+-]/g, '')
}

/** The currency symbol `formatCurrency` is using right now, e.g. `₹` or `$`. */
export function currencySymbol(format: (value: number) => string = formatCurrency): string {
  return symbolOf(format(0))
}

/**
 * ISO 4217 code for the active currency, worked out from the symbol. An
 * unknown symbol that is plain ASCII is used as it is; anything else falls back
 * to an empty string so a PDF never shows a missing glyph.
 */
export function currencyCode(format: (value: number) => string = formatCurrency): string {
  const symbol = currencySymbol(format)
  const known = SYMBOL_TO_CODE[symbol]
  if (known) return known
  return /^[\x20-\x7e]+$/.test(symbol) ? symbol : ''
}

/**
 * Money for jsPDF's built-in fonts, which have no glyph for most currency
 * symbols: the ISO code followed by the amount exactly as the screen groups it,
 * e.g. `INR 77,852.50`.
 */
export function formatMoneyAscii(value: number, format: (value: number) => string = formatCurrency): string {
  const formatted = format(value)
  const negative = /^[\s ]*[-−(]/.test(formatted) || value < 0
  const amount = formatted
    .replace(/[  ]/g, ' ')
    .replace(/[^\d.,' ]/g, '')
    .trim()
  const code = currencyCode(format)
  return `${negative ? '-' : ''}${code ? `${code} ` : ''}${amount}`
}

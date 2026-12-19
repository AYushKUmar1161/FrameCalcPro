// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CURRENCIES,
  CURRENCY_STORAGE_KEY,
  formatMoney,
  formatMoneyForPdf,
  getCurrency,
  resetCurrencyCache,
  setCurrency,
  subscribeCurrency,
} from './currency'
import { formatCurrency } from './calculations'

describe('workspace currency', () => {
  beforeEach(() => {
    localStorage.clear()
    resetCurrencyCache()
  })
  afterEach(() => {
    localStorage.clear()
    resetCurrencyCache()
  })

  it('offers the six supported currencies and defaults to INR', () => {
    expect(CURRENCIES.map((c) => c.code)).toEqual(['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD'])
    expect(getCurrency()).toBe('INR')
    expect(formatCurrency(175180)).toBe('₹1,75,180.00')
  })

  it('formats every currency with its own symbol and grouping', () => {
    expect(formatMoney(1234567.5, 'INR')).toBe('₹12,34,567.50')
    expect(formatMoney(1234567.5, 'USD')).toBe('$1,234,567.50')
    expect(formatMoney(1234567.5, 'EUR')).toBe('€1,234,567.50')
    expect(formatMoney(1234567.5, 'GBP')).toBe('£1,234,567.50')
    expect(formatMoney(1234567.5, 'CAD')).toBe('CA$1,234,567.50')
    expect(formatMoney(1234567.5, 'AUD')).toBe('A$1,234,567.50')
  })

  it('makes formatCurrency follow the chosen currency without changing its signature', () => {
    setCurrency('USD')
    expect(formatCurrency(1500)).toBe('$1,500.00')
    setCurrency('GBP')
    expect(formatCurrency(1500)).toBe('£1,500.00')
  })

  it('never converts the amount — only the display unit changes', () => {
    setCurrency('INR')
    const inr = formatCurrency(350)
    setCurrency('EUR')
    const eur = formatCurrency(350)
    expect(inr).toBe('₹350.00')
    expect(eur).toBe('€350.00')
  })

  it('persists the choice and restores it after a reload', () => {
    setCurrency('CAD')
    expect(localStorage.getItem(CURRENCY_STORAGE_KEY)).toBe('CAD')
    resetCurrencyCache() // simulates a fresh page load
    expect(getCurrency()).toBe('CAD')
  })

  it('falls back to INR when the stored value is not a supported code', () => {
    localStorage.setItem(CURRENCY_STORAGE_KEY, 'DOGE')
    resetCurrencyCache()
    expect(getCurrency()).toBe('INR')
    // @ts-expect-error — runtime guard for bad callers
    setCurrency('XYZ')
    expect(getCurrency()).toBe('INR')
  })

  it('notifies subscribers on change and stops after unsubscribe', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeCurrency(listener)
    setCurrency('AUD')
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    setCurrency('USD')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('uses only characters jsPDF built-in fonts can draw in PDF amounts', () => {
    const samples = CURRENCIES.map((c) => formatMoneyForPdf(1234567.5, c.code))
    expect(samples).toEqual([
      'INR 12,34,567.50',
      '$1,234,567.50',
      'EUR 1,234,567.50',
      'GBP 1,234,567.50',
      'CA$1,234,567.50',
      'A$1,234,567.50',
    ])
    // Printable ASCII only: no rupee, euro or pound glyphs.
    for (const s of samples) expect(s).toMatch(/^[\x20-\x7e]+$/)
    expect(formatMoneyForPdf(-5, 'INR')).toBe('-INR 5.00')
  })

  it('treats non-finite amounts as zero', () => {
    expect(formatCurrency(Number.NaN)).toBe('₹0.00')
    expect(formatCurrency(Number.POSITIVE_INFINITY)).toBe('₹0.00')
  })
})

import { useSyncExternalStore } from 'react'
import { getCurrency, subscribeCurrency, type CurrencyCode } from '../utils/currency'

/** Re-renders the caller whenever the workspace currency changes. */
export function useCurrency(): CurrencyCode {
  return useSyncExternalStore(subscribeCurrency, getCurrency, getCurrency)
}

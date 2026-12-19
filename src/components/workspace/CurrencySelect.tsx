import { useId } from 'react'
import { ChevronDown } from 'lucide-react'
import { useCurrency } from '../../hooks/useCurrency'
import { CURRENCIES, isCurrencyCode, setCurrency } from '../../utils/currency'
import { cn } from '../../lib/cn'

/**
 * Workspace currency control. The currency is a label for the amounts you
 * enter: switching it never converts a price.
 */
export function CurrencySelect({ className }: { className?: string }) {
  const currency = useCurrency()
  const id = useId()
  const noteId = `${id}-note`

  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium text-zinc-700">
        Currency
      </label>
      <div className="relative">
        <select
          id={id}
          value={currency}
          aria-describedby={noteId}
          onChange={(event) => {
            if (isCurrencyCode(event.target.value)) setCurrency(event.target.value)
          }}
          style={{ colorScheme: 'light' }}
          className="w-full min-h-11 appearance-none rounded-lg border border-zinc-300 bg-white px-3 py-2 pr-9 text-base sm:text-sm text-zinc-900 focus:border-brand-600 focus:outline-hidden focus:ring-3 focus:ring-brand-500/25"
        >
          {CURRENCIES.map((option) => (
            <option key={option.code} value={option.code}>
              {option.code} — {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-600"
          aria-hidden="true"
        />
      </div>
      <p id={noteId} className="text-xs leading-relaxed text-zinc-600">
        Changes the symbol only. Prices are not converted.
      </p>
    </div>
  )
}

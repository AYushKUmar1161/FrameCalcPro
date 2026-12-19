import { AlertTriangle, CheckCircle, Info, X } from 'lucide-react'
import { useToast, type ToastType } from '../../context/ToastContext'
import { cn } from '../../lib/cn'

const icons: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />,
  error: <AlertTriangle className="h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />,
  info: <Info className="h-5 w-5 shrink-0 text-zinc-700" aria-hidden="true" />,
}

const styles: Record<ToastType, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  error: 'border-rose-200 bg-rose-50 text-rose-950',
  info: 'border-zinc-200 bg-white text-zinc-900',
}

/**
 * Toast stack. The live region is always in the DOM so screen readers
 * announce new messages. On phones it sits under the top bar, clear of the
 * primary actions at the bottom of the screen; from `sm` up it is bottom-right.
 */
export function ToastContainer() {
  const { toasts, dismissToast } = useToast()

  return (
    <div
      className="no-print fixed z-[60] flex flex-col gap-2 pointer-events-none inset-x-3 top-[calc(4.25rem+env(safe-area-inset-top))] sm:inset-x-auto sm:top-auto sm:bottom-4 sm:right-4 sm:w-96"
      role="region"
      aria-label="Notifications"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.type === 'error' ? 'alert' : 'status'}
          aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
          aria-atomic="true"
          className={cn(
            'pointer-events-auto flex items-center gap-3 rounded-xl border pl-4 pr-1.5 py-1.5 shadow-lg shadow-zinc-950/10 animate-fade-in',
            styles[toast.type],
          )}
        >
          {icons[toast.type]}
          <p className="flex-1 py-1.5 text-sm font-medium break-words min-w-0">{toast.message}</p>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-current opacity-70 hover:opacity-100 hover:bg-black/5 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}

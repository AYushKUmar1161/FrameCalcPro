import React from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { cn } from '../../lib/cn'

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'info' | 'warning' | 'destructive' | 'brand'
  icon?: React.ReactNode
  title?: string
  /** ARIA role. Defaults to "alert" for warnings/errors and "note" otherwise. */
  role?: string
}

export const Alert = React.forwardRef<HTMLDivElement, AlertProps>(
  (
    {
      className,
      variant = 'default',
      icon,
      title,
      children,
      role,
      ...props
    },
    ref,
  ) => {
    const defaultIcons = {
      default: <Info className="h-4 w-4" aria-hidden="true" />,
      info: <Info className="h-4 w-4 text-blue-700" aria-hidden="true" />,
      warning: <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />,
      destructive: <AlertCircle className="h-4 w-4 text-rose-700" aria-hidden="true" />,
      brand: <CheckCircle2 className="h-4 w-4 text-brand-700" aria-hidden="true" />,
    }

    const variants = {
      default: 'bg-zinc-50 border-zinc-200 text-zinc-900',
      info: 'bg-blue-50 border-blue-200 text-blue-950',
      warning: 'bg-amber-50 border-amber-200 text-amber-950',
      destructive: 'bg-rose-50 border-rose-200 text-rose-950',
      brand: 'bg-brand-50/60 border-brand-200 text-brand-950',
    }

    const renderedIcon = icon ?? defaultIcons[variant]

    return (
      <div
        ref={ref}
        role={role ?? (variant === 'warning' || variant === 'destructive' ? 'alert' : 'note')}
        className={cn(
          'relative w-full rounded-xl border p-4 text-sm flex gap-3',
          variants[variant],
          className,
        )}
        {...props}
      >
        {renderedIcon && <div className="shrink-0 mt-0.5">{renderedIcon}</div>}
        <div className="min-w-0 flex-1 space-y-1">
          {title && (
            <p className="font-semibold leading-snug tracking-tight">
              {title}
            </p>
          )}
          <div className="text-sm leading-relaxed">{children}</div>
        </div>
      </div>
    )
  },
)

Alert.displayName = 'Alert'

export const AlertTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h5
    ref={ref}
    className={cn('mb-1 font-semibold leading-none tracking-tight', className)}
    {...props}
  />
))
AlertTitle.displayName = 'AlertTitle'

export const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('text-xs leading-relaxed opacity-90', className)}
    {...props}
  />
))
AlertDescription.displayName = 'AlertDescription'

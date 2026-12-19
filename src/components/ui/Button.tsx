import React from 'react'
import { cn } from '../../lib/cn'

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'brand' | 'gradient' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'link'
  size?: 'sm' | 'md' | 'lg' | 'icon'
}

// eslint-disable-next-line react/only-export-components -- shared style maps
export const buttonVariants = {
  primary:
    'bg-zinc-900 text-white hover:bg-zinc-800 border border-zinc-900 shadow-xs',
  brand:
    'bg-brand-700 text-white hover:bg-brand-800 border border-brand-700 shadow-xs font-semibold',
  gradient:
    'bg-wm-gradient text-white hover:opacity-95 shadow-sm border border-transparent hover:shadow-md hover:shadow-brand-500/20 active:scale-[0.99] font-semibold',
  secondary:
    'bg-white text-zinc-800 hover:bg-zinc-50 border border-zinc-200/80 shadow-2xs',
  outline:
    'bg-transparent text-zinc-700 hover:bg-zinc-100/70 border border-zinc-300',
  ghost:
    'bg-transparent text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 border border-transparent',
  danger:
    'bg-rose-700 text-white hover:bg-rose-800 border border-rose-700 shadow-2xs',
  link: 'bg-transparent text-brand-700 hover:text-brand-800 underline-offset-4 hover:underline p-0 h-auto border-none',
}

// Sizes grow to a 44px touch target below the `sm` breakpoint.
// eslint-disable-next-line react/only-export-components -- shared style maps
export const buttonSizes = {
  sm: 'h-8 max-sm:h-11 px-3 text-xs max-sm:text-sm rounded-md max-sm:rounded-lg',
  md: 'h-9 max-sm:h-11 px-4 py-2 text-sm rounded-lg',
  lg: 'h-11 px-6 text-base rounded-lg font-medium',
  icon: 'h-9 w-9 max-sm:h-11 max-sm:w-11 p-0 rounded-lg flex items-center justify-center',
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      className,
      children,
      type = 'button',
      ...props
    },
    ref,
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed select-none whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
          buttonVariants[variant],
          buttonSizes[size],
          className,
        )}
        {...props}
      >
        {children}
      </button>
    )
  },
)

Button.displayName = 'Button'

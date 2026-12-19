import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { DEMO_PROJECT_ID } from '../../data/constants'

/**
 * Shared layout and type primitives for the landing page, so every section uses
 * the same container width, spacing rhythm, type scale and button treatment.
 */

export const ESTIMATOR_PATH = '/calculator'
export const DEMO_PROJECT_PATH = `/projects/${DEMO_PROJECT_ID}`

/** Page container: capped and centred on large screens. */
export const CONTAINER = 'mx-auto w-full max-w-6xl px-5 sm:px-8'
/** Wider container for content laid over the scene. */
export const SCENE_CONTAINER = 'mx-auto w-full max-w-[88rem] px-4 sm:px-8 lg:px-12'
/**
 * Section content set straight on the house scene, like the opening. Phones get a soft
 * full-width shade that fades out above and below; on desktop the page's left-hand scrim
 * does that job. No backdrop blur: the scene redraws as you scroll.
 */
export const PANEL =
  'relative isolate [text-shadow:0_1px_10px_rgba(0,0,0,0.65)] before:absolute before:-inset-x-4 before:-inset-y-24 before:-z-10 before:bg-[linear-gradient(to_bottom,transparent,rgba(5,8,13,0.72)_6rem,rgba(5,8,13,0.72)_calc(100%-6rem),transparent)] sm:before:-inset-x-8 lg:before:hidden'
/** Left-hand reading column on desktop, full width on phones; the house shows to its right. */
export const COLUMN = 'w-full min-w-0 lg:max-w-[36rem] xl:max-w-[38rem]'
/** Open scene between panels, so the house is seen going up. */
export const GAP = 'mt-[42svh] lg:mt-[58svh]'
/** In-page anchors land below the sticky navbar. */
export const ANCHOR_OFFSET = 'scroll-mt-20'
/** One card treatment for the whole page. */
export const CARD = 'rounded-2xl border border-white/15 bg-[#05080D]/50'

const BUTTON_BASE =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-base font-semibold transition-[filter,background-color,border-color] duration-150'
export const BUTTON_PRIMARY = `${BUTTON_BASE} bg-wm-gradient text-[#1A0B0E] hover:brightness-110`
export const BUTTON_SECONDARY = `${BUTTON_BASE} border border-white/25 bg-white/5 text-white hover:border-white/45 hover:bg-white/10`

export const H2 = 'text-balance text-[clamp(1.75rem,1.2rem+2.2vw,2.75rem)] font-bold leading-[1.12] tracking-tight text-white'
export const H3 = 'text-balance text-[clamp(1.375rem,1.15rem+1vw,1.875rem)] font-bold leading-tight tracking-tight text-white'
export const LEAD = 'max-w-[65ch] text-base leading-relaxed text-zinc-100 sm:text-[1.0625rem]'
export const BODY = 'max-w-[65ch] text-base leading-relaxed text-zinc-100'

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand-400">{children}</p>
  )
}

interface CtaProps {
  className?: string
  onNavigate?: () => void
  label?: string
}

/** The single primary action of the page. */
export function PrimaryCta({ className = '', onNavigate, label = 'Start an estimate' }: CtaProps) {
  return (
    <Link to={ESTIMATOR_PATH} onClick={onNavigate} className={`${BUTTON_PRIMARY} ${className}`}>
      {label}
      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
    </Link>
  )
}

/** The single secondary action of the page. */
export function SecondaryCta({ className = '', onNavigate, label = 'Open the demo project' }: CtaProps) {
  return (
    <Link to={DEMO_PROJECT_PATH} onClick={onNavigate} className={`${BUTTON_SECONDARY} ${className}`}>
      {label}
    </Link>
  )
}

/** Primary and secondary action side by side; full width and stacked on phones. */
export function CtaPair({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-col gap-3 sm:flex-row sm:items-center ${className}`}>
      <PrimaryCta className="w-full sm:w-auto" />
      <SecondaryCta className="w-full sm:w-auto" />
    </div>
  )
}

/** Frame for a UI depiction. The caption says plainly what the reader is looking at. */
export function Depiction({
  title,
  caption,
  children,
}: {
  title: string
  caption: string
  children: ReactNode
}) {
  return (
    <figure className={`${CARD} min-w-0 overflow-hidden`}>
      <div className="flex items-center gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-2.5">
        <span className="h-2 w-2 rounded-full bg-brand-500" aria-hidden="true" />
        <span className="truncate font-mono text-xs font-medium uppercase tracking-[0.14em] text-zinc-300">{title}</span>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
      <figcaption className="border-t border-white/10 px-4 py-2.5 text-sm leading-snug text-zinc-200">{caption}</figcaption>
    </figure>
  )
}

import { Suspense, lazy, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { HeroSection, LandingFooter, LandingNavbar, StoryScene } from '../components/landing'

// Everything below the hero is split out of the first paint, but requested straight away
// so the page reaches its full length before anyone scrolls.
const sections = import('../components/landing/LandingSections')
const LandingSections = lazy(() => sections)

/**
 * Scrolls to the element named by the URL hash. In-page links go through the
 * router (so they respect the deployed base path), which does not scroll by
 * itself; the target may also live in a lazy chunk that has not rendered yet.
 */
function useHashScroll(): void {
  const { hash, key } = useLocation()
  useEffect(() => {
    if (!hash) return
    const id = decodeURIComponent(hash.slice(1))
    const reduced =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let attempts = 0
    let timer = 0
    const tryScroll = (): void => {
      const target = document.getElementById(id)
      if (target) {
        target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
        return
      }
      if (++attempts < 40) timer = window.setTimeout(tryScroll, 75)
    }
    tryScroll()
    return () => window.clearTimeout(timer)
  }, [hash, key])
}

export function PublicLayout() {
  useHashScroll()

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#080C14] text-white antialiased selection:bg-brand-500/30 selection:text-white">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-zinc-900"
      >
        Skip to content
      </a>

      <LandingNavbar />

      <main id="main-content" tabIndex={-1} className="w-full flex-1 scroll-mt-16 outline-none">
        <Outlet />
      </main>

      <LandingFooter />
    </div>
  )
}

export function LandingPageContent() {
  return (
    <StoryScene>
      <HeroSection />
      <Suspense fallback={<div className="min-h-[1000vh]" aria-hidden="true" />}>
        <LandingSections />
      </Suspense>
    </StoryScene>
  )
}

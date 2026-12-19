import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, Menu, X } from 'lucide-react'
import { BrandLogo } from '../ui/BrandLogo'
import { useAuth } from '../../context/AuthContext'
import { isSupabaseConfigured } from '../../services/supabaseClient'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, DEMO_PROJECT_PATH, ESTIMATOR_PATH } from './ui'

const SECTION_LINKS = [
  { hash: '#features', label: 'Features' },
  { hash: '#plan-takeoff', label: 'Plan Takeoff' },
  { hash: '#cut-list', label: 'Cut List' },
  { hash: '#how-it-works', label: 'How it works' },
]

const DESKTOP_LINK =
  'inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-zinc-300 transition-colors hover:bg-white/5 hover:text-white'
const MOBILE_LINK =
  'flex min-h-12 items-center rounded-xl px-4 text-base font-medium text-zinc-100 transition-colors hover:bg-white/5'
const COMPACT = '!min-h-11 !px-4 !text-sm'
const TEXT_BUTTON =
  'inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/5 hover:text-white'

const FOCUSABLE = 'a[href], button:not([disabled])'

export function LandingNavbar() {
  const { user, openAuthModal, signOut } = useAuth()
  const location = useLocation()
  // Account controls only exist when cloud sync is genuinely configured.
  const cloud = isSupabaseConfigured()
  // The menu is open only for the location it was opened on, so any navigation
  // (route or in-page anchor) closes it.
  const [openAt, setOpenAt] = useState<string | null>(null)
  const open = openAt === location.key
  const [scrolled, setScrolled] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const close = useCallback((returnFocus = false) => {
    setOpenAt(null)
    if (returnFocus) toggleRef.current?.focus()
  }, [])

  useEffect(() => {
    const onScroll = (): void => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // While open: lock page scroll, make the rest of the page inert, trap focus, close on Escape.
  useEffect(() => {
    if (!open) return
    const header = headerRef.current
    if (!header) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const siblings = Array.from(header.parentElement?.children ?? []).filter(
      (el): el is HTMLElement => el !== header && el instanceof HTMLElement && !el.hasAttribute('inert'),
    )
    siblings.forEach((el) => el.setAttribute('inert', ''))

    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close(true)
        return
      }
      if (event.key !== 'Tab') return
      const items = Array.from(header.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.getClientRects().length > 0,
      )
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !header.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !header.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)

    // The menu only exists below the desktop breakpoint.
    const desktop = window.matchMedia('(min-width: 1024px)')
    const onDesktop = (): void => {
      if (desktop.matches) setOpenAt(null)
    }
    desktop.addEventListener('change', onDesktop)

    return () => {
      document.body.style.overflow = previousOverflow
      siblings.forEach((el) => el.removeAttribute('inert'))
      document.removeEventListener('keydown', onKeyDown)
      desktop.removeEventListener('change', onDesktop)
    }
  }, [open, close])

  const primaryLabel = cloud ? 'Start an estimate' : 'Open the estimator'

  return (
    <header
      ref={headerRef}
      className={`sticky top-0 z-50 h-16 w-full border-b transition-colors duration-200 ${
        scrolled || open ? 'border-white/10 bg-[#080C14]' : 'border-transparent bg-[#080C14]/85 backdrop-blur-md'
      }`}
    >
      <div className="mx-auto flex h-full w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <div className="flex [&>a]:min-h-11">
          <BrandLogo to="/" theme="dark" size="md" showSubtitle={false} />
        </div>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {SECTION_LINKS.map((item) => (
            <Link key={item.hash} to={{ pathname: '/', hash: item.hash }} className={DESKTOP_LINK}>
              {item.label}
            </Link>
          ))}
          <Link to={DEMO_PROJECT_PATH} className={DESKTOP_LINK}>
            Demo project
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {cloud && (
            <div className="hidden items-center gap-1 lg:flex">
              {user ? (
                <>
                  <Link to="/dashboard" className={DESKTOP_LINK}>
                    Dashboard
                  </Link>
                  <button type="button" onClick={() => void signOut()} className={TEXT_BUTTON}>
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => openAuthModal('signin')} className={TEXT_BUTTON}>
                    Sign in
                  </button>
                  <div className="hidden xl:block">
                    <button
                      type="button"
                      onClick={() => openAuthModal('signup')}
                      className={`${BUTTON_SECONDARY} ${COMPACT} cursor-pointer`}
                    >
                      Create account
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="hidden sm:block">
            <Link to={ESTIMATOR_PATH} className={`${BUTTON_PRIMARY} ${COMPACT}`}>
              {primaryLabel}
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          <button
            ref={toggleRef}
            type="button"
            onClick={() => setOpenAt(open ? null : location.key)}
            className="-mr-2 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-zinc-200 transition-colors hover:bg-white/5 hover:text-white lg:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="landing-menu"
          >
            {open ? <X className="h-6 w-6" aria-hidden="true" /> : <Menu className="h-6 w-6" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <div
          ref={panelRef}
          id="landing-menu"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          className="fixed inset-x-0 bottom-0 top-16 overflow-y-auto overscroll-contain border-t border-white/10 bg-[#080C14] lg:hidden"
        >
          <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-5 pb-8 pt-4 sm:px-8">
            <nav aria-label="Main">
              <ul className="space-y-1">
                {SECTION_LINKS.map((item) => (
                  <li key={item.hash}>
                    <Link to={{ pathname: '/', hash: item.hash }} onClick={() => close()} className={MOBILE_LINK}>
                      {item.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link to={{ pathname: '/', hash: '#scope' }} onClick={() => close()} className={MOBILE_LINK}>
                    Scope and limits
                  </Link>
                </li>
              </ul>
            </nav>

            <div className="mt-6 flex flex-col gap-3 border-t border-white/10 pt-6">
              <Link to={ESTIMATOR_PATH} onClick={() => close()} className={`${BUTTON_PRIMARY} w-full`}>
                {primaryLabel}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <Link to={DEMO_PROJECT_PATH} onClick={() => close()} className={`${BUTTON_SECONDARY} w-full`}>
                Open the demo project
              </Link>

              {cloud &&
                (user ? (
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    <Link to="/dashboard" onClick={() => close()} className={`${BUTTON_SECONDARY} w-full`}>
                      Dashboard
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        close()
                        void signOut()
                      }}
                      className={`${BUTTON_SECONDARY} w-full cursor-pointer`}
                    >
                      Sign out
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        close()
                        openAuthModal('signin')
                      }}
                      className={`${BUTTON_SECONDARY} w-full cursor-pointer`}
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        close()
                        openAuthModal('signup')
                      }}
                      className={`${BUTTON_SECONDARY} w-full cursor-pointer`}
                    >
                      Create account
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </header>
  )
}

import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { assetUrl } from '../../utils/assetUrl'
import type { BuildStoryScene } from '../houseModel/story/BuildStoryScene'
import {
  BUILD_STAGES,
  SECTION_TIMING,
  damp,
  normalizeAnchors,
  remapProgress,
  scrollProgress,
  stageAt,
  type ProgressAnchor,
} from '../houseModel/story/timeline'

// three.js and the scene code are fetched right after the first paint, never before it.
const BuildStoryCanvas = lazy(() => import('../houseModel/story/BuildStoryCanvas'))

/** Responsiveness of the scroll smoothing (higher = tighter). */
const SMOOTHING = 10
/** Section each rail tick jumps to, by build stage. */
const STAGE_SECTIONS = ['top', 'plan-takeoff', 'material-takeoff', 'cut-list', 'model-3d', 'get-started']

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false,
  )
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(query)
    const onChange = (): void => setMatches(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}

/** Turns true shortly after the first paint, once the browser has a quiet moment. */
function useAfterFirstPaint(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let idle = 0
    const timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        idle = window.requestIdleCallback(() => setReady(true), { timeout: 600 })
      } else setReady(true)
    }, 60)
    return () => {
      window.clearTimeout(timer)
      if (idle) window.cancelIdleCallback(idle)
    }
  }, [])
  return ready
}

/**
 * The landing page's background: the procedural log house, fixed behind the content and
 * built by the page's own scroll position. A still of the opening frame is painted first
 * and the live scene fades in over it; with reduced motion or without WebGL the page
 * keeps a still of the finished house instead.
 */
export function StoryScene({ children }: { children: ReactNode }) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const smallScreen = useMediaQuery('(max-width: 767px)')
  const afterPaint = useAfterFirstPaint()
  const [unavailable, setUnavailable] = useState(false)
  const [canvasReady, setCanvasReady] = useState(false)

  const wrapperRef = useRef<HTMLDivElement>(null)
  const tickRefs = useRef<(HTMLButtonElement | null)[]>([])
  const railFillRef = useRef<HTMLSpanElement>(null)
  const sceneRef = useRef<BuildStoryScene | null>(null)
  const kickRef = useRef<() => void>(() => {})

  const still = reducedMotion || unavailable

  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    // Where the page is, where the picture is heading, and how pages map to the build.
    const state = { target: 0, smooth: 0, raf: 0, last: 0, dirty: true, stage: -1 }
    let anchors: ProgressAnchor[] = normalizeAnchors([])
    let wrapperTop = 0
    let wrapperHeight = 0

    const draw = (arrived: boolean): void => {
      const p = remapProgress(state.smooth, anchors)
      if (railFillRef.current) railFillRef.current.style.transform = `scaleY(${p.toFixed(4)})`
      const index = stageAt(p).index
      if (index !== state.stage) {
        state.stage = index
        tickRefs.current.forEach((tick, i) => {
          if (!tick) return
          if (i === index) tick.setAttribute('aria-current', 'step')
          else tick.removeAttribute('aria-current')
          tick.dataset.reached = i <= index ? 'true' : 'false'
        })
      }
      sceneRef.current?.render(p, { settle: arrived })
    }
    const tick = (now: number): void => {
      state.raf = 0
      const dt = Math.min(0.1, (now - state.last) / 1000)
      state.last = now
      const previous = state.smooth
      state.smooth = damp(previous, state.target, SMOOTHING, dt)
      const arrived = state.smooth === state.target
      if (state.smooth !== previous || state.dirty) {
        state.dirty = false
        draw(arrived)
      }
      // render on demand: the loop stops as soon as the picture has caught up
      if (!arrived) state.raf = requestAnimationFrame(tick)
    }
    const kick = (): void => {
      if (state.raf) return
      state.last = performance.now()
      state.raf = requestAnimationFrame(tick)
    }
    kickRef.current = () => {
      state.dirty = true
      kick()
    }

    // Positions are measured here only (start, resize, content arriving), so a scroll
    // event costs one subtraction and never forces a layout.
    const measure = (): void => {
      const rect = wrapper.getBoundingClientRect()
      const viewport = window.innerHeight
      wrapperTop = rect.top + window.scrollY
      wrapperHeight = rect.height
      const travel = wrapperHeight - viewport
      const found: ProgressAnchor[] = []
      for (const { id, edge, scene } of SECTION_TIMING) {
        const el = document.getElementById(id)
        if (!el || travel <= 0) continue
        const r = el.getBoundingClientRect()
        const point = r.top - rect.top + (edge === 'end' ? r.height : r.height / 2)
        found.push({ page: (point - viewport / 2) / travel, scene })
      }
      anchors = normalizeAnchors(found)
    }
    const readScroll = (): void => {
      state.target = scrollProgress(wrapperTop - window.scrollY, wrapperHeight, window.innerHeight)
      if (state.target !== state.smooth) kick()
    }
    const onResize = (): void => {
      measure()
      state.dirty = true
      readScroll()
      kick()
    }
    measure()
    readScroll()
    // start where the page already is, e.g. after a reload half-way down
    state.smooth = state.target
    kick()

    const observer = new ResizeObserver(onResize)
    observer.observe(wrapper)
    window.addEventListener('scroll', readScroll, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', readScroll)
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(state.raf)
      kickRef.current = () => {}
    }
  }, [])

  // The still that index.html paints behind the empty page has done its job.
  useEffect(() => {
    document.documentElement.classList.remove('landing-boot')
  }, [])

  const jumpTo = useCallback(
    (id: string): void => {
      document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
    },
    [reducedMotion],
  )

  const poster = still ? 'finished' : 'opening'
  return (
    // pulled up under the transparent navbar
    <div ref={wrapperRef} className="relative -mt-16 bg-[#151c22]">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="sticky top-0 h-lvh w-full overflow-hidden">
          <picture>
            <source media="(max-aspect-ratio: 1/1)" srcSet={assetUrl(`/story/${poster}-portrait.webp`)} />
            <img
              src={assetUrl(`/story/${poster}.webp`)}
              alt=""
              width={1600}
              height={900}
              fetchPriority="high"
              className="absolute inset-0 h-full w-full object-cover"
            />
          </picture>
          {afterPaint && !still && (
            <div
              className="absolute inset-0 transition-opacity duration-500"
              style={{ opacity: canvasReady ? 1 : 0 }}
            >
              <Suspense fallback={null}>
                <BuildStoryCanvas
                  forceLow={smallScreen}
                  onReady={(scene) => {
                    sceneRef.current = scene
                    kickRef.current()
                    setCanvasReady(true)
                  }}
                  onGone={() => {
                    sceneRef.current = null
                    setCanvasReady(false)
                  }}
                  onResize={() => kickRef.current()}
                  onUnavailable={() => setUnavailable(true)}
                />
              </Suspense>
            </div>
          )}
          {/* Keeps text on the left readable over any frame, and the navbar over the sky */}
          <div className="absolute inset-0 hidden bg-linear-to-r from-[#05080D]/85 via-[#05080D]/65 via-42% to-transparent to-72% lg:block" />
          <div className="absolute inset-x-0 top-0 h-72 bg-linear-to-b from-[#05080D]/65 via-[#05080D]/25 via-40% to-transparent" />
        </div>
      </div>

      {/* Progress rail: every tick jumps to the section shown with that build stage */}
      <div className="pointer-events-none absolute inset-0 z-20 hidden lg:block">
        <nav aria-label="Page sections" className="sticky top-0 flex h-svh items-center justify-end pr-5">
          <div className="pointer-events-auto relative flex h-72 flex-col items-center justify-between">
            <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-white/25" aria-hidden="true" />
            <span
              ref={railFillRef}
              className="absolute left-1/2 top-0 h-full w-px origin-top -translate-x-1/2 bg-amber-200"
              style={{ transform: 'scaleY(0)' }}
              aria-hidden="true"
            />
            {BUILD_STAGES.map((stage, i) => (
              <button
                key={stage.id}
                type="button"
                ref={(el) => {
                  tickRefs.current[i] = el
                }}
                onClick={() => jumpTo(STAGE_SECTIONS[i])}
                aria-label={`Go to stage ${i + 1}: ${stage.label}`}
                className="group relative grid h-11 w-11 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                <span className="block h-2 w-2 rounded-full border border-white/70 bg-[#0b0f16] group-data-[reached=true]:border-amber-200 group-data-[reached=true]:bg-amber-200 group-aria-[current=step]:h-3 group-aria-[current=step]:w-3" />
                <span className="pointer-events-none absolute right-10 whitespace-nowrap text-xs font-medium uppercase tracking-[0.18em] text-white opacity-0 [text-shadow:0_1px_6px_rgba(0,0,0,0.8)] group-hover:opacity-100 group-focus-visible:opacity-100 group-aria-[current=step]:opacity-90">
                  {stage.label}
                </span>
              </button>
            ))}
          </div>
        </nav>
      </div>

      <div className="relative z-10">{children}</div>
    </div>
  )
}

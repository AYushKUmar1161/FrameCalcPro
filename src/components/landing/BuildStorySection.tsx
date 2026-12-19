import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Box } from 'lucide-react'
import { DEMO_PROJECT_PATH, ESTIMATOR_PATH } from './ui'
import type { BuildStoryScene } from '../houseModel/story/BuildStoryScene'
import {
  BUILD_STAGES,
  STAGE_COUNT,
  damp,
  scrollProgress,
  stageAnchorProgress,
  stageAt,
  stageTextOpacity,
} from '../houseModel/story/timeline'

// three.js and the scene code are only fetched when the section nears the viewport.
const BuildStoryCanvas = lazy(() => import('../houseModel/story/BuildStoryCanvas'))

const MODEL_PATH = `${DEMO_PROJECT_PATH}/house-model`
/** Responsiveness of the scroll smoothing (higher = tighter). */
const SMOOTHING = 10
/** Static frame used when motion is reduced: finished house, hero camera, golden light. */
const STATIC_FRAME = { build: 1, camera: 1, light: 0.82 }

const pad2 = (n: number): string => String(n).padStart(2, '0')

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

/**
 * True while the observed element is near the viewport, and only once the visitor has
 * started scrolling: a section sitting just below the fold must not make the first
 * page load heavier.
 */
function useNearViewport(ref: React.RefObject<HTMLElement | null>, loadMargin: string, keepMargin: string): boolean {
  const [near, setNear] = useState(false)
  const [scrolled, setScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > 0)
  useEffect(() => {
    if (scrolled) return
    const onScroll = (): void => {
      if (window.scrollY > 0) setScrolled(true)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [scrolled])
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const load = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true)
      },
      { rootMargin: loadMargin },
    )
    const keep = new IntersectionObserver(
      (entries) => {
        if (entries.every((e) => !e.isIntersecting)) setNear(false)
      },
      { rootMargin: keepMargin },
    )
    load.observe(el)
    keep.observe(el)
    return () => {
      load.disconnect()
      keep.disconnect()
    }
  }, [ref, loadMargin, keepMargin])
  return near && scrolled
}

function StoryActions({ onFocus }: { onFocus?: () => void }) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <Link
        to={ESTIMATOR_PATH}
        onFocus={onFocus}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-zinc-900 transition-colors hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
      >
        Start an estimate
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <Link
        to={MODEL_PATH}
        onFocus={onFocus}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/40 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
      >
        <Box className="h-4 w-4" aria-hidden="true" />
        Explore the 3D model
      </Link>
    </div>
  )
}

/** Stacked, motion-free version: used for reduced motion and when WebGL is unavailable. */
function StaticBuildStory({ showRender, forceLow, onUnavailable }: { showRender: boolean; forceLow: boolean; onUnavailable: () => void }) {
  const ref = useRef<HTMLElement>(null)
  const sceneRef = useRef<BuildStoryScene | null>(null)
  const near = useNearViewport(ref, '50% 0px', '200% 0px')
  const draw = useCallback(() => {
    sceneRef.current?.render(STATIC_FRAME.build, { camera: STATIC_FRAME.camera, light: STATIC_FRAME.light, settle: true })
  }, [])

  return (
    <section ref={ref} id="build-story" aria-labelledby="build-story-heading" className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8">
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-amber-200/90">From clearing to cabin</p>
      <h2 id="build-story-heading" className="mt-3 text-balance text-[clamp(1.75rem,1.2rem+2.2vw,2.75rem)] font-bold leading-[1.12] tracking-tight text-white">
        Six stages of a build, <em className="font-normal text-amber-100/90">and where the estimate fits.</em>
      </h2>

      {showRender && (
        <div
          className="relative mt-8 aspect-[16/10] w-full overflow-hidden rounded-2xl sm:aspect-[16/8]"
          style={{ background: 'linear-gradient(180deg, #2a3442 0%, #6d6a66 55%, #26301f 100%)' }}
        >
          {near && (
            <Suspense fallback={null}>
              <BuildStoryCanvas
                forceLow={forceLow}
                onReady={(scene) => {
                  sceneRef.current = scene
                  draw()
                }}
                onGone={() => {
                  sceneRef.current = null
                }}
                onResize={draw}
                onUnavailable={onUnavailable}
              />
            </Suspense>
          )}
        </div>
      )}

      <ol className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {BUILD_STAGES.map((stage, i) => (
          <li key={stage.id} className="border-t border-white/15 pt-4">
            <p className="font-mono text-xs tracking-widest text-white/70">
              {pad2(i + 1)} / {pad2(STAGE_COUNT)} · {stage.label}
            </p>
            <h3 className="mt-2 text-2xl font-bold leading-snug tracking-tight text-white">
              {stage.title} <em className="font-normal text-amber-100/90">{stage.accent}</em>
            </h3>
            <p className="mt-2 text-base leading-relaxed text-white/80">{stage.caption}</p>
          </li>
        ))}
      </ol>
      <StoryActions />
    </section>
  )
}

/**
 * Scroll-driven "watch the house get built" section. A tall wrapper pins a full-screen
 * stage; native scroll progress through the wrapper drives the construction, camera,
 * light and text. Falls back to a static stacked layout for reduced motion or no WebGL.
 */
export function BuildStorySection() {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const smallScreen = useMediaQuery('(max-width: 767px)')
  const [unavailable, setUnavailable] = useState(false)
  const [canvasReady, setCanvasReady] = useState(false)

  const wrapperRef = useRef<HTMLElement>(null)
  const stageRefs = useRef<(HTMLLIElement | null)[]>([])
  const tickRefs = useRef<(HTMLButtonElement | null)[]>([])
  const railFillRef = useRef<HTMLSpanElement>(null)
  const counterRef = useRef<HTMLSpanElement>(null)
  const sceneRef = useRef<BuildStoryScene | null>(null)
  const loop = useRef({ target: 0, smooth: 0, raf: 0, last: 0, dirty: true, activeIndex: -1 })
  const kickRef = useRef<() => void>(() => {})

  const staticMode = reducedMotion || unavailable
  const near = useNearViewport(wrapperRef, '60% 0px', '200% 0px')

  useEffect(() => {
    if (staticMode) return
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const state = loop.current

    // Overlay crossfade: styles are written straight to the DOM, never through React state.
    const applyOverlay = (p: number): void => {
      for (let i = 0; i < STAGE_COUNT; i++) {
        const el = stageRefs.current[i]
        if (!el) continue
        const o = stageTextOpacity(i, p)
        el.style.opacity = o.toFixed(3)
        el.style.transform = `translate3d(0, ${((1 - o) * 14).toFixed(1)}px, 0)`
        el.style.pointerEvents = o > 0.5 ? 'auto' : 'none'
      }
      if (railFillRef.current) railFillRef.current.style.transform = `scaleY(${p.toFixed(4)})`
      const index = stageAt(p).index
      if (index !== state.activeIndex) {
        state.activeIndex = index
        tickRefs.current.forEach((tick, i) => {
          if (!tick) return
          if (i === index) tick.setAttribute('aria-current', 'step')
          else tick.removeAttribute('aria-current')
          tick.dataset.reached = i <= index ? 'true' : 'false'
        })
        if (counterRef.current) counterRef.current.textContent = `${pad2(index + 1)} / ${pad2(STAGE_COUNT)}`
        wrapper.dataset.stage = BUILD_STAGES[index].id
      }
    }

    const tick = (now: number): void => {
      state.raf = 0
      const dt = Math.min(0.1, (now - state.last) / 1000)
      state.last = now
      const previous = state.smooth
      state.smooth = damp(previous, state.target, SMOOTHING, dt)
      if (state.smooth !== previous || state.dirty) {
        state.dirty = false
        applyOverlay(state.smooth)
        const scene = sceneRef.current
        if (scene) {
          const arrived = state.smooth === state.target
          const stale = scene.render(state.smooth, { settle: arrived })
          // never leave a resting frame lit by an out-of-date sky
          if (stale && arrived) scene.render(state.smooth, { settle: true })
        }
      }
      // render on demand: the loop stops as soon as the smoothed progress has arrived
      if (state.smooth !== state.target) state.raf = requestAnimationFrame(tick)
      else {
        // diagnostics are written once the scroll rests, never per frame
        wrapper.dataset.progress = state.smooth.toFixed(4)
        if (sceneRef.current) wrapper.dataset.frameMs = sceneRef.current.stats.lastFrameMs.toFixed(1)
      }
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

    // The wrapper's place in the document is measured once (and again on resize), so a
    // scroll event costs one subtraction instead of a forced layout.
    let wrapperTop = 0
    let wrapperHeight = 0
    const measure = (): void => {
      const rect = wrapper.getBoundingClientRect()
      wrapperTop = rect.top + window.scrollY
      wrapperHeight = rect.height
    }
    const readScroll = (): void => {
      state.target = scrollProgress(wrapperTop - window.scrollY, wrapperHeight, window.innerHeight)
      if (state.target !== state.smooth) kick()
    }
    const onResize = (): void => {
      measure()
      readScroll()
    }
    measure()
    const sizeObserver = new ResizeObserver(onResize)
    sizeObserver.observe(document.body)

    // start where the page already is (e.g. after a reload half-way down)
    const rect = wrapper.getBoundingClientRect()
    state.target = scrollProgress(rect.top, rect.height, window.innerHeight)
    state.smooth = state.target
    state.activeIndex = -1
    state.dirty = true
    kick()

    window.addEventListener('scroll', readScroll, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    return () => {
      sizeObserver.disconnect()
      window.removeEventListener('scroll', readScroll)
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(state.raf)
      state.raf = 0
      kickRef.current = () => {}
    }
  }, [staticMode])

  const scrollToProgress = useCallback(
    (p: number, instant = false) => {
      const wrapper = wrapperRef.current
      if (!wrapper) return
      const rect = wrapper.getBoundingClientRect()
      const top = window.scrollY + rect.top + p * (rect.height - window.innerHeight)
      window.scrollTo({ top, behavior: instant ? 'instant' : 'smooth' })
    },
    [],
  )

  const skip = useCallback(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const rect = wrapper.getBoundingClientRect()
    window.scrollTo({ top: window.scrollY + rect.bottom, behavior: 'instant' })
  }, [])

  if (staticMode) {
    return <StaticBuildStory showRender={!unavailable} forceLow={smallScreen} onUnavailable={() => setUnavailable(true)} />
  }

  return (
    <section
      ref={wrapperRef}
      id="build-story"
      aria-labelledby="build-story-heading"
      className="relative h-[460vh] w-full bg-[#0b0f16] md:h-[660vh]"
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden">
        {/* Dawn-toned placeholder shown until the scene is ready */}
        <div
          className="absolute inset-0"
          aria-hidden="true"
          style={{ background: 'linear-gradient(180deg, #27303d 0%, #5c5a5b 46%, #8a7a68 58%, #2a3122 78%, #10140f 100%)' }}
        />
        <div
          className="absolute inset-0 transition-opacity duration-700"
          style={{ opacity: canvasReady ? 1 : 0 }}
          aria-hidden="true"
        >
          {near && (
            <Suspense fallback={null}>
              <BuildStoryCanvas
                forceLow={smallScreen}
                onReady={(scene) => {
                  sceneRef.current = scene
                  setCanvasReady(true)
                  kickRef.current()
                }}
                onGone={() => {
                  sceneRef.current = null
                  setCanvasReady(false)
                }}
                onResize={() => kickRef.current()}
                onUnavailable={() => setUnavailable(true)}
              />
            </Suspense>
          )}
        </div>

        {/* Soft scrims keep the text legible over any frame */}
        <div
          className="pointer-events-none absolute inset-0"
          aria-hidden="true"
          style={{
            background:
              'radial-gradient(120% 90% at 0% 100%, rgba(4,7,12,0.82) 0%, rgba(4,7,12,0.5) 30%, rgba(4,7,12,0) 62%), linear-gradient(180deg, rgba(4,7,12,0.45) 0%, rgba(4,7,12,0) 22%)',
          }}
        />

        <h2 id="build-story-heading" className="sr-only">
          Watch a log house come together, stage by stage
        </h2>

        <button
          type="button"
          onClick={skip}
          className="absolute right-4 top-20 z-10 inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-white/30 bg-black/40 px-4 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 sm:right-8 sm:top-24"
        >
          Skip the build story
        </button>

        {/* Stage text: all six are real DOM text in reading order, crossfaded visually */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[100svh]">
          <p className="absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-5 font-mono text-xs tracking-[0.22em] text-white/75 sm:bottom-10 sm:left-12" aria-hidden="true">
            <span ref={counterRef}>01 / {pad2(STAGE_COUNT)}</span>
          </p>
          <ol className="absolute inset-0">
            {BUILD_STAGES.map((stage, i) => (
              <li
                key={stage.id}
                ref={(el) => {
                  stageRefs.current[i] = el
                }}
                className="absolute bottom-[calc(3.75rem+env(safe-area-inset-bottom))] left-5 right-14 max-w-4xl will-change-[opacity,transform] sm:bottom-20 sm:left-12 sm:right-28"
                style={{ opacity: i === 0 ? 1 : 0, pointerEvents: i === 0 ? 'auto' : 'none' }}
              >
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-200/90">
                  <span className="sr-only">
                    Stage {i + 1} of {STAGE_COUNT}:{' '}
                  </span>
                  {stage.label}
                </p>
                <h3
                  className="mt-3 text-[clamp(1.875rem,1.1rem+3.6vw,4rem)] leading-[1.05] tracking-tight text-white"
                  style={{ textShadow: '0 2px 24px rgba(0,0,0,0.45)' }}
                >
                  <span className="block font-extrabold">{stage.title}</span>
                  <em className="block font-normal text-amber-100/90">{stage.accent}</em>
                </h3>
                <p className="mt-4 max-w-md text-base leading-relaxed text-white/90">{stage.caption}</p>
                {i === STAGE_COUNT - 1 && <StoryActions onFocus={() => scrollToProgress(1, true)} />}
              </li>
            ))}
          </ol>
        </div>

        {/* Progress rail: every tick is a button that scrolls to its stage */}
        <nav
          aria-label="Build stages"
          className="absolute right-1 top-1/2 z-10 -translate-y-1/2 sm:right-5"
        >
          <div className="relative flex h-[42vh] max-h-80 min-h-[17rem] flex-col items-center justify-between">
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
                onClick={() => scrollToProgress(stageAnchorProgress(i))}
                aria-label={`Go to stage ${i + 1}: ${stage.label}`}
                title={stage.label}
                className="group relative grid h-11 w-11 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                <span className="block h-2 w-2 rounded-full border border-white/70 bg-[#0b0f16] transition-all duration-300 group-hover:scale-125 group-data-[reached=true]:border-amber-200 group-data-[reached=true]:bg-amber-200 group-aria-[current=step]:h-3 group-aria-[current=step]:w-3" />
                <span className="pointer-events-none absolute right-10 hidden whitespace-nowrap text-xs font-medium uppercase tracking-[0.18em] text-white/0 transition-colors duration-300 group-hover:text-white/90 group-focus-visible:text-white/90 group-aria-[current=step]:text-white/80 md:block">
                  {stage.label}
                </span>
              </button>
            ))}
          </div>
        </nav>
      </div>
    </section>
  )
}

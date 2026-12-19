import { useEffect, useRef } from 'react'
import { createBuildStoryScene, type BuildStoryScene } from './BuildStoryScene'

export interface BuildStoryCanvasProps {
  /** Called once the scene exists; draw with `scene.render(progress)`. */
  onReady: (scene: BuildStoryScene) => void
  /** Called when the scene has been torn down (unmount or lost context). */
  onGone: () => void
  /** Called when WebGL is unavailable or the context is lost. */
  onUnavailable: () => void
  /** Called after the canvas changed size, so the owner can redraw. */
  onResize: () => void
  forceLow?: boolean
}

/** Desktop page content sits on the left, so the house is framed right of centre there. */
const shiftFor = (width: number, height: number): number => (width >= 1024 && width > height ? 0.17 : 0)

/**
 * Owns the WebGL canvas of the build story. Loaded lazily, so three.js and the scene
 * code stay out of the landing page's initial bundle.
 */
export default function BuildStoryCanvas({ onReady, onGone, onUnavailable, onResize, forceLow }: BuildStoryCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onReady, onGone, onUnavailable, onResize })
  useEffect(() => {
    callbacks.current = { onReady, onGone, onUnavailable, onResize }
  })

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    // A fresh canvas per mount: each mount owns and releases its own GL context.
    const canvas = document.createElement('canvas')
    canvas.className = 'block h-full w-full'
    canvas.setAttribute('aria-hidden', 'true')
    canvas.dataset.testid = 'build-story-canvas'
    host.appendChild(canvas)

    let scene: BuildStoryScene | null = null
    let cancelled = false
    let frame = 0

    const teardown = (): void => {
      if (scene) {
        scene.dispose()
        scene = null
        callbacks.current.onGone()
      }
    }

    // Setup is asynchronous and yields between phases; it starts on the next frame so
    // the placeholder paints first.
    frame = requestAnimationFrame(() => {
      if (cancelled) return
      createBuildStoryScene(canvas, {
        width: host.clientWidth || window.innerWidth,
        height: host.clientHeight || window.innerHeight,
        forceLow,
        shiftFor,
        isCancelled: () => cancelled,
        onContextLost: () => {
          teardown()
          callbacks.current.onUnavailable()
        },
      })
        .then((built) => {
          if (!built) return
          if (cancelled) {
            built.dispose()
            return
          }
          scene = built
          canvas.dataset.quality = built.quality
          canvas.dataset.setupMs = built.stats.setupMs.toFixed(0)
          canvas.dataset.drawCalls = String(built.stats.drawCalls)
          canvas.dataset.phases = JSON.stringify(built.stats.phases)
          const rect = host.getBoundingClientRect()
          if (rect.width > 0 && rect.height > 0) built.resize(rect.width, rect.height)
          callbacks.current.onReady(built)
        })
        .catch(() => {
          if (!cancelled) callbacks.current.onUnavailable()
        })
    })

    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (!rect || !scene || rect.width <= 0 || rect.height <= 0) return
      scene.resize(rect.width, rect.height)
      callbacks.current.onResize()
    })
    observer.observe(host)

    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      teardown()
      canvas.remove()
    }
  }, [forceLow])

  return <div ref={hostRef} className="absolute inset-0" aria-hidden="true" />
}

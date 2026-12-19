import { useCallback, useEffect, useId, useRef, useState } from 'react'
import {
  Box,
  Hand,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize,
  RefreshCw,
  Ruler,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react'
import { createHouseEngine, type HouseEngine } from './houseEngine'
import {
  DEFAULT_HOUSE_LAYERS,
  HOUSE_REFERENCE_VIEWS,
  type CameraPreset,
  type HouseLayers,
  type HouseObjectMetadata,
  type LightingPreset,
  type ReferenceView,
  type RenderMode,
  type RenderQuality,
} from './types'
import { SECTION_RANGES, formatMeasuredDistance, type SectionAxis } from './viewerMath'
import {
  DisplayPanel,
  InspectorBody,
  LayersPanel,
  ReferencePanel,
  ToolsPanel,
  type MeasureState,
} from './ui/ViewerPanels'

export interface House3DViewerProps {
  className?: string
  onSelectObject?: (meta: HouseObjectMetadata | null) => void
  /** Offered as the way out when the 3D view cannot run. */
  onShowReferences?: () => void
}

type PanelId = 'display' | 'layers' | 'tools' | 'reference'
type ViewerStatus = 'loading' | 'ready' | 'unavailable' | 'lost'

const PANELS: { id: PanelId; label: string; icon: typeof Layers }[] = [
  { id: 'display', label: 'Display', icon: SlidersHorizontal },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'reference', label: 'Reference', icon: ImageIcon },
]

const VIEW_PRESETS: [CameraPreset, string][] = [
  ['perspective', '3D'],
  ['front', 'Front'],
  ['rear', 'Rear'],
  ['left', 'Left'],
  ['right', 'Right'],
  ['top', 'Top'],
  ['underneath', 'Under'],
]

const REFERENCE_PRESET: Record<string, CameraPreset> = {
  front: 'front',
  rear: 'rear',
  left: 'left',
  right: 'right',
  top: 'top',
}

const COMPACT_BELOW = 760
/** Below this width the top bar keeps its buttons but drops their text labels. */
const ROOMY_FROM = 1120

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600'

export function House3DViewer({ className = '', onSelectObject, onShowReferences }: House3DViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasHostRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<HouseEngine | null>(null)
  const onSelectRef = useRef(onSelectObject)
  useEffect(() => {
    onSelectRef.current = onSelectObject
  }, [onSelectObject])
  const helpId = useId()

  // Lifecycle
  const [status, setStatus] = useState<ViewerStatus>('loading')
  const [progress, setProgress] = useState({ fraction: 0, label: 'Starting' })
  const [mountKey, setMountKey] = useState(0)
  const [engineReady, setEngineReady] = useState(0)

  // Layout
  const [compact, setCompact] = useState(false)
  const [roomy, setRoomy] = useState(true)
  const [panel, setPanel] = useState<PanelId | null>(null)

  // Scene state
  const [selectedMeta, setSelectedMeta] = useState<HouseObjectMetadata | null>(null)
  const [hoveredName, setHoveredName] = useState<string | null>(null)
  const [renderMode, setRenderMode] = useState<RenderMode>('realistic')
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('daylight')
  const [landscape, setLandscape] = useState(true)
  const [layers, setLayers] = useState<HouseLayers>(DEFAULT_HOUSE_LAYERS)
  const [quality, setQuality] = useState<RenderQuality | null>(null)
  const [autoRotate, setAutoRotate] = useState(false)
  const [isExploded, setIsExploded] = useState(false)
  const [explodedFactor, setExplodedFactor] = useState(0.5)
  const [sectionAxis, setSectionAxis] = useState<SectionAxis>('off')
  const [sectionOffset, setSectionOffset] = useState(0)
  const [activeCameraPreset, setActiveCameraPreset] = useState<CameraPreset | null>('perspective')
  const [selectedReference, setSelectedReference] = useState<ReferenceView>(HOUSE_REFERENCE_VIEWS[0])
  const [isSideBySide, setIsSideBySide] = useState(false)
  const [overlayOpacity, setOverlayOpacity] = useState(0)
  const [measure, setMeasure] = useState<MeasureState>({ active: false, points: 0, metres: null })

  // Touch: one finger scrolls the page until the visitor asks to rotate the model
  const [hasTouch] = useState(() => typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
  const [touchUnlocked, setTouchUnlocked] = useState(false)
  const [nudge, setNudge] = useState(false)

  // --- Container size -> compact layout -------------------------------------------------
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = (): void => {
      setCompact(el.clientWidth < COMPACT_BELOW)
      setRoomy(el.clientWidth >= ROOMY_FROM)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // --- Engine lifecycle -------------------------------------------------------------------
  useEffect(() => {
    const viewport = canvasHostRef.current
    if (!viewport) return
    let cancelled = false
    let engine: HouseEngine | null = null

    // The canvas is created per mount so each mount owns (and can release) its own GL context.
    const canvas = document.createElement('canvas')
    canvas.className = `block h-full w-full ${focusRing}`
    canvas.dataset.testid = 'house-3d-canvas'
    canvas.tabIndex = 0
    canvas.setAttribute('role', 'application')
    canvas.setAttribute('aria-label', '3D model of the log cabin')
    canvas.setAttribute('aria-describedby', helpId)
    viewport.appendChild(canvas)

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (engine?.handleKey(event.key)) {
        event.preventDefault()
        setActiveCameraPreset(null)
      }
    }
    canvas.addEventListener('keydown', onKeyDown)
    const onUserOrbit = (): void => setActiveCameraPreset(null)
    canvas.addEventListener('wheel', onUserOrbit, { passive: true })

    createHouseEngine(
      canvas,
      viewport,
      {
        onProgress: (fraction, label) => {
          if (!cancelled) setProgress({ fraction, label })
        },
        onHover: (meta) => setHoveredName(meta ? `${meta.name} (${meta.category})` : null),
        onSelect: (meta) => {
          setSelectedMeta(meta)
          if (meta) setPanel(null)
          onSelectRef.current?.(meta)
        },
        onMeasure: (points, metres) => setMeasure((m) => ({ ...m, points, metres })),
        onContextLost: () => {
          if (!cancelled) setStatus('lost')
        },
        onLockedTouch: () => setNudge(true),
      },
      () => cancelled,
    )
      .then((built) => {
        if (!built) return
        if (cancelled) {
          built.dispose()
          return
        }
        engine = built
        engineRef.current = built
        setQuality((q) => q ?? built.defaultQuality)
        setEngineReady((n) => n + 1)
        setStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setStatus('unavailable')
      })

    return () => {
      cancelled = true
      canvas.removeEventListener('keydown', onKeyDown)
      canvas.removeEventListener('wheel', onUserOrbit)
      if (engine) engine.dispose()
      if (engineRef.current === engine) engineRef.current = null
      canvas.remove()
    }
  }, [mountKey, helpId])

  // --- Push state into the engine ---------------------------------------------------------
  useEffect(() => {
    if (!quality) return
    engineRef.current?.applySettings({ renderMode, lighting: lightingPreset, landscape, quality })
  }, [renderMode, lightingPreset, landscape, quality, engineReady])

  useEffect(() => {
    engineRef.current?.setLayers(layers)
  }, [layers, engineReady])

  useEffect(() => {
    engineRef.current?.setExplode(isExploded ? explodedFactor : 0)
  }, [isExploded, explodedFactor, engineReady])

  useEffect(() => {
    engineRef.current?.setSection(sectionAxis, sectionOffset)
  }, [sectionAxis, sectionOffset, engineReady])

  useEffect(() => {
    engineRef.current?.setAutoRotate(autoRotate)
  }, [autoRotate, engineReady])

  useEffect(() => {
    engineRef.current?.setMeasuring(measure.active)
  }, [measure.active, engineReady])

  useEffect(() => {
    engineRef.current?.setTouchLocked(hasTouch && !touchUnlocked)
  }, [hasTouch, touchUnlocked, engineReady])

  // Touch navigation locks itself again once the viewer has been scrolled away
  useEffect(() => {
    const el = containerRef.current
    if (!el || !touchUnlocked || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      if (entries.every((e) => !e.isIntersecting)) setTouchUnlocked(false)
    })
    io.observe(el)
    return () => io.disconnect()
  }, [touchUnlocked])

  useEffect(() => {
    if (!nudge) return
    const t = window.setTimeout(() => setNudge(false), 1600)
    return () => window.clearTimeout(t)
  }, [nudge])

  // Escape closes the open sheet or the inspector
  useEffect(() => {
    if (!panel && !selectedMeta) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (panel) setPanel(null)
      else {
        engineRef.current?.select(null)
        setSelectedMeta(null)
        onSelectRef.current?.(null)
      }
    }
    const el = containerRef.current
    el?.addEventListener('keydown', onKey)
    return () => el?.removeEventListener('keydown', onKey)
  }, [panel, selectedMeta])

  const setCameraPreset = useCallback((preset: CameraPreset) => {
    engineRef.current?.setCameraPreset(preset)
    setActiveCameraPreset(preset === 'fit' ? null : preset)
  }, [])

  const clearSelection = useCallback(() => {
    engineRef.current?.select(null)
    setSelectedMeta(null)
    onSelectRef.current?.(null)
  }, [])

  const togglePanel = (id: PanelId): void => {
    setPanel((current) => (current === id ? null : id))
    if (selectedMeta && compact) clearSelection()
  }

  const chooseSectionAxis = (axis: SectionAxis): void => {
    setSectionAxis(axis)
    if (axis !== 'off') setSectionOffset(SECTION_RANGES[axis].initial)
  }

  const chooseReference = (rv: ReferenceView): void => {
    setSelectedReference(rv)
    const preset = REFERENCE_PRESET[rv.id]
    if (preset) setCameraPreset(preset)
  }

  /** Throws the current GL context away and builds the viewer again. */
  const reload = (): void => {
    setSelectedMeta(null)
    setHoveredName(null)
    setPanel(null)
    setMeasure({ active: false, points: 0, metres: null })
    setProgress({ fraction: 0, label: 'Starting' })
    setStatus('loading')
    setMountKey((k) => k + 1)
  }

  const toggleMeasure = (): void => setMeasure((m) => ({ active: !m.active, points: 0, metres: null }))

  const ready = status === 'ready'
  const touchLocked = hasTouch && !touchUnlocked
  const activePanel = PANELS.find((p) => p.id === panel) ?? null

  const panelBody =
    panel === 'display' ? (
      <DisplayPanel
        renderMode={renderMode}
        onRenderMode={setRenderMode}
        lighting={lightingPreset}
        onLighting={setLightingPreset}
        landscape={landscape}
        onLandscape={setLandscape}
        quality={quality ?? 'low'}
        onQuality={setQuality}
        autoRotate={autoRotate}
        onAutoRotate={setAutoRotate}
      />
    ) : panel === 'layers' ? (
      <LayersPanel layers={layers} onChange={setLayers} />
    ) : panel === 'tools' ? (
      <ToolsPanel
        measure={measure}
        onToggleMeasure={toggleMeasure}
        onClearMeasure={() => engineRef.current?.clearMeasurement()}
        sectionAxis={sectionAxis}
        onSectionAxis={chooseSectionAxis}
        sectionOffset={sectionOffset}
        onSectionOffset={setSectionOffset}
        exploded={isExploded}
        onExploded={setIsExploded}
        explodeFactor={explodedFactor}
        onExplodeFactor={setExplodedFactor}
      />
    ) : panel === 'reference' ? (
      <ReferencePanel
        selected={selectedReference}
        onSelect={chooseReference}
        overlayOpacity={overlayOpacity}
        onOverlayOpacity={setOverlayOpacity}
        sideBySide={isSideBySide}
        onSideBySide={setIsSideBySide}
      />
    ) : null

  const sheetTitle = activePanel ? activePanel.label : selectedMeta ? selectedMeta.name : ''
  const sheetOpen = Boolean(panelBody) || Boolean(selectedMeta)
  const closeSheet = (): void => {
    if (panel) setPanel(null)
    else clearSelection()
  }

  const measureText = !measure.active
    ? null
    : measure.metres !== null
      ? `Distance ${formatMeasuredDistance(measure.metres)}`
      : measure.points === 1
        ? 'Now pick the second point'
        : 'Pick the first point on the model'

  return (
    <div
      ref={containerRef}
      data-compact={compact}
      data-status={status}
      className={`relative flex h-full min-h-[420px] w-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm ${className}`}
    >
      <p id={helpId} className="sr-only">
        Drag to rotate, scroll or pinch to zoom, right-drag or two fingers to pan. With the keyboard, arrow keys rotate and
        plus and minus zoom. Click a part of the house to read about it.
      </p>

      {/* Top bar: views on the left, panels on the right (panels move to the bottom bar on small screens) */}
      <div
        role="toolbar"
        aria-label="Camera views"
        className="flex shrink-0 items-center gap-2 border-b border-zinc-200 bg-white px-2 py-1.5"
      >
        {compact ? (
          <label className="flex min-w-0 items-center gap-2 text-sm font-medium text-zinc-700">
            <span className="shrink-0">View</span>
            <select
              value={activeCameraPreset ?? ''}
              onChange={(e) => {
                if (e.target.value) setCameraPreset(e.target.value as CameraPreset)
              }}
              disabled={!ready}
              className={`h-11 min-w-0 rounded-lg border border-zinc-300 bg-white px-2 text-sm font-semibold text-zinc-900 ${focusRing}`}
            >
              {activeCameraPreset === null && <option value="">Custom</option>}
              {VIEW_PRESETS.map(([preset, label]) => (
                <option key={preset} value={preset}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="flex items-center gap-1" role="group" aria-label="View presets">
            {VIEW_PRESETS.map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                disabled={!ready}
                aria-pressed={activeCameraPreset === preset}
                onClick={() => setCameraPreset(preset)}
                className={`h-10 rounded-lg px-3 text-sm font-semibold transition-colors disabled:opacity-50 ${focusRing} ${
                  activeCameraPreset === preset ? 'bg-brand-700 text-white' : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          disabled={!ready}
          onClick={() => setCameraPreset('fit')}
          className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 md:h-10 ${focusRing}`}
        >
          <Maximize className="h-4 w-4" aria-hidden="true" />
          Fit
        </button>

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            disabled={!ready}
            aria-pressed={measure.active}
            onClick={toggleMeasure}
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors disabled:opacity-50 md:h-10 ${focusRing} ${
              measure.active ? 'bg-amber-600 text-white' : 'border border-zinc-200 text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            <Ruler className="h-4 w-4" aria-hidden="true" />
            <span className={compact || roomy ? '' : 'sr-only'}>Measure</span>
          </button>
          {!compact &&
            PANELS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                disabled={!ready}
                aria-expanded={panel === id}
                aria-controls={`${helpId}-sheet`}
                title={roomy ? undefined : label}
                onClick={() => togglePanel(id)}
                className={`inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors disabled:opacity-50 ${focusRing} ${
                  panel === id ? 'bg-brand-50 text-brand-800 ring-1 ring-brand-200' : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className={roomy ? '' : 'sr-only'}>{label}</span>
              </button>
            ))}
        </div>
      </div>

      {/* Stage: optional reference pane + the 3D viewport */}
      <div className={`relative flex min-h-0 flex-1 bg-zinc-900 ${compact ? 'flex-col' : 'flex-row'}`}>
        {isSideBySide && (
          <div
            className={`relative flex min-h-0 min-w-0 items-center justify-center bg-zinc-950 p-3 ${
              compact ? 'h-[38%] border-b border-zinc-700' : 'w-1/2 border-r border-zinc-700'
            }`}
          >
            <span className="absolute left-3 top-3 z-10 rounded-md bg-black/70 px-2.5 py-1 text-sm font-medium text-white">
              Reference: {selectedReference.title}
            </span>
            <img
              src={selectedReference.imageUrl}
              alt={`Reference image: ${selectedReference.title}`}
              className="max-h-full max-w-full rounded-lg object-contain"
            />
            <button
              type="button"
              onClick={() => setIsSideBySide(false)}
              aria-label="Close the reference image"
              className={`absolute right-2 top-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-black/70 text-white hover:bg-black ${focusRing}`}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="relative min-h-0 min-w-0 flex-1">
          {/* The WebGL canvas is created and inserted here by the viewer effect (React never renders children into it) */}
          <div ref={canvasHostRef} className="absolute inset-0" />

          {overlayOpacity > 0 && ready && (
            <div
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
              style={{ opacity: overlayOpacity }}
            >
              <img src={selectedReference.imageUrl} alt="" className="max-h-[88%] max-w-[88%] object-contain" />
            </div>
          )}

          {/* Read-outs */}
          {ready && (
            <div className="pointer-events-none absolute left-3 top-3 z-20 flex max-w-[calc(100%-1.5rem)] flex-col items-start gap-1.5">
              {measureText && (
                <div
                  role="status"
                  className="rounded-lg bg-zinc-950/85 px-3 py-2 text-sm font-semibold text-amber-200"
                  data-testid="house-measure-readout"
                >
                  {measureText}
                  {measure.metres !== null && <span className="block text-xs font-normal text-zinc-300">Approximate model, not a survey</span>}
                </div>
              )}
              {hoveredName && !measure.active && (
                <div className="rounded-lg bg-zinc-950/85 px-3 py-1.5 text-sm text-white" data-testid="house-hover-readout">
                  {hoveredName}
                </div>
              )}
            </div>
          )}

          {/* Touch: explicit switch between scrolling the page and rotating the model */}
          {ready && hasTouch && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
              <button
                type="button"
                onClick={() => setTouchUnlocked((v) => !v)}
                aria-pressed={touchUnlocked}
                data-testid="house-touch-toggle"
                className={`pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold shadow-lg transition-transform ${focusRing} ${
                  touchLocked ? 'bg-white text-zinc-900' : 'bg-zinc-900 text-white ring-1 ring-white/40'
                } ${nudge ? 'scale-110' : ''}`}
              >
                {touchLocked ? <Hand className="h-4 w-4" aria-hidden="true" /> : <Lock className="h-4 w-4" aria-hidden="true" />}
                {touchLocked ? 'Touch to rotate the model' : 'Done, scroll the page'}
              </button>
            </div>
          )}

          {/* Loading */}
          {status === 'loading' && (
            <div
              role="status"
              aria-live="polite"
              className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-zinc-100 px-6 text-center"
            >
              <Box className="h-8 w-8 text-zinc-400" aria-hidden="true" />
              <p className="text-base font-semibold text-zinc-900">Building the 3D model</p>
              <div
                role="progressbar"
                aria-label="Loading progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress.fraction * 100)}
                className="h-2 w-56 max-w-full overflow-hidden rounded-full bg-zinc-300"
              >
                <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
              </div>
              <p className="text-sm text-zinc-600">
                {progress.label} ({Math.round(progress.fraction * 100)}%)
              </p>
            </div>
          )}

          {/* WebGL unavailable / context lost */}
          {(status === 'unavailable' || status === 'lost') && (
            <div
              role="alert"
              className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-zinc-100 px-6 py-6 text-center"
            >
              <img
                src={HOUSE_REFERENCE_VIEWS[0].imageUrl}
                alt="Front reference image of the cabin"
                className="max-h-[38%] max-w-full rounded-lg object-contain"
              />
              <p className="text-base font-semibold text-zinc-900">
                {status === 'lost' ? 'The 3D view stopped' : 'The 3D view cannot run in this browser'}
              </p>
              <p className="max-w-md text-sm text-zinc-700">
                {status === 'lost'
                  ? 'The graphics driver dropped the 3D context, which can happen when the device is low on memory or wakes from sleep. Reloading the view usually fixes it.'
                  : 'This browser or device did not provide WebGL, which the interactive model needs. Hardware acceleration may be switched off. You can still look at the reference images the model is based on.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={reload}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-800 ${focusRing}`}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {status === 'lost' ? 'Reload the 3D view' : 'Try again'}
                </button>
                {onShowReferences && (
                  <button
                    type="button"
                    onClick={onShowReferences}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 ${focusRing}`}
                  >
                    <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    View the reference images
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Panel / inspector: a bottom sheet on small screens, a side card on wide ones. Never the full canvas. */}
          {ready && sheetOpen && (
            <section
              id={`${helpId}-sheet`}
              aria-label={sheetTitle}
              data-testid="house-sheet"
              className={
                compact
                  ? 'absolute inset-x-0 bottom-0 z-30 flex max-h-[58%] flex-col rounded-t-2xl border-t border-zinc-200 bg-white shadow-[0_-8px_24px_rgba(0,0,0,0.25)]'
                  : `absolute top-3 z-30 flex max-h-[calc(100%-1.5rem)] w-80 max-w-[calc(100%-1.5rem)] flex-col rounded-2xl border border-zinc-200 bg-white shadow-xl ${
                      panelBody ? 'right-3' : 'left-3'
                    }`
              }
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-100 py-1 pl-4 pr-1">
                <div className="min-w-0">
                  {!panelBody && selectedMeta && (
                    <span className="block text-xs font-semibold uppercase tracking-wide text-brand-700">{selectedMeta.category}</span>
                  )}
                  <h3 className="truncate text-sm font-bold text-zinc-900">{sheetTitle}</h3>
                </div>
                <button
                  type="button"
                  onClick={closeSheet}
                  aria-label={`Close ${sheetTitle}`}
                  className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 ${focusRing}`}
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
                {panelBody ?? (selectedMeta && <InspectorBody meta={selectedMeta} />)}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Bottom bar (small screens): grouped controls open as a sheet over the lower part of the canvas */}
      {compact && (
        <div role="toolbar" aria-label="Viewer controls" className="grid shrink-0 grid-cols-4 border-t border-zinc-200 bg-white">
          {PANELS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              disabled={!ready}
              aria-expanded={panel === id}
              aria-controls={`${helpId}-sheet`}
              onClick={() => togglePanel(id)}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-sm font-semibold transition-colors disabled:opacity-50 ${focusRing} ${
                panel === id ? 'bg-brand-50 text-brand-800' : 'text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

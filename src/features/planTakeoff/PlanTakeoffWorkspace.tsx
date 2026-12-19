import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { DragEvent as ReactDragEvent } from 'react'
import { FileUp, ImageOff, LayoutTemplate, Ruler, Scaling, X } from 'lucide-react'
import type { Project } from '../../types/project'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { calculateFramingEstimate } from '../../services/framingCalculator'
import { cn } from '../../lib/cn'
import { generateId } from '../../utils/id'
import { CalibrateModal } from './components/CalibrateModal'
import { PlanCanvas } from './components/PlanCanvas'
import { PlanDropzone } from './components/PlanDropzone'
import {
  TakeoffSidePanel,
  type AppliedInfo,
  type OpeningRow,
  type TakeoffTotals,
  type WallRow,
} from './components/TakeoffSidePanel'
import { SHEET_PEEK_PX, TakeoffSheet } from './components/TakeoffSheet'
import { TakeoffToolbar } from './components/TakeoffToolbar'
import { useMatchMedia } from './hooks/useMatchMedia'
import {
  DEFAULT_WALL_HEIGHT_IN_IMPERIAL,
  DEFAULT_WALL_HEIGHT_IN_METRIC,
  buildNodeMap,
  clearTracing,
  createEmptyDoc,
  deleteOpening,
  deleteWall,
  rescaleDoc,
  setScale,
  splitWallsAtJunctions,
  wallLengthIn,
} from './lib/doc'
import { distance, findClosedLoops } from './lib/geometry'
import {
  canRedo,
  canUndo,
  commit,
  createHistory,
  redo,
  undo,
  type History,
} from './lib/history'
import { formatRealLength } from './lib/lengths'
import { findOpeningIssues } from './lib/openings'
import {
  calibratePixelsPerInch,
  pixelsToInches,
  squarePixelsToSquareInches,
} from './lib/scale'
import { applyTakeoff, type ApplyMode, type ApplySummary } from './lib/toProject'
import type { AppliedLinks, PlanMeta, Point, StoredSession, TakeoffDoc } from './lib/types'
import {
  ACCEPTED_PLAN_TYPES,
  PlanLoadError,
  detectPlanKind,
  loadImagePlan,
  measureBlob,
  openPdfPlan,
  planErrorMessage,
  type LoadedPlan,
  type PdfPlan,
} from './planLoader'
import { renderSamplePlan, samplePlanReferenceLabel } from './samplePlan'
import {
  deletePlanBlob,
  loadPlanBlob,
  loadStoredSession,
  savePlanBlob,
  saveStoredSession,
  type SaveSessionResult,
} from './storage'
import { OPENING_DEFAULTS, TOOLS, isTypingTarget, type Selection, type Tool } from './tools'

type HistoryAction =
  | { type: 'commit'; doc: TakeoffDoc }
  | { type: 'reset'; doc: TakeoffDoc }
  | { type: 'undo' }
  | { type: 'redo' }

function historyReducer(
  state: History<TakeoffDoc>,
  action: HistoryAction,
): History<TakeoffDoc> {
  switch (action.type) {
    case 'commit':
      return commit(state, action.doc)
    case 'reset':
      return createHistory(action.doc)
    case 'undo':
      return undo(state)
    case 'redo':
      return redo(state)
  }
}

/** `missing` = the tracing was restored but its plan image has to be re-opened. */
type PlanStatus = 'none' | 'restoring' | 'ready' | 'missing'

interface PendingPlan {
  loaded: LoadedPlan
  pdf: PdfPlan | null
}

const EMPTY_LINKS: AppliedLinks = { walls: {}, openings: {} }
const PHONE_NOTE_KEY = 'framecalcpro_plan_takeoff_phone_note_dismissed'

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function describeApply(summary: ApplySummary, mode: ApplyMode): string {
  const walls = summary.wallsAdded + summary.wallsUpdated
  const openings = summary.openingsAdded + summary.openingsUpdated
  if (mode === 'replace') {
    return `Replace project walls with ${plural(walls, 'wall')} and ${plural(openings, 'opening')}`
  }
  const updated = summary.wallsUpdated + summary.openingsUpdated
  const added = summary.wallsAdded + summary.openingsAdded
  if (updated === 0) {
    return `Add ${plural(summary.wallsAdded, 'wall')} and ${plural(summary.openingsAdded, 'opening')} to project`
  }
  if (added === 0) {
    return `Update ${plural(summary.wallsUpdated, 'wall')} and ${plural(summary.openingsUpdated, 'opening')} in project`
  }
  return `Add ${plural(summary.wallsAdded, 'wall')} and ${plural(summary.openingsAdded, 'opening')}, update ${plural(updated, 'earlier item')}`
}

function sameAspect(a: { width: number; height: number }, b: { width: number; height: number }) {
  if (!(a.width > 0 && a.height > 0 && b.width > 0 && b.height > 0)) return false
  return Math.abs(a.width / a.height - b.width / b.height) < 0.01
}

export interface PlanTakeoffWorkspaceProps {
  project: Project
  onSaveProject: (project: Project) => void
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void
}

/**
 * The plan takeoff editor for one project. Mount it with `key={project.id}`:
 * its tracing session is loaded from storage once, when it mounts.
 */
export function PlanTakeoffWorkspace({
  project,
  onSaveProject,
  onToast,
}: PlanTakeoffWorkspaceProps) {
  const system = project.measurementSystem
  const projectId = project.id

  const [stored] = useState<StoredSession | null>(() => loadStoredSession(projectId))
  const [history, dispatch] = useReducer(
    historyReducer,
    // Tracings saved before junctions were split are repaired on load, so
    // rooms closed by an interior wall are detected.
    stored?.doc
      ? splitWallsAtJunctions(stored.doc, generateId)
      : createEmptyDoc(
          system === 'imperial' ? DEFAULT_WALL_HEIGHT_IN_IMPERIAL : DEFAULT_WALL_HEIGHT_IN_METRIC,
        ),
    createHistory,
  )
  const doc = history.present

  const [planMeta, setPlanMeta] = useState<PlanMeta | null>(stored?.plan ?? null)
  const [planStatus, setPlanStatus] = useState<PlanStatus>(stored?.plan ? 'restoring' : 'none')
  const [planUrl, setPlanUrl] = useState<string | null>(null)
  const [planVersion, setPlanVersion] = useState(0)
  const [planKept, setPlanKept] = useState(true)
  const [pdfPageCount, setPdfPageCount] = useState<number | null>(null)
  const [links, setLinks] = useState<AppliedLinks>(stored?.links ?? EMPTY_LINKS)
  const [angleSnap, setAngleSnap] = useState(stored?.angleSnap ?? true)
  const [planOpacity, setPlanOpacity] = useState(stored?.planOpacity ?? 1)

  const [tool, setTool] = useState<Tool>(stored?.doc.scale ? 'select' : 'calibrate')
  const [selection, setSelection] = useState<Selection | null>(null)
  const [mode, setMode] = useState<ApplyMode>('append')
  const [applied, setApplied] = useState<AppliedInfo | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [storageIssue, setStorageIssue] = useState<SaveSessionResult>('ok')
  const [dragActive, setDragActive] = useState(false)
  const [calibration, setCalibration] = useState<{ a: Point; b: Point } | null>(null)
  const [pendingPlan, setPendingPlan] = useState<PendingPlan | null>(null)
  const [confirmReplace, setConfirmReplace] = useState(false)
  /** What the calibrate tool's two clicks are for. */
  const [calibrateIntent, setCalibrateIntent] = useState<'set' | 'check'>('set')
  /** Offer to check the scale straight after it was calibrated. */
  const [checkPrompt, setCheckPrompt] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [phoneNoteDismissed, setPhoneNoteDismissed] = useState(() => {
    try {
      return localStorage.getItem(PHONE_NOTE_KEY) === '1'
    } catch {
      return false
    }
  })
  const toolsRef = useRef<HTMLDivElement>(null)

  // Below 1024px the side panel becomes a sheet over the bottom of the canvas.
  const wide = useMatchMedia('(min-width: 1280px)', true)
  const phone = useMatchMedia('(max-width: 479px)')
  const coarse = useMatchMedia('(pointer: coarse)')

  const fileInputRef = useRef<HTMLInputElement>(null)
  const planUrlRef = useRef<string | null>(null)
  const pdfRef = useRef<PdfPlan | null>(null)

  const modalOpen = calibration !== null || pendingPlan !== null || confirmReplace

  const showBlob = (blob: Blob) => {
    if (planUrlRef.current) URL.revokeObjectURL(planUrlRef.current)
    const url = URL.createObjectURL(blob)
    planUrlRef.current = url
    setPlanUrl(url)
  }

  // Restore the plan image for a stored session, then release everything on unmount.
  useEffect(() => {
    let cancelled = false
    const plan = stored?.plan
    if (plan) {
      const restore = async () => {
        try {
          let blob: Blob | null
          if (plan.kind === 'sample') {
            blob = (await renderSamplePlan(system)).blob
          } else {
            blob = await loadPlanBlob(projectId)
            if (blob) {
              const measured = await measureBlob(blob)
              if (measured.width !== plan.width || measured.height !== plan.height) blob = null
            }
          }
          if (cancelled) return
          if (blob) {
            showBlob(blob)
            setPlanStatus('ready')
          } else {
            setPlanStatus('missing')
          }
        } catch {
          if (!cancelled) setPlanStatus('missing')
        }
      }
      void restore()
    }
    return () => {
      cancelled = true
      if (planUrlRef.current) URL.revokeObjectURL(planUrlRef.current)
      planUrlRef.current = null
      pdfRef.current?.destroy()
      pdfRef.current = null
    }
    // Runs once per mount: the workspace is keyed by project id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Persist the session. Saving is cheap (a few KB), so a short debounce is
  // enough; the latest session is also flushed on unmount and page hide.
  const session = useMemo<StoredSession>(
    () => ({ version: 1, doc, plan: planMeta, links, angleSnap, planOpacity }),
    [doc, planMeta, links, angleSnap, planOpacity],
  )
  const sessionRef = useRef(session)
  useEffect(() => {
    sessionRef.current = session
    const handle = window.setTimeout(() => {
      setStorageIssue(saveStoredSession(projectId, session))
    }, 250)
    return () => window.clearTimeout(handle)
  }, [projectId, session])
  useEffect(() => {
    const flush = () => {
      saveStoredSession(projectId, sessionRef.current)
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [projectId])

  // ----- Derived data -----
  const nodes = useMemo(() => buildNodeMap(doc), [doc])
  const openingIssues = useMemo(() => {
    const scale = doc.scale
    if (!scale) return new Map<string, never>()
    return findOpeningIssues(
      doc.walls.map((wall) => ({
        id: wall.id,
        lengthIn: wallLengthIn(nodes, wall, scale),
        heightIn: wall.heightIn,
      })),
      doc.openings.map((o) => ({
        id: o.id,
        wallId: o.wallId,
        t: o.t,
        widthIn: o.widthIn,
        heightIn: o.heightIn,
      })),
    )
  }, [doc, nodes])

  const preview = useMemo(() => {
    let n = 0
    const result = applyTakeoff(project, doc, {
      mode,
      links,
      generateId: () => `plan-takeoff-draft-${++n}`,
    })
    return { estimate: calculateFramingEstimate(result.project), summary: result.summary }
  }, [project, doc, mode, links])

  const wallRows = useMemo<WallRow[]>(() => {
    const skipped = new Map(preview.summary.skippedWalls.map((s) => [s.id, s.reason]))
    return doc.walls.map((wall) => ({
      id: wall.id,
      name: wall.name,
      lengthIn: doc.scale ? wallLengthIn(nodes, wall, doc.scale) : 0,
      heightIn: wall.heightIn,
      typed: wall.lengthOverrideIn !== undefined,
      skipped: skipped.get(wall.id),
    }))
  }, [doc, nodes, preview])

  const openingRows = useMemo<OpeningRow[]>(() => {
    const wallNames = new Map(doc.walls.map((w) => [w.id, w.name]))
    return doc.openings.map((opening) => ({
      id: opening.id,
      kind: opening.kind,
      name: opening.name,
      wallName: wallNames.get(opening.wallId) ?? 'Missing wall',
      widthIn: opening.widthIn,
      heightIn: opening.heightIn,
      issue: openingIssues.get(opening.id),
    }))
  }, [doc, openingIssues])

  const totals = useMemo<TakeoffTotals>(() => {
    const loops = findClosedLoops(doc.nodes, doc.walls)
    const areaPx = loops.reduce((sum, loop) => sum + loop.area, 0)
    return {
      wallLengthIn: wallRows.reduce((sum, row) => sum + row.lengthIn, 0),
      wallCount: doc.walls.length,
      openingCount: doc.openings.length,
      areaSqIn: doc.scale ? squarePixelsToSquareInches(areaPx, doc.scale) : 0,
      loopCount: loops.length,
    }
  }, [doc, wallRows])

  const convertedWalls = preview.summary.wallsAdded + preview.summary.wallsUpdated
  const canApply = doc.scale !== null && convertedWalls > 0

  // ----- Document edits -----
  const commitDoc = (next: TakeoffDoc) => dispatch({ type: 'commit', doc: next })

  const selectTool = (next: Tool) => {
    const definition = TOOLS.find((t) => t.id === next)
    if (definition?.needsScale && !doc.scale) {
      onToast('Set the plan scale first: calibrate from a known dimension.', 'info')
      setCalibrateIntent('set')
      setTool('calibrate')
      return
    }
    if (next === 'calibrate') setCalibrateIntent('set')
    setTool(next)
  }

  const startCheck = () => {
    if (!doc.scale) return
    setCalibrateIntent('check')
    setCheckPrompt(false)
    setSheetOpen(false)
    setSelection(null)
    setTool('calibrate')
  }

  const deleteSelection = () => {
    if (!selection) return
    commitDoc(
      selection.kind === 'wall'
        ? deleteWall(doc, selection.id)
        : deleteOpening(doc, selection.id),
    )
    setSelection(null)
  }

  const keyHandlerRef = useRef((_event: KeyboardEvent) => {})
  useEffect(() => {
    keyHandlerRef.current = (event) => {
      if (modalOpen || isTypingTarget(event.target)) return
      const key = event.key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z') {
          event.preventDefault()
          dispatch({ type: event.shiftKey ? 'redo' : 'undo' })
        } else if (key === 'y') {
          event.preventDefault()
          dispatch({ type: 'redo' })
        }
        return
      }
      if (event.altKey) return
      if ((event.key === 'Delete' || event.key === 'Backspace') && selection) {
        event.preventDefault()
        deleteSelection()
        return
      }
      const definition = TOOLS.find((t) => t.shortcut.toLowerCase() === key)
      if (definition && planMeta) {
        event.preventDefault()
        selectTool(definition.id)
      }
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyHandlerRef.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  // ----- Loading plans -----
  const adoptPlan = (
    loaded: LoadedPlan,
    pdf: PdfPlan | null,
    tracing: 'keep' | 'fresh' | 'rescale',
  ) => {
    if (pdfRef.current && pdfRef.current !== pdf) pdfRef.current.destroy()
    pdfRef.current = pdf
    setPdfPageCount(pdf ? pdf.pageCount : null)
    showBlob(loaded.blob)
    setPlanStatus('ready')
    setPlanVersion((v) => v + 1)
    setLoadError(null)
    setApplied(null)

    setCheckPrompt(false)
    if (tracing === 'fresh') {
      dispatch({ type: 'reset', doc: createEmptyDoc(doc.defaultWallHeightIn) })
      setLinks(EMPTY_LINKS)
      setSelection(null)
      setCalibrateIntent('set')
      setTool('calibrate')
    } else if (tracing === 'rescale' && planMeta) {
      dispatch({ type: 'reset', doc: rescaleDoc(doc, loaded.meta.width / planMeta.width) })
    }
    setPlanMeta(loaded.meta)

    if (loaded.meta.kind === 'sample') {
      setPlanKept(true)
      void deletePlanBlob(projectId)
    } else {
      void savePlanBlob(projectId, loaded.blob).then((result) => setPlanKept(result === 'stored'))
    }
  }

  /** Decides what happens to the current tracing when a plan arrives. */
  const receivePlan = (loaded: LoadedPlan, pdf: PdfPlan | null) => {
    const reopening =
      planStatus === 'missing' &&
      planMeta !== null &&
      planMeta.kind === loaded.meta.kind &&
      planMeta.fileName === loaded.meta.fileName &&
      (planMeta.pageNumber ?? 1) === (loaded.meta.pageNumber ?? 1) &&
      sameAspect(planMeta, loaded.meta)
    if (reopening && planMeta) {
      adoptPlan(loaded, pdf, planMeta.width === loaded.meta.width ? 'keep' : 'rescale')
      return
    }
    if (doc.walls.length > 0) {
      setPendingPlan({ loaded, pdf })
      return
    }
    adoptPlan(loaded, pdf, 'fresh')
  }

  const openFile = async (file: File) => {
    const kind = detectPlanKind(file)
    if (!kind) {
      setLoadError(planErrorMessage(new PlanLoadError('unsupported')))
      return
    }
    setBusy(kind === 'pdf' ? 'Rendering PDF…' : 'Opening image…')
    setLoadError(null)
    try {
      if (kind === 'image') {
        receivePlan(await loadImagePlan(file), null)
      } else {
        const pdf = await openPdfPlan(file)
        try {
          // Re-opening the file for a stored tracing goes back to the same page.
          const wanted =
            planStatus === 'missing' && planMeta?.fileName === file.name
              ? (planMeta.pageNumber ?? 1)
              : 1
          const page = Math.min(Math.max(1, wanted), pdf.pageCount)
          receivePlan(await pdf.renderPage(page), pdf)
        } catch (error) {
          pdf.destroy()
          throw error
        }
      }
    } catch (error) {
      setLoadError(planErrorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const loadSamplePlan = async () => {
    setBusy('Drawing sample plan…')
    setLoadError(null)
    try {
      receivePlan(await renderSamplePlan(system), null)
    } catch (error) {
      setLoadError(planErrorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const changePdfPage = async (pageNumber: number) => {
    const pdf = pdfRef.current
    if (!pdf || pageNumber === planMeta?.pageNumber) return
    setBusy(`Rendering page ${pageNumber}…`)
    try {
      receivePlan(await pdf.renderPage(pageNumber), pdf)
    } catch (error) {
      setLoadError(planErrorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragActive(false)
    const file = event.dataTransfer.files[0]
    if (file) void openFile(file)
  }

  // ----- Calibration -----
  const confirmCalibration = (inches: number) => {
    if (!calibration) return
    const pixelsPerInch = calibratePixelsPerInch(calibration.a, calibration.b, inches)
    if (pixelsPerInch === null) {
      onToast('Those two points are too close together to calibrate.', 'error')
      return
    }
    commitDoc(
      setScale(doc, {
        pixelsPerInch,
        source: 'calibration',
        label: `Calibrated: ${formatRealLength(inches, system)} reference`,
        referencePixels: distance(calibration.a, calibration.b),
      }),
    )
    setCalibration(null)
    setCalibrateIntent('set')
    setCheckPrompt(true)
    setTool('wall')
    onToast('Scale set. Trace walls by clicking along the plan.', 'success')
  }

  /** Records a check of the scale against a second dimension, keeping the scale. */
  const keepScaleAfterCheck = (expectedIn: number) => {
    if (!calibration || !doc.scale) return
    const measuredIn = pixelsToInches(distance(calibration.a, calibration.b), doc.scale)
    commitDoc(setScale(doc, { ...doc.scale, check: { expectedIn, measuredIn } }))
    setCalibration(null)
    setCalibrateIntent('set')
    setTool(doc.walls.length > 0 ? 'select' : 'wall')
  }

  // ----- Apply -----
  const applyNow = () => {
    const result = applyTakeoff(project, doc, { mode, links, generateId })
    const walls = result.summary.wallsAdded + result.summary.wallsUpdated
    const openings = result.summary.openingsAdded + result.summary.openingsUpdated
    onSaveProject(result.project)
    setLinks(result.links)
    setApplied({ walls, openings, mode })
    setConfirmReplace(false)
    onToast(
      `${plural(walls, 'wall')} and ${plural(openings, 'opening')} saved to the project. The estimate has been updated.`,
      'success',
    )
  }

  const requestApply = () => {
    if (!canApply) return
    const removes =
      preview.summary.wallsRemoved.length + preview.summary.openingsRemoved.length
    if (mode === 'replace' && removes > 0) setConfirmReplace(true)
    else applyNow()
  }

  // On small screens the canvas is a screen tall: bring it up under the page
  // header as soon as a plan is opened, so tools, plan and summary all show.
  useEffect(() => {
    if (wide || planVersion === 0) return
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    toolsRef.current?.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
  }, [planVersion, wide])

  const hasPlan = planMeta !== null
  const calibrationPixels = calibration ? distance(calibration.a, calibration.b) : 0
  const sheet = !wide
  const bottomInset = sheet ? SHEET_PEEK_PX : 0
  const selectedName =
    selection?.kind === 'wall'
      ? doc.walls.find((w) => w.id === selection.id)?.name
      : selection?.kind === 'opening'
        ? doc.openings.find((o) => o.id === selection.id)?.name
        : undefined

  const sidePanel = (
    <TakeoffSidePanel
      system={system}
      doc={doc}
      planMeta={planMeta}
      wallRows={wallRows}
      openingRows={openingRows}
      totals={totals}
      selection={selection}
      preview={preview}
      mode={mode}
      applyLabel={
        canApply ? describeApply(preview.summary, mode) : 'Trace walls to add them to the project'
      }
      canApply={canApply}
      applied={applied}
      estimateHref={`/projects/${projectId}/estimate`}
      existingWallCount={project.walls.length}
      onSelect={(next) => {
        setSelection(next)
        if (next && tool !== 'select') setTool('select')
      }}
      onCommit={commitDoc}
      onStartCalibrate={() => {
        setCalibrateIntent('set')
        setSheetOpen(false)
        setTool('calibrate')
      }}
      onStartCheck={startCheck}
      onModeChange={setMode}
      onApply={requestApply}
    />
  )

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight text-zinc-900">Plan Takeoff</h2>
          <p className={cn('mt-1 max-w-2xl text-sm text-zinc-600', hasPlan && 'max-sm:hidden')}>
            Measure walls straight off a floor plan: set the scale, trace the walls, drop in
            doors and windows, then send them to the project.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {planMeta && (
            <Badge variant="outline" className="max-w-[16rem]">
              <span className="truncate">{planMeta.fileName}</span>
            </Badge>
          )}
          {planMeta?.kind === 'pdf' && pdfPageCount !== null && pdfPageCount > 1 && (
            <div className="w-32">
              <Select
                aria-label="PDF page"
                value={planMeta.pageNumber ?? 1}
                disabled={busy !== null}
                options={Array.from({ length: pdfPageCount }, (_, index) => ({
                  value: index + 1,
                  label: `Page ${index + 1} of ${pdfPageCount}`,
                }))}
                onChange={(event) => void changePdfPage(Number(event.target.value))}
              />
            </div>
          )}
          {planMeta?.kind === 'pdf' &&
            pdfPageCount === null &&
            (planMeta.pageCount ?? 1) > 1 && (
              <span className="text-sm text-zinc-600">
                Page {planMeta.pageNumber ?? 1} of {planMeta.pageCount}. Re-open the PDF to
                change page.
              </span>
            )}
          <Button
            variant="secondary"
            size="sm"
            className="max-xl:min-h-11"
            disabled={busy !== null}
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp className="h-4 w-4" />
            {hasPlan ? 'Open another plan' : 'Open plan'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="max-xl:min-h-11"
            disabled={busy !== null}
            onClick={() => void loadSamplePlan()}
          >
            <LayoutTemplate className="h-4 w-4" />
            Use sample plan
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_PLAN_TYPES}
            className="sr-only"
            tabIndex={-1}
            aria-label="Choose a floor plan file"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void openFile(file)
            }}
          />
        </div>
      </div>

      {loadError && (
        <Alert variant="destructive" title="The plan could not be opened">
          {loadError}
        </Alert>
      )}
      {storageIssue !== 'ok' && (
        <Alert variant="warning" title="This tracing is not being saved">
          {storageIssue === 'quota'
            ? 'Browser storage is full, so a refresh would lose this tracing. Apply it to the project, or free up space by deleting unused projects.'
            : 'Browser storage is unavailable (for example in private browsing), so a refresh would lose this tracing. Apply it to the project to keep it.'}
        </Alert>
      )}
      {planStatus === 'missing' && planMeta && (
        <Alert
          variant="info"
          icon={<ImageOff className="h-4 w-4 text-blue-600" />}
          title="Re-open the plan to see it"
        >
          Your tracing was restored, but the image of “{planMeta.fileName}” is not stored in
          this browser (it was too large, or storage was unavailable). Open the same file again
          and the tracing will line up with it.
        </Alert>
      )}
      {planStatus === 'ready' && !planKept && (
        <p className="text-sm text-zinc-600">
          This plan image could not be kept in browser storage (it is too large, or storage is
          unavailable). Your tracing is saved, but after a refresh you will be asked to open the
          file again.
        </p>
      )}

      {phone && hasPlan && !phoneNoteDismissed && (
        <Alert variant="info" title="Tracing on a phone" role="note" className="pr-12">
          Touch and hold for the magnifier, slide to the corner, lift to place it. A tablet or
          desktop is more precise for a whole plan; reviewing and editing traced walls works
          fully here.
          <button
            type="button"
            aria-label="Dismiss this note"
            onClick={() => {
              setPhoneNoteDismissed(true)
              try {
                localStorage.setItem(PHONE_NOTE_KEY, '1')
              } catch {
                // Not being able to remember the dismissal is harmless.
              }
            }}
            className="absolute right-1 top-1 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-blue-900 hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </Alert>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        {/* The plan stays in view while the longer side panel scrolls past it. */}
        <div ref={toolsRef} className="min-w-0 scroll-mt-16 space-y-3 xl:sticky xl:top-16 xl:self-start">
          {hasPlan && (
            <TakeoffToolbar
              tool={tool}
              hasScale={doc.scale !== null}
              canUndo={canUndo(history)}
              canRedo={canRedo(history)}
              angleSnap={angleSnap}
              planOpacity={planOpacity}
              hasTracing={doc.walls.length > 0}
              onToolChange={selectTool}
              onUndo={() => dispatch({ type: 'undo' })}
              onRedo={() => dispatch({ type: 'redo' })}
              onAngleSnapChange={setAngleSnap}
              onPlanOpacityChange={setPlanOpacity}
              onClearTracing={() => {
                commitDoc(clearTracing(doc))
                setSelection(null)
              }}
            />
          )}

          <div
            data-testid="plan-canvas-frame"
            className="relative h-[calc(100dvh-13rem)] min-h-[26rem] overflow-hidden rounded-xl xl:h-[68vh] xl:min-h-[440px]"
            onDragOver={(event) => {
              event.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setDragActive(false)
              }
            }}
            onDrop={handleDrop}
          >
            {planMeta ? (
              <PlanCanvas
                key={planVersion}
                planUrl={planUrl}
                planWidth={planMeta.width}
                planHeight={planMeta.height}
                planLabel={planMeta.fileName}
                planOpacity={planOpacity}
                doc={doc}
                system={system}
                tool={tool}
                angleSnap={angleSnap}
                selection={selection}
                openingIssues={openingIssues}
                openingDefaults={OPENING_DEFAULTS}
                disabled={modalOpen}
                calibrateIntent={calibrateIntent}
                coarse={coarse}
                bottomInset={bottomInset}
                onSelect={setSelection}
                onCommit={commitDoc}
                onCalibrate={(a, b) => setCalibration({ a, b })}
                onNotice={(message) => onToast(message, 'info')}
              />
            ) : (
              <PlanDropzone
                dragActive={dragActive}
                busy={busy !== null}
                onChooseFile={() => fileInputRef.current?.click()}
                onUseSample={() => void loadSamplePlan()}
              />
            )}

            {planMeta && !doc.scale && (wide || tool !== 'calibrate') && (
              <div
                className="absolute left-2 right-2 rounded-xl border border-amber-200 bg-amber-50/95 p-3.5 shadow-sm sm:left-3 sm:right-auto sm:max-w-sm"
                style={{ bottom: bottomInset + 12 }}
              >
                <p className="text-sm font-semibold text-amber-950">Scale not set</p>
                <p className="mt-0.5 text-sm leading-relaxed text-amber-950">
                  Nothing can be measured yet. Click both ends of a dimension you know
                  {planMeta.kind === 'sample'
                    ? ` (for example the ${samplePlanReferenceLabel(system)} overall width along the top)`
                    : ''}
                  , then type its real length.
                </p>
                {tool !== 'calibrate' && (
                  <Button
                    size="sm"
                    className="mt-2.5 max-xl:min-h-11"
                    onClick={() => {
                      setCalibrateIntent('set')
                      setTool('calibrate')
                    }}
                  >
                    <Scaling className="h-4 w-4" />
                    Calibrate scale
                  </Button>
                )}
              </div>
            )}

            {planMeta && doc.scale && checkPrompt && !doc.scale.check && (
              <div
                role="status"
                data-testid="scale-check-prompt"
                className="absolute left-2 right-2 rounded-xl border border-zinc-200 bg-white/95 p-3.5 shadow-md sm:left-3 sm:right-auto sm:max-w-sm"
                style={{ bottom: bottomInset + 12 }}
              >
                <p className="text-sm font-semibold text-zinc-900">Check a second dimension</p>
                <p className="mt-0.5 text-sm leading-relaxed text-zinc-700">
                  One more known dimension, ideally running the other way, confirms the scale
                  and shows up a stretched scan before you trace anything.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button size="sm" className="max-xl:min-h-11" onClick={startCheck}>
                    <Ruler className="h-4 w-4" />
                    Check now
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="max-xl:min-h-11"
                    onClick={() => setCheckPrompt(false)}
                  >
                    Not now
                  </Button>
                </div>
              </div>
            )}

            {planMeta && dragActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl border-2 border-dashed border-brand-400 bg-brand-50/80 text-sm font-semibold text-brand-800">
                Drop to open this plan
              </div>
            )}

            {(busy !== null || planStatus === 'restoring') && (
              <div
                role="status"
                className="absolute inset-0 flex items-center justify-center rounded-xl bg-white/70 text-sm font-medium text-zinc-700"
              >
                {busy ?? 'Restoring your plan…'}
              </div>
            )}

            {sheet && (
              <TakeoffSheet
                open={sheetOpen}
                onOpenChange={setSheetOpen}
                summary={
                  selectedName
                    ? `${selectedName} selected`
                    : doc.walls.length > 0
                      ? `${plural(doc.walls.length, 'wall')} · ${doc.scale ? formatRealLength(totals.wallLengthIn, system) : 'no scale'}`
                      : 'Scale, walls and apply'
                }
                status={doc.scale ? undefined : 'Scale not set'}
              >
                {sidePanel}
              </TakeoffSheet>
            )}
          </div>

          <p className="text-sm leading-relaxed text-zinc-600">
            {coarse
              ? 'Pinch to zoom and drag with two fingers to move the plan. '
              : 'Scroll to zoom; hold Space and drag, or use the middle mouse button, to pan. '}
            Lengths are only as accurate as the scale calibration and the drawing itself;
            scanned plans can be distorted, so check key dimensions with the measuring tape.
          </p>
        </div>

        {!sheet && sidePanel}
      </div>

      {calibration && (
        <CalibrateModal
          mode={calibrateIntent}
          onKeepScale={keepScaleAfterCheck}
          pixels={calibrationPixels}
          system={system}
          currentInches={doc.scale ? pixelsToInches(calibrationPixels, doc.scale) : null}
          tracedWallCount={doc.walls.length}
          onConfirm={confirmCalibration}
          onClose={() => {
            setCalibration(null)
            if (calibrateIntent === 'check') {
              setCalibrateIntent('set')
              setTool(doc.walls.length > 0 ? 'select' : 'wall')
            }
          }}
        />
      )}

      <Modal
        open={pendingPlan !== null}
        onClose={() => {
          if (pendingPlan?.pdf && pendingPlan.pdf !== pdfRef.current) pendingPlan.pdf.destroy()
          setPendingPlan(null)
        }}
        title="Keep the current tracing?"
        description={pendingPlan ? `Opening “${pendingPlan.loaded.meta.fileName}”.` : undefined}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                if (!pendingPlan) return
                adoptPlan(pendingPlan.loaded, pendingPlan.pdf, 'keep')
                setPendingPlan(null)
              }}
            >
              Keep tracing
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!pendingPlan) return
                adoptPlan(pendingPlan.loaded, pendingPlan.pdf, 'fresh')
                setPendingPlan(null)
              }}
            >
              Start fresh
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-zinc-700">
          You have {plural(doc.walls.length, 'traced wall')} and{' '}
          {plural(doc.openings.length, 'opening')}. Keep them on top of the new plan (the scale
          is kept too, so re-calibrate if this plan is drawn at a different scale), or start
          fresh and clear the tracing and the scale.
        </p>
      </Modal>

      <Modal
        open={confirmReplace}
        onClose={() => setConfirmReplace(false)}
        title="Replace the project's walls?"
        description="This removes walls and openings that are in the project now."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmReplace(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={applyNow}>
              Remove and replace
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm text-zinc-700">
          <RemovalList
            heading={`${plural(preview.summary.wallsRemoved.length, 'wall')} will be removed`}
            names={preview.summary.wallsRemoved.map((w) => w.name)}
          />
          <RemovalList
            heading={`${plural(preview.summary.openingsRemoved.length, 'opening')} will be removed`}
            names={preview.summary.openingsRemoved.map((o) => o.name)}
          />
          <p className="text-sm text-zinc-600">
            They are replaced by {plural(convertedWalls, 'traced wall')} and{' '}
            {plural(
              preview.summary.openingsAdded + preview.summary.openingsUpdated,
              'traced opening',
            )}
            . Material prices, framing settings and custom takeoff lines are not changed.
          </p>
        </div>
      </Modal>
    </div>
  )
}

function RemovalList({ heading, names }: { heading: string; names: string[] }) {
  const shown = names.slice(0, 8)
  return (
    <div>
      <p className="font-semibold text-zinc-900">{heading}</p>
      {shown.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-zinc-600">
          {shown.map((name, index) => (
            <li key={`${name}-${index}`}>{name}</li>
          ))}
          {names.length > shown.length && <li>and {names.length - shown.length} more</li>}
        </ul>
      )}
    </div>
  )
}

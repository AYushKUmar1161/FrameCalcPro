import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Maximize, ZoomIn, ZoomOut } from 'lucide-react'
import type { MeasurementSystem } from '../../../types/project'
import { cn } from '../../../lib/cn'
import { generateId } from '../../../utils/id'
import {
  addOpening,
  addSegment,
  buildNodeMap,
  mergeNodes,
  moveNode,
  nextOpeningName,
  splitWallAtNode,
  updateOpening,
  wallEndpoints,
  wallLengthIn,
} from '../lib/doc'
import {
  distance,
  findClosedLoops,
  lerpPoint,
  midpoint,
  projectPointOnSegment,
} from '../lib/geometry'
import { formatRealArea, formatRealLength, formatSmallLength } from '../lib/lengths'
import { resolveOpeningCenter, type OpeningIssue } from '../lib/openings'
import {
  MIN_CALIBRATION_PIXELS,
  pixelsToInches,
  squarePixelsToSquareInches,
} from '../lib/scale'
import {
  nearestSegment,
  snapPoint,
  type SnapResult,
  type SnapSegment,
} from '../lib/snapping'
import type {
  NodeRef,
  OpeningKind,
  PlanNode,
  Point,
  TakeoffDoc,
  TakeoffOpening,
  TakeoffWall,
} from '../lib/types'
import { fitView, panBy, zoomAt, type View } from '../lib/viewport'
import {
  OPENING_CLEARANCE_IN,
  isTypingTarget,
  type OpeningDefaults,
  type Selection,
  type Tool,
} from '../tools'

const SNAP_SCREEN_PX = 12
const HIT_SCREEN_PX = 16
/** Fingers are less exact than a mouse: wider snap and hit areas for touch. */
const SNAP_SCREEN_PX_TOUCH = 22
const HIT_SCREEN_PX_TOUCH = 40
const LOUPE_SIZE = 128
const LOUPE_MAGNIFICATION = 2.5
const CLICK_SLOP_PX = 6
const MIN_LABEL_SCREEN_PX = 56

const WALL_COLOR = '#e93d4e'
const SELECTED_COLOR = '#18181b'
const DOOR_COLOR = '#d9861b'
const WINDOW_COLOR = '#0284c7'
const ISSUE_COLOR = '#be123c'

export interface PlanCanvasProps {
  planUrl: string | null
  planWidth: number
  planHeight: number
  planLabel: string
  planOpacity: number
  doc: TakeoffDoc
  system: MeasurementSystem
  tool: Tool
  angleSnap: boolean
  selection: Selection | null
  openingIssues: ReadonlyMap<string, OpeningIssue>
  openingDefaults: Record<OpeningKind, OpeningDefaults>
  /** Suspends keyboard handling while a dialog is open. */
  disabled: boolean
  /** The calibrate tool either sets the scale or checks it against a second dimension. */
  calibrateIntent?: 'set' | 'check'
  /** Touch-sized targets and the magnifier (phones and tablets). */
  coarse?: boolean
  /** Space kept free at the bottom of the canvas, e.g. for the summary sheet. */
  bottomInset?: number
  onSelect: (selection: Selection | null) => void
  onCommit: (doc: TakeoffDoc) => void
  onCalibrate: (a: Point, b: Point) => void
  onNotice: (message: string) => void
}

interface WallRun {
  /** First node of the run once it exists; clicking it again closes the loop. */
  startNodeId: string | null
  last: NodeRef
}

type Gesture =
  | { type: 'pan'; moved: number; deselectOnClick: boolean }
  | { type: 'pinch'; lastDistance: number; lastMidX: number; lastMidY: number }
  | {
      type: 'node'
      nodeId: string
      startX: number
      startY: number
      moved: boolean
      snapNodeId: string | null
      snapWallId: string | null
    }
  | { type: 'opening'; openingId: string; startX: number; startY: number; moved: boolean }
  | { type: 'tool' }
  | { type: 'ignore' }

interface PointerState {
  point: Point
  shift: boolean
}

interface OpeningPlacement {
  wall: TakeoffWall
  a: PlanNode
  b: PlanNode
  lengthIn: number
  /** Null when the opening does not fit on this wall. */
  centerIn: number | null
}

function PlanLabel({
  x,
  y,
  inverseZoom,
  text,
  color = '#18181b',
  bold = true,
}: {
  x: number
  y: number
  inverseZoom: number
  text: string
  color?: string
  bold?: boolean
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${inverseZoom})`} pointerEvents="none">
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={12}
        fontWeight={bold ? 600 : 500}
        fill={color}
        stroke="#ffffff"
        strokeWidth={4}
        strokeLinejoin="round"
        paintOrder="stroke"
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {text}
      </text>
    </g>
  )
}

/** Where a length label sits: beside the segment's midpoint, on its upper side. */
function labelAnchor(a: Point, b: Point, offset: number): Point {
  const mid = midpoint(a, b)
  const length = distance(a, b)
  if (length === 0) return mid
  let nx = -(b.y - a.y) / length
  let ny = (b.x - a.x) / length
  if (ny > 0 || (ny === 0 && nx > 0)) {
    nx = -nx
    ny = -ny
  }
  return { x: mid.x + nx * offset, y: mid.y + ny * offset }
}

function openingSegment(
  a: Point,
  b: Point,
  t: number,
  widthPx: number,
): [Point, Point] {
  const length = distance(a, b)
  const center = lerpPoint(a, b, t)
  if (length === 0) return [center, center]
  const ux = (b.x - a.x) / length
  const uy = (b.y - a.y) / length
  const half = widthPx / 2
  return [
    { x: center.x - ux * half, y: center.y - uy * half },
    { x: center.x + ux * half, y: center.y + uy * half },
  ]
}

interface TracingLayerProps {
  doc: TakeoffDoc
  zoom: number
  selection: Selection | null
  system: MeasurementSystem
  issues: ReadonlyMap<string, OpeningIssue>
  interactive: boolean
  /** Width of the invisible hit area around walls, openings and endpoints, in screen pixels. */
  hitPx: number
}

/**
 * The committed tracing. Memoised so that panning (which only changes the
 * parent group's transform) and cursor previews do not re-render every wall.
 */
const TracingLayer = memo(function TracingLayer({
  doc,
  zoom,
  selection,
  system,
  issues,
  interactive,
  hitPx,
}: TracingLayerProps) {
  const nodes = useMemo(() => buildNodeMap(doc), [doc])
  const loops = useMemo(() => findClosedLoops(doc.nodes, doc.walls), [doc.nodes, doc.walls])
  const wallById = useMemo(() => new Map(doc.walls.map((w) => [w.id, w])), [doc.walls])
  const inverseZoom = 1 / zoom
  const scale = doc.scale

  return (
    <>
      {loops.map((loop, index) => (
        <polygon
          key={`loop-${index}`}
          points={loop.points.map((p) => `${p.x},${p.y}`).join(' ')}
          fill={WALL_COLOR}
          fillOpacity={0.07}
          pointerEvents="none"
        />
      ))}

      {doc.walls.map((wall) => {
        const ends = wallEndpoints(nodes, wall)
        if (!ends) return null
        const [a, b] = ends
        const selected = selection?.kind === 'wall' && selection.id === wall.id
        return (
          <g key={wall.id}>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="#ffffff"
              strokeOpacity={0.9}
              strokeWidth={selected ? 8 : 6}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={selected ? SELECTED_COLOR : WALL_COLOR}
              strokeWidth={selected ? 4 : 3}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
            {interactive && (
              <line
                data-hit="wall"
                data-id={wall.id}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="transparent"
                strokeWidth={hitPx * inverseZoom}
                strokeLinecap="round"
                pointerEvents="stroke"
                style={{ cursor: 'pointer' }}
              />
            )}
          </g>
        )
      })}

      {scale &&
        doc.openings.map((opening) => {
          const wall = wallById.get(opening.wallId)
          const ends = wall ? wallEndpoints(nodes, wall) : null
          if (!ends) return null
          // Drawn in proportion to the wall, so it still sits right when the
          // wall's length was typed rather than traced.
          const wallIn = wall ? wallLengthIn(nodes, wall, scale) : 0
          const [p, q] = openingSegment(
            ends[0],
            ends[1],
            opening.t,
            wallIn > 0 ? (opening.widthIn / wallIn) * distance(ends[0], ends[1]) : 0,
          )
          const selected = selection?.kind === 'opening' && selection.id === opening.id
          const issue = issues.has(opening.id)
          const color = issue ? ISSUE_COLOR : opening.kind === 'door' ? DOOR_COLOR : WINDOW_COLOR
          return (
            <g key={opening.id}>
              <line
                x1={p.x}
                y1={p.y}
                x2={q.x}
                y2={q.y}
                stroke={selected ? SELECTED_COLOR : '#ffffff'}
                strokeWidth={selected ? 12 : 10}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
              <line
                x1={p.x}
                y1={p.y}
                x2={q.x}
                y2={q.y}
                stroke={color}
                strokeWidth={6}
                strokeDasharray={issue ? '5 3' : undefined}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
              {opening.kind === 'window' && (
                <line
                  x1={p.x}
                  y1={p.y}
                  x2={q.x}
                  y2={q.y}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
              )}
              {interactive && (
                <line
                  data-hit="opening"
                  data-id={opening.id}
                  x1={p.x}
                  y1={p.y}
                  x2={q.x}
                  y2={q.y}
                  stroke="transparent"
                  strokeWidth={hitPx * inverseZoom}
                  pointerEvents="stroke"
                  style={{ cursor: 'grab' }}
                />
              )}
            </g>
          )
        })}

      {scale &&
        doc.walls.map((wall) => {
          const ends = wallEndpoints(nodes, wall)
          if (!ends) return null
          const lengthPx = distance(ends[0], ends[1])
          const selected = selection?.kind === 'wall' && selection.id === wall.id
          if (!selected && lengthPx * zoom < MIN_LABEL_SCREEN_PX) return null
          const anchor = labelAnchor(ends[0], ends[1], 13 * inverseZoom)
          const typed = wall.lengthOverrideIn !== undefined
          const length = `${formatRealLength(wallLengthIn(nodes, wall, scale), system)}${typed ? ' (typed)' : ''}`
          return (
            <PlanLabel
              key={`label-${wall.id}`}
              x={anchor.x}
              y={anchor.y}
              inverseZoom={inverseZoom}
              text={selected ? `${wall.name} · ${length}` : length}
              color={selected ? SELECTED_COLOR : '#87202b'}
            />
          )
        })}

      {scale &&
        loops.map((loop, index) => (
          <PlanLabel
            key={`area-${index}`}
            x={loop.centroid.x}
            y={loop.centroid.y}
            inverseZoom={inverseZoom}
            text={formatRealArea(squarePixelsToSquareInches(loop.area, scale), system)}
            color="#52525b"
            bold={false}
          />
        ))}

      {doc.nodes.map((node) => (
        <g key={node.id}>
          <circle
            cx={node.x}
            cy={node.y}
            r={4 * inverseZoom}
            fill="#ffffff"
            stroke={WALL_COLOR}
            strokeWidth={1.5 * inverseZoom}
            pointerEvents="none"
          />
          {interactive && (
            <circle
              data-hit="node"
              data-id={node.id}
              cx={node.x}
              cy={node.y}
              r={(hitPx * inverseZoom) / 1.6}
              fill="transparent"
              style={{ cursor: 'move' }}
            />
          )}
        </g>
      ))}
    </>
  )
})

const HINTS: Record<Tool, string> = {
  select: 'Click a wall or opening to edit it. Drag an endpoint to adjust, drag empty space to pan.',
  wall: 'Click to start a wall run. Hold Shift to lock to 45° steps.',
  door: 'Click a wall to place a door. Drag it along the wall with the select tool.',
  window: 'Click a wall to place a window. Drag it along the wall with the select tool.',
  measure: 'Click two points to measure a distance. Nothing is added to the takeoff.',
  calibrate: 'Click one end of a dimension whose real length you know.',
}

const TOUCH_HINTS: Record<Tool, string> = {
  select: 'Tap a wall or opening to edit it. Drag an endpoint to adjust, drag empty space to move the plan.',
  wall: 'Touch and hold to bring up the magnifier, slide to the corner, then lift to place a point.',
  door: 'Tap a wall to place a door.',
  window: 'Tap a wall to place a window.',
  measure: 'Tap two points to measure a distance. Nothing is added to the takeoff.',
  calibrate: 'Touch and slide to one end of a dimension whose real length you know, then lift.',
}

export function PlanCanvas({
  planUrl,
  planWidth,
  planHeight,
  planLabel,
  planOpacity,
  doc,
  system,
  tool,
  angleSnap,
  selection,
  openingIssues,
  openingDefaults,
  disabled,
  calibrateIntent = 'set',
  coarse = false,
  bottomInset = 0,
  onSelect,
  onCommit,
  onCalibrate,
  onNotice,
}: PlanCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const gestureRef = useRef<Gesture | null>(null)

  const [size, setSize] = useState({ width: 0, height: 0 })
  /** Null means "fit the plan to the viewport". */
  const [userView, setUserView] = useState<View | null>(null)
  const [pointer, setPointer] = useState<PointerState | null>(null)
  const [run, setRun] = useState<WallRun | null>(null)
  const [measure, setMeasure] = useState<{ a: Point; b: Point | null } | null>(null)
  const [calibrationStart, setCalibrationStart] = useState<Point | null>(null)
  const [dragDoc, setDragDoc] = useState<TakeoffDoc | null>(null)
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [panning, setPanning] = useState(false)
  /** Where the finger or pen is while it places a point; drives the magnifier. */
  const [touchPoint, setTouchPoint] = useState<{ x: number; y: number; nodeId?: string } | null>(
    null,
  )
  /** The last pointer was a finger or pen, even on a device that also has a mouse. */
  const [touchSeen, setTouchSeen] = useState(false)
  const touchLike = coarse || touchSeen
  const snapPx = touchLike ? SNAP_SCREEN_PX_TOUCH : SNAP_SCREEN_PX
  const hitPx = touchLike ? HIT_SCREEN_PX_TOUCH : HIT_SCREEN_PX

  // Switching tools abandons whatever the previous tool had in progress.
  const [previousTool, setPreviousTool] = useState(tool)
  if (previousTool !== tool) {
    setPreviousTool(tool)
    setRun(null)
    setMeasure(null)
    setCalibrationStart(null)
    setPointer(null)
  }

  const view = userView ?? fitView(size.width, size.height, planWidth, planHeight)
  const viewRef = useRef(view)
  useEffect(() => {
    viewRef.current = view
  })

  const liveDoc = dragDoc ?? doc
  const scale = liveDoc.scale
  const nodeById = useMemo(() => buildNodeMap(liveDoc), [liveDoc])
  const segments = useMemo<SnapSegment[]>(() => {
    const list: SnapSegment[] = []
    for (const wall of liveDoc.walls) {
      const ends = wallEndpoints(nodeById, wall)
      if (ends) list.push({ id: wall.id, a: ends[0], b: ends[1] })
    }
    return list
  }, [liveDoc.walls, nodeById])

  const refPoint = (ref: NodeRef): Point | null =>
    'nodeId' in ref ? (nodeById.get(ref.nodeId) ?? null) : ref.point
  // An undo can remove the node a run was continuing from; the run then ends.
  const activeRun = tool === 'wall' && run && refPoint(run.last) ? run : null
  const runAnchor = activeRun ? refPoint(activeRun.last) : null

  const applyView = (next: View) => {
    viewRef.current = next
    setUserView(next)
  }

  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) setSize({ width: rect.width, height: rect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // React registers wheel listeners as passive, so zoom-to-cursor needs its own.
  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = element.getBoundingClientRect()
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
      const factor = Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0015))
      const next = zoomAt(
        viewRef.current,
        event.clientX - rect.left,
        event.clientY - rect.top,
        factor,
      )
      viewRef.current = next
      setUserView(next)
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  /** Pointer position relative to the canvas, in CSS pixels. */
  const localPoint = (event: { clientX: number; clientY: number }) => {
    const rect = containerRef.current?.getBoundingClientRect()
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) }
  }

  const toPlan = (event: { clientX: number; clientY: number }): Point => {
    const rect = containerRef.current?.getBoundingClientRect()
    const current = viewRef.current
    return {
      x: (event.clientX - (rect?.left ?? 0) - current.x) / current.zoom,
      y: (event.clientY - (rect?.top ?? 0) - current.y) / current.zoom,
    }
  }

  const snap = (raw: Point, anchor: Point | null, shift: boolean): SnapResult =>
    snapPoint({
      raw,
      anchor,
      nodes: liveDoc.nodes,
      segments,
      tolerance: snapPx / view.zoom,
      angleMode: shift ? 'hard' : angleSnap ? 'soft' : 'off',
    })

  const placeOpening = (
    raw: Point,
    widthIn: number,
    ignoreOpeningId?: string,
    onWallId?: string,
  ): OpeningPlacement | null => {
    if (!scale) return null
    let wall: TakeoffWall | undefined
    if (onWallId) {
      wall = liveDoc.walls.find((w) => w.id === onWallId)
    } else {
      const hit = nearestSegment(raw, segments, hitPx / view.zoom)
      wall = hit ? liveDoc.walls.find((w) => w.id === hit.segment.id) : undefined
    }
    const ends = wall ? wallEndpoints(nodeById, wall) : null
    if (!wall || !ends) return null
    const lengthIn = wallLengthIn(nodeById, wall, scale)
    const projection = projectPointOnSegment(raw, ends[0], ends[1])
    const others = liveDoc.openings
      .filter((o) => o.wallId === wall.id && o.id !== ignoreOpeningId)
      .map((o) => ({ centerIn: o.t * lengthIn, widthIn: o.widthIn }))
    const centerIn = resolveOpeningCenter({
      wallLengthIn: lengthIn,
      widthIn,
      desiredCenterIn: projection.t * lengthIn,
      others,
      clearanceIn: OPENING_CLEARANCE_IN,
    })
    return { wall, a: ends[0], b: ends[1], lengthIn, centerIn }
  }

  const finishRun = () => setRun(null)

  const handleToolClick = (raw: Point, shift: boolean) => {
    if (tool === 'wall') {
      if (!scale) return
      const result = snap(raw, runAnchor, shift)
      // A point on the body of a wall splits that wall there (a T-junction).
      const ref: NodeRef = result.nodeId
        ? { nodeId: result.nodeId }
        : result.kind === 'wall' && result.wallId
          ? { point: result.point, splitWallId: result.wallId }
          : { point: result.point }
      if (!activeRun || !runAnchor) {
        setRun({ startNodeId: result.nodeId ?? null, last: ref })
        return
      }
      // Clicking the last point again (which is also what the second click of
      // a double-click or double-tap does) finishes the run.
      if (distance(runAnchor, result.point) * view.zoom < 3) {
        finishRun()
        return
      }
      const added = addSegment(liveDoc, activeRun.last, ref, generateId)
      if (!added) {
        setRun({ ...activeRun, last: ref })
        return
      }
      onCommit(added.doc)
      const startNodeId = activeRun.startNodeId ?? added.fromNodeId
      if (added.toNodeId === startNodeId) finishRun()
      else setRun({ startNodeId, last: { nodeId: added.toNodeId } })
      return
    }

    if (tool === 'door' || tool === 'window') {
      if (!scale) return
      const defaults = openingDefaults[tool]
      const placement = placeOpening(raw, defaults.widthIn)
      if (!placement) {
        onNotice(`Click on a traced wall to place a ${tool}.`)
        return
      }
      if (placement.centerIn === null) {
        onNotice(
          `There is no room for a ${formatSmallLength(defaults.widthIn, system)} ${tool} on ${placement.wall.name}.`,
        )
        return
      }
      const opening: TakeoffOpening = {
        id: generateId(),
        kind: tool,
        name: nextOpeningName(liveDoc, tool),
        wallId: placement.wall.id,
        t: placement.centerIn / placement.lengthIn,
        widthIn: defaults.widthIn,
        heightIn: defaults.heightIn,
        headerSize: defaults.headerSize,
      }
      onCommit(addOpening(liveDoc, opening))
      onSelect({ kind: 'opening', id: opening.id })
      return
    }

    if (tool === 'measure') {
      const inProgress = measure && !measure.b ? measure : null
      const result = snap(raw, inProgress?.a ?? null, shift)
      if (inProgress) setMeasure({ a: inProgress.a, b: result.point })
      else setMeasure({ a: result.point, b: null })
      return
    }

    if (tool === 'calibrate') {
      const result = snap(raw, calibrationStart, shift)
      if (!calibrationStart) {
        setCalibrationStart(result.point)
        return
      }
      if (distance(calibrationStart, result.point) < MIN_CALIBRATION_PIXELS) {
        onNotice('Pick two points that are further apart to calibrate accurately.')
        return
      }
      onCalibrate(calibrationStart, result.point)
      setCalibrationStart(null)
    }
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const element = containerRef.current
    if (!element) return
    element.focus({ preventScroll: true })
    try {
      element.setPointerCapture(event.pointerId)
    } catch {
      // The pointer is already gone (a very quick tap); nothing to capture.
    }
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const fingerOrPen = event.pointerType !== 'mouse'
    if (fingerOrPen !== touchSeen) setTouchSeen(fingerOrPen)

    if (pointersRef.current.size >= 2) {
      const [p, q] = [...pointersRef.current.values()]
      gestureRef.current = {
        type: 'pinch',
        lastDistance: Math.hypot(q.x - p.x, q.y - p.y),
        lastMidX: (p.x + q.x) / 2,
        lastMidY: (p.y + q.y) / 2,
      }
      setDragDoc(null)
      setPointer(null)
      setPanning(false)
      setTouchPoint(null)
      return
    }

    if (event.button === 1 || (event.button === 0 && spaceHeld)) {
      event.preventDefault()
      gestureRef.current = { type: 'pan', moved: 0, deselectOnClick: false }
      setPanning(true)
      return
    }
    if (event.button !== 0) return

    if (tool === 'select') {
      const target = event.target instanceof Element ? event.target.closest('[data-hit]') : null
      const kind = target?.getAttribute('data-hit')
      const id = target?.getAttribute('data-id')
      if (kind === 'node' && id) {
        gestureRef.current = {
          type: 'node',
          nodeId: id,
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
          snapNodeId: null,
          snapWallId: null,
        }
        return
      }
      if (kind === 'opening' && id) {
        onSelect({ kind: 'opening', id })
        gestureRef.current = {
          type: 'opening',
          openingId: id,
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
        }
        return
      }
      if (kind === 'wall' && id) {
        onSelect({ kind: 'wall', id })
        gestureRef.current = { type: 'ignore' }
        return
      }
      gestureRef.current = { type: 'pan', moved: 0, deselectOnClick: true }
      setPanning(true)
      return
    }

    gestureRef.current = { type: 'tool' }
    setPointer({ point: toPlan(event), shift: event.shiftKey })
    if (fingerOrPen) setTouchPoint(localPoint(event))
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const previous = pointersRef.current.get(event.pointerId)
    if (previous) {
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    }
    const gesture = gestureRef.current

    if (gesture?.type === 'pinch') {
      if (pointersRef.current.size < 2) return
      const rect = containerRef.current?.getBoundingClientRect()
      const [p, q] = [...pointersRef.current.values()]
      const separation = Math.hypot(q.x - p.x, q.y - p.y)
      const midX = (p.x + q.x) / 2
      const midY = (p.y + q.y) / 2
      const factor = gesture.lastDistance > 0 ? separation / gesture.lastDistance : 1
      const zoomed = zoomAt(
        viewRef.current,
        midX - (rect?.left ?? 0),
        midY - (rect?.top ?? 0),
        factor,
      )
      applyView(panBy(zoomed, midX - gesture.lastMidX, midY - gesture.lastMidY))
      gesture.lastDistance = separation
      gesture.lastMidX = midX
      gesture.lastMidY = midY
      return
    }

    if (gesture?.type === 'pan') {
      if (!previous) return
      const dx = event.clientX - previous.x
      const dy = event.clientY - previous.y
      gesture.moved += Math.abs(dx) + Math.abs(dy)
      applyView(panBy(viewRef.current, dx, dy))
      return
    }

    if (gesture?.type === 'node') {
      if (
        !gesture.moved &&
        Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < CLICK_SLOP_PX
      ) {
        return
      }
      gesture.moved = true
      const attached = doc.walls.filter((w) => w.a === gesture.nodeId || w.b === gesture.nodeId)
      const baseNodes = buildNodeMap(doc)
      let anchor: Point | null = null
      if (attached.length === 1) {
        const otherId = attached[0].a === gesture.nodeId ? attached[0].b : attached[0].a
        anchor = baseNodes.get(otherId) ?? null
      }
      const baseSegments: SnapSegment[] = []
      for (const wall of doc.walls) {
        const ends = wallEndpoints(baseNodes, wall)
        if (ends) baseSegments.push({ id: wall.id, a: ends[0], b: ends[1] })
      }
      const result = snapPoint({
        raw: toPlan(event),
        anchor,
        nodes: doc.nodes,
        segments: baseSegments,
        tolerance: snapPx / viewRef.current.zoom,
        angleMode: event.shiftKey ? 'hard' : angleSnap ? 'soft' : 'off',
        excludeNodeIds: new Set([gesture.nodeId]),
        excludeSegmentIds: new Set(attached.map((w) => w.id)),
      })
      gesture.snapNodeId = result.nodeId ?? null
      gesture.snapWallId = result.kind === 'wall' ? (result.wallId ?? null) : null
      setDragDoc(moveNode(doc, gesture.nodeId, result.point))
      if (event.pointerType !== 'mouse') {
        setTouchPoint({ ...localPoint(event), nodeId: gesture.nodeId })
      }
      return
    }

    if (gesture?.type === 'opening') {
      if (
        !gesture.moved &&
        Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < CLICK_SLOP_PX
      ) {
        return
      }
      gesture.moved = true
      const opening = doc.openings.find((o) => o.id === gesture.openingId)
      if (!opening) return
      const placement = placeOpening(toPlan(event), opening.widthIn, opening.id, opening.wallId)
      if (placement && placement.centerIn !== null && placement.lengthIn > 0) {
        setDragDoc(updateOpening(doc, opening.id, { t: placement.centerIn / placement.lengthIn }))
      }
      return
    }

    if (gesture?.type === 'ignore') return
    if (tool !== 'select' && (event.pointerType === 'mouse' || gesture?.type === 'tool')) {
      setPointer({ point: toPlan(event), shift: event.shiftKey })
      if (event.pointerType !== 'mouse' && gesture?.type === 'tool') {
        setTouchPoint(localPoint(event))
      }
    }
  }

  const releasePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId)
    const element = containerRef.current
    if (element?.hasPointerCapture(event.pointerId)) {
      element.releasePointerCapture(event.pointerId)
    }
  }

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    releasePointer(event)
    setTouchPoint(null)
    const gesture = gestureRef.current
    if (!gesture) return

    if (gesture.type === 'pinch') {
      // The finger that stays down after a pinch must not draw anything.
      gestureRef.current = pointersRef.current.size > 0 ? { type: 'ignore' } : null
      return
    }
    if (gesture.type === 'ignore') {
      if (pointersRef.current.size === 0) gestureRef.current = null
      return
    }

    gestureRef.current = null
    if (gesture.type === 'pan') {
      setPanning(false)
      if (gesture.deselectOnClick && gesture.moved < CLICK_SLOP_PX) onSelect(null)
      return
    }
    if (gesture.type === 'node') {
      if (gesture.moved && dragDoc) {
        // Dropped on another endpoint: weld the two. Dropped on the body of a
        // wall: split that wall so the junction is shared.
        onCommit(
          gesture.snapNodeId
            ? mergeNodes(dragDoc, gesture.nodeId, gesture.snapNodeId)
            : gesture.snapWallId
              ? splitWallAtNode(dragDoc, gesture.snapWallId, gesture.nodeId, generateId).doc
              : dragDoc,
        )
      }
      setDragDoc(null)
      return
    }
    if (gesture.type === 'opening') {
      if (gesture.moved && dragDoc) onCommit(dragDoc)
      setDragDoc(null)
      return
    }
    handleToolClick(toPlan(event), event.shiftKey)
    if (event.pointerType !== 'mouse') setPointer(null)
  }

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    releasePointer(event)
    gestureRef.current = null
    setDragDoc(null)
    setPanning(false)
    setTouchPoint(null)
    setPointer(null)
  }

  // Keyboard: Enter finishes a run, Esc cancels, Space pans while held.
  const keyHandlersRef = useRef({
    down: (_event: KeyboardEvent) => {},
    up: (_event: KeyboardEvent) => {},
  })
  useEffect(() => {
    keyHandlersRef.current = {
      down: (event) => {
        if (disabled || isTypingTarget(event.target)) return
        if (event.key === ' ' || event.code === 'Space') {
          const container = containerRef.current
          const target = event.target
          const onCanvas =
            target === document.body ||
            (target instanceof Node && container !== null && container.contains(target))
          if (!onCanvas) return
          event.preventDefault()
          setSpaceHeld(true)
          return
        }
        if (event.key === 'Enter' && activeRun) {
          event.preventDefault()
          setRun(null)
          return
        }
        if (event.key === 'Escape') {
          if (activeRun) setRun(null)
          else if (measure) setMeasure(null)
          else if (calibrationStart) setCalibrationStart(null)
          else if (selection) onSelect(null)
        }
      },
      up: (event) => {
        if (event.key === ' ' || event.code === 'Space') setSpaceHeld(false)
      },
    }
  })
  useEffect(() => {
    const down = (event: KeyboardEvent) => keyHandlersRef.current.down(event)
    const up = (event: KeyboardEvent) => keyHandlersRef.current.up(event)
    const blur = () => setSpaceHeld(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  const zoomByButton = (factor: number) =>
    applyView(zoomAt(view, size.width / 2, size.height / 2, factor))

  // ----- Previews derived from the cursor position -----
  const inverseZoom = 1 / view.zoom
  let cursorSnap: SnapResult | null = null
  let ghost: { p: Point; q: Point; fits: boolean } | null = null
  if (pointer && !dragDoc) {
    if (tool === 'wall' && scale) {
      cursorSnap = snap(pointer.point, runAnchor, pointer.shift)
    } else if (tool === 'measure') {
      cursorSnap = snap(pointer.point, measure && !measure.b ? measure.a : null, pointer.shift)
    } else if (tool === 'calibrate') {
      cursorSnap = snap(pointer.point, calibrationStart, pointer.shift)
    } else if ((tool === 'door' || tool === 'window') && scale) {
      const widthIn = openingDefaults[tool].widthIn
      const placement = placeOpening(pointer.point, widthIn)
      if (placement) {
        const fits = placement.centerIn !== null
        const t =
          placement.centerIn !== null
            ? placement.centerIn / placement.lengthIn
            : projectPointOnSegment(pointer.point, placement.a, placement.b).t
        const [p, q] = openingSegment(placement.a, placement.b, t, widthIn * scale.pixelsPerInch)
        ghost = { p, q, fits }
      }
    }
  }

  const previewLine = (a: Point, b: Point, color: string, label: string | null) => (
    <>
      <line
        x1={a.x}
        y1={a.y}
        x2={b.x}
        y2={b.y}
        stroke="#ffffff"
        strokeWidth={5}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <line
        x1={a.x}
        y1={a.y}
        x2={b.x}
        y2={b.y}
        stroke={color}
        strokeWidth={2}
        strokeDasharray="6 4"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {label && (
        <PlanLabel
          x={labelAnchor(a, b, 14 * inverseZoom).x}
          y={labelAnchor(a, b, 14 * inverseZoom).y}
          inverseZoom={inverseZoom}
          text={label}
          color={color}
        />
      )}
    </>
  )

  const lengthLabel = (a: Point, b: Point): string | null =>
    scale ? formatRealLength(pixelsToInches(distance(a, b), scale), system) : null

  const measureEnd = measure ? (measure.b ?? cursorSnap?.point ?? null) : null

  const tap = touchLike ? 'Tap' : 'Click'
  let hint = touchLike ? TOUCH_HINTS[tool] : HINTS[tool]
  if (tool === 'wall' && activeRun) {
    hint = touchLike
      ? 'Tap the next corner. Tap the last point again or use Finish run to end.'
      : 'Click the next corner. Click the last point again, double-click or press Enter to finish. Esc cancels.'
  } else if (tool === 'calibrate' && calibrationStart) {
    hint = `Now ${tap.toLowerCase()} the other end of that dimension.`
  } else if (tool === 'calibrate' && calibrateIntent === 'check') {
    hint = `Checking the scale: ${tap.toLowerCase()} one end of a second dimension you know.`
  } else if (tool === 'measure' && measure && !measure.b) {
    hint = `${tap} the second point.`
  } else if (tool === 'measure' && measure?.b && scale) {
    hint = `Distance: ${formatRealLength(pixelsToInches(distance(measure.a, measure.b), scale), system)}. ${tap} to measure again.`
  }

  // The magnifier: shows what is under the finger, where the point will land.
  const dragNode =
    touchPoint?.nodeId && dragDoc ? (nodeById.get(touchPoint.nodeId) ?? null) : null
  const loupeTarget: Point | null = touchPoint
    ? (dragNode ?? cursorSnap?.point ?? pointer?.point ?? null)
    : null
  const loupeZoom = Math.min(view.zoom * LOUPE_MAGNIFICATION, 60)
  let loupeLeft = 0
  let loupeTop = 0
  if (touchPoint) {
    const gap = 28
    loupeLeft = touchPoint.x - LOUPE_SIZE / 2
    loupeTop = touchPoint.y - LOUPE_SIZE - gap
    if (loupeTop < 8) {
      // No room above the finger: sit beside it instead.
      loupeTop = Math.max(8, touchPoint.y - LOUPE_SIZE / 2)
      loupeLeft =
        touchPoint.x > size.width / 2
          ? touchPoint.x - LOUPE_SIZE - gap * 2
          : touchPoint.x + gap * 2
    }
    loupeLeft = Math.min(Math.max(8, loupeLeft), Math.max(8, size.width - LOUPE_SIZE - 8))
    loupeTop = Math.min(Math.max(8, loupeTop), Math.max(8, size.height - LOUPE_SIZE - 8))
  }
  const loupeAnchor =
    tool === 'wall'
      ? runAnchor
      : tool === 'measure' && measure && !measure.b
        ? measure.a
        : tool === 'calibrate'
          ? calibrationStart
          : null

  const cursor = panning
    ? 'grabbing'
    : spaceHeld
      ? 'grab'
      : tool === 'select'
        ? 'default'
        : 'crosshair'

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl bg-zinc-100 blueprint-grid">
      <div
        ref={containerRef}
        tabIndex={0}
        role="application"
        aria-label={`Plan tracing canvas showing ${planLabel}. ${liveDoc.walls.length} walls and ${liveDoc.openings.length} openings traced. Tracing needs a mouse, pen or touch; traced items can be edited from the list of traced walls.`}
        className="absolute inset-0 touch-none select-none rounded-xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
        style={{ cursor }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse' && !gestureRef.current) setPointer(null)
        }}
        onMouseDown={(event) => {
          if (event.button === 1) event.preventDefault()
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        {planUrl && (
          <img
            src={planUrl}
            alt=""
            draggable={false}
            className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left bg-white shadow-sm"
            style={{
              width: planWidth,
              height: planHeight,
              opacity: planOpacity,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            }}
          />
        )}
        <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
          <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
            {!planUrl && (
              <rect
                x={0}
                y={0}
                width={planWidth}
                height={planHeight}
                fill="#ffffff"
                fillOpacity={0.6}
                stroke="#a1a1aa"
                strokeWidth={1.5}
                strokeDasharray="8 6"
                vectorEffect="non-scaling-stroke"
              />
            )}

            <TracingLayer
              doc={liveDoc}
              zoom={view.zoom}
              selection={selection}
              system={system}
              issues={openingIssues}
              interactive={tool === 'select'}
              hitPx={hitPx}
            />

            <g pointerEvents="none">
              {tool === 'wall' && runAnchor && cursorSnap &&
                previewLine(runAnchor, cursorSnap.point, WALL_COLOR, lengthLabel(runAnchor, cursorSnap.point))}
              {tool === 'wall' && runAnchor && (
                <circle
                  cx={runAnchor.x}
                  cy={runAnchor.y}
                  r={5 * inverseZoom}
                  fill={WALL_COLOR}
                  stroke="#ffffff"
                  strokeWidth={1.5 * inverseZoom}
                />
              )}

              {tool === 'measure' && measure && measureEnd &&
                previewLine(measure.a, measureEnd, '#0f766e', lengthLabel(measure.a, measureEnd))}

              {tool === 'calibrate' && calibrationStart && cursorSnap &&
                previewLine(
                  calibrationStart,
                  cursorSnap.point,
                  '#7c3aed',
                  calibrateIntent === 'check'
                    ? (lengthLabel(calibrationStart, cursorSnap.point) ?? 'Second dimension')
                    : 'Known dimension',
                )}
              {tool === 'calibrate' && calibrationStart && (
                <circle
                  cx={calibrationStart.x}
                  cy={calibrationStart.y}
                  r={5 * inverseZoom}
                  fill="#7c3aed"
                  stroke="#ffffff"
                  strokeWidth={1.5 * inverseZoom}
                />
              )}

              {ghost && (
                <line
                  x1={ghost.p.x}
                  y1={ghost.p.y}
                  x2={ghost.q.x}
                  y2={ghost.q.y}
                  stroke={ghost.fits ? (tool === 'door' ? DOOR_COLOR : WINDOW_COLOR) : ISSUE_COLOR}
                  strokeOpacity={0.75}
                  strokeWidth={7}
                  strokeDasharray={ghost.fits ? undefined : '5 3'}
                  vectorEffect="non-scaling-stroke"
                />
              )}

              {cursorSnap && (
                <circle
                  cx={cursorSnap.point.x}
                  cy={cursorSnap.point.y}
                  r={(cursorSnap.kind === 'node' ? 8 : cursorSnap.kind === 'wall' ? 6 : 3.5) * inverseZoom}
                  fill={cursorSnap.kind === 'free' || cursorSnap.kind === 'angle' ? '#18181b' : 'none'}
                  stroke="#18181b"
                  strokeWidth={(cursorSnap.kind === 'node' ? 2 : 1.5) * inverseZoom}
                />
              )}
            </g>
          </g>
        </svg>
      </div>

      {touchPoint && loupeTarget && (
        <div
          aria-hidden="true"
          data-testid="plan-loupe"
          className="pointer-events-none absolute z-10 overflow-hidden rounded-full border-2 border-zinc-900 bg-zinc-100 shadow-lg"
          style={{ left: loupeLeft, top: loupeTop, width: LOUPE_SIZE, height: LOUPE_SIZE }}
        >
          {planUrl && (
            <img
              src={planUrl}
              alt=""
              draggable={false}
              className="absolute left-0 top-0 max-w-none origin-top-left bg-white"
              style={{
                width: planWidth,
                height: planHeight,
                opacity: planOpacity,
                transform: `translate(${LOUPE_SIZE / 2 - loupeTarget.x * loupeZoom}px, ${LOUPE_SIZE / 2 - loupeTarget.y * loupeZoom}px) scale(${loupeZoom})`,
              }}
            />
          )}
          <svg className="absolute inset-0 h-full w-full">
            <g
              transform={`translate(${LOUPE_SIZE / 2 - loupeTarget.x * loupeZoom} ${LOUPE_SIZE / 2 - loupeTarget.y * loupeZoom}) scale(${loupeZoom})`}
            >
              <TracingLayer
                doc={liveDoc}
                zoom={loupeZoom}
                selection={null}
                system={system}
                issues={openingIssues}
                interactive={false}
                hitPx={0}
              />
              {loupeAnchor && (
                <line
                  x1={loupeAnchor.x}
                  y1={loupeAnchor.y}
                  x2={loupeTarget.x}
                  y2={loupeTarget.y}
                  stroke={WALL_COLOR}
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
            <line x1={LOUPE_SIZE / 2} y1={LOUPE_SIZE / 2 - 14} x2={LOUPE_SIZE / 2} y2={LOUPE_SIZE / 2 + 14} stroke="#18181b" strokeWidth={1.5} />
            <line x1={LOUPE_SIZE / 2 - 14} y1={LOUPE_SIZE / 2} x2={LOUPE_SIZE / 2 + 14} y2={LOUPE_SIZE / 2} stroke="#18181b" strokeWidth={1.5} />
            <circle
              cx={LOUPE_SIZE / 2}
              cy={LOUPE_SIZE / 2}
              r={cursorSnap?.kind === 'node' || cursorSnap?.kind === 'wall' ? 9 : 4}
              fill="none"
              stroke={cursorSnap?.kind === 'node' || cursorSnap?.kind === 'wall' ? WALL_COLOR : '#18181b'}
              strokeWidth={2}
            />
          </svg>
        </div>
      )}

      <div
        role="status"
        className="pointer-events-none absolute inset-x-2 top-2 flex justify-center sm:inset-x-3 sm:top-3"
      >
        <div className="pointer-events-auto flex max-w-full items-center gap-3 rounded-lg border border-zinc-200/80 bg-white/95 px-3 py-1.5 text-sm text-zinc-800 shadow-xs">
          <span>{hint}</span>
          {activeRun && (
            <button
              type="button"
              onClick={finishRun}
              className="flex min-h-11 shrink-0 cursor-pointer items-center rounded-md border border-zinc-300 bg-white px-3 font-medium text-zinc-900 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 lg:min-h-8 lg:px-2"
            >
              Finish run
            </button>
          )}
        </div>
      </div>

      <div
        className="absolute right-2 flex items-center gap-0.5 rounded-lg border border-zinc-200/80 bg-white/95 p-0.5 shadow-xs sm:right-3"
        style={{ bottom: bottomInset + 12 }}
        role="group"
        aria-label="Zoom"
      >
        <CanvasButton label="Zoom out" onClick={() => zoomByButton(1 / 1.3)}>
          <ZoomOut className="h-4 w-4" />
        </CanvasButton>
        <span
          className="min-w-12 text-center text-sm font-medium tabular-nums text-zinc-700"
          aria-label={`Zoom ${Math.round(view.zoom * 100)} percent`}
        >
          {Math.round(view.zoom * 100)}%
        </span>
        <CanvasButton label="Zoom in" onClick={() => zoomByButton(1.3)}>
          <ZoomIn className="h-4 w-4" />
        </CanvasButton>
        <CanvasButton label="Fit plan to screen" onClick={() => setUserView(null)}>
          <Maximize className="h-4 w-4" />
        </CanvasButton>
      </div>
    </div>
  )
}

function CanvasButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        'flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-zinc-700 transition-colors lg:h-9 lg:w-9',
        'hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600',
      )}
    >
      {children}
    </button>
  )
}

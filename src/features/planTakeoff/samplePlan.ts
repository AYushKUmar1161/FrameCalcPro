import type { MeasurementSystem } from '../../types/project'
import { PlanLoadError, type LoadedPlan } from './planLoader'

/**
 * A procedurally drawn single-storey house, 40 ft x 28 ft, used to try the
 * takeoff without a file. Everything is laid out in feet and drawn at a fixed
 * pixel density, so the labelled dimensions are true to the drawing.
 */
const PIXELS_PER_FOOT = 26
const HOUSE_WIDTH_FT = 40
const HOUSE_DEPTH_FT = 28
const MARGIN_LEFT = 190
const MARGIN_TOP = 190
const MARGIN_RIGHT = 150
const MARGIN_BOTTOM = 220
const EXTERIOR_FT = 0.5
const INTERIOR_FT = 0.375

const INK = '#18181b'
const SOFT_INK = '#52525b'
const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif'

type WallSpec = [x1: number, y1: number, x2: number, y2: number, thickness: number]

const WALLS: WallSpec[] = [
  [0, 0, 40, 0, EXTERIOR_FT],
  [40, 0, 40, 28, EXTERIOR_FT],
  [40, 28, 0, 28, EXTERIOR_FT],
  [0, 28, 0, 0, EXTERIOR_FT],
  [24, 0, 24, 28, INTERIOR_FT],
  [24, 16, 40, 16, INTERIOR_FT],
  [14, 16, 14, 28, INTERIOR_FT],
  [14, 20, 24, 20, INTERIOR_FT],
]

interface OpeningSpec {
  type: 'door' | 'window'
  /** 'h' = in a horizontal wall at y = at; 'v' = in a vertical wall at x = at. */
  axis: 'h' | 'v'
  at: number
  from: number
  to: number
  thickness: number
  /** Side the door swings to: +1 = right / down, -1 = left / up. */
  swing?: 1 | -1
}

const OPENINGS: OpeningSpec[] = [
  { type: 'door', axis: 'h', at: 28, from: 5, to: 8, thickness: EXTERIOR_FT, swing: -1 },
  { type: 'door', axis: 'v', at: 24, from: 12, to: 14 + 2 / 3, thickness: INTERIOR_FT, swing: 1 },
  { type: 'door', axis: 'v', at: 24, from: 16.75, to: 19 + 5 / 12, thickness: INTERIOR_FT, swing: 1 },
  { type: 'door', axis: 'h', at: 20, from: 18, to: 20.5, thickness: INTERIOR_FT, swing: 1 },
  { type: 'window', axis: 'h', at: 0, from: 8, to: 14, thickness: EXTERIOR_FT },
  { type: 'window', axis: 'h', at: 0, from: 29, to: 35, thickness: EXTERIOR_FT },
  { type: 'window', axis: 'v', at: 0, from: 6, to: 10, thickness: EXTERIOR_FT },
  { type: 'window', axis: 'v', at: 0, from: 20, to: 23, thickness: EXTERIOR_FT },
  { type: 'window', axis: 'v', at: 40, from: 5, to: 9, thickness: EXTERIOR_FT },
  { type: 'window', axis: 'v', at: 40, from: 20, to: 24, thickness: EXTERIOR_FT },
  { type: 'window', axis: 'h', at: 28, from: 30, to: 34, thickness: EXTERIOR_FT },
  { type: 'window', axis: 'h', at: 28, from: 18, to: 20, thickness: EXTERIOR_FT },
]

const ROOMS: { name: string; x: number; y: number; w?: number; d?: number }[] = [
  { name: 'LIVING ROOM', x: 12, y: 8, w: 24, d: 16 },
  { name: 'BEDROOM 1', x: 32, y: 8, w: 16, d: 16 },
  { name: 'KITCHEN', x: 7, y: 22, w: 14, d: 12 },
  { name: 'HALL', x: 19, y: 18 },
  { name: 'BATH', x: 19, y: 24.4, w: 10, d: 8 },
  { name: 'BEDROOM 2', x: 32, y: 22, w: 16, d: 12 },
]

const px = (feet: number) => MARGIN_LEFT + feet * PIXELS_PER_FOOT
const py = (feet: number) => MARGIN_TOP + feet * PIXELS_PER_FOOT

function dimensionLabel(feet: number, system: MeasurementSystem): string {
  if (system === 'metric') return `${(feet * 0.3048).toFixed(2)} m`
  const whole = Math.floor(feet)
  const inches = Math.round((feet - whole) * 12)
  return `${whole}'-${inches}"`
}

/** The overall width as labelled on the sample, for the calibration hint. */
export function samplePlanReferenceLabel(system: MeasurementSystem): string {
  return dimensionLabel(HOUSE_WIDTH_FT, system)
}

function drawWalls(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = INK
  for (const [x1, y1, x2, y2, thickness] of WALLS) {
    const half = (thickness * PIXELS_PER_FOOT) / 2
    const left = Math.min(px(x1), px(x2)) - half
    const top = Math.min(py(y1), py(y2)) - half
    const width = Math.abs(px(x2) - px(x1)) + half * 2
    const height = Math.abs(py(y2) - py(y1)) + half * 2
    ctx.fillRect(left, top, width, height)
  }
}

function drawOpening(ctx: CanvasRenderingContext2D, opening: OpeningSpec) {
  const half = (opening.thickness * PIXELS_PER_FOOT) / 2
  const horizontal = opening.axis === 'h'
  const start = horizontal ? px(opening.from) : py(opening.from)
  const end = horizontal ? px(opening.to) : py(opening.to)
  const line = horizontal ? py(opening.at) : px(opening.at)
  const span = end - start

  // Cut the wall.
  ctx.fillStyle = '#ffffff'
  if (horizontal) ctx.fillRect(start, line - half - 1, span, half * 2 + 2)
  else ctx.fillRect(line - half - 1, start, half * 2 + 2, span)

  ctx.strokeStyle = INK
  ctx.lineWidth = 1.5
  if (opening.type === 'window') {
    ctx.beginPath()
    if (horizontal) {
      ctx.rect(start, line - half, span, half * 2)
      ctx.moveTo(start, line)
      ctx.lineTo(end, line)
    } else {
      ctx.rect(line - half, start, half * 2, span)
      ctx.moveTo(line, start)
      ctx.lineTo(line, end)
    }
    ctx.stroke()
    return
  }

  const swing = opening.swing ?? 1
  ctx.beginPath()
  if (horizontal) {
    // Hinge at the start of the span; leaf opens perpendicular to the wall.
    ctx.moveTo(start, line)
    ctx.lineTo(start, line + swing * span)
    ctx.stroke()
    ctx.beginPath()
    ctx.lineWidth = 1
    ctx.arc(start, line, span, (swing * Math.PI) / 2, 0, swing === 1)
  } else {
    ctx.moveTo(line, start)
    ctx.lineTo(line + swing * span, start)
    ctx.stroke()
    ctx.beginPath()
    ctx.lineWidth = 1
    ctx.arc(line, start, span, swing === 1 ? 0 : Math.PI, Math.PI / 2, swing === -1)
  }
  ctx.stroke()
}

function drawTick(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.beginPath()
  ctx.moveTo(x - 5, y + 5)
  ctx.lineTo(x + 5, y - 5)
  ctx.stroke()
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  vertical: boolean,
) {
  ctx.save()
  ctx.translate(x, y)
  if (vertical) ctx.rotate(-Math.PI / 2)
  ctx.font = `500 14px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const width = ctx.measureText(text).width + 12
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(-width / 2, -10, width, 20)
  ctx.fillStyle = INK
  ctx.fillText(text, 0, 1)
  ctx.restore()
}

/** A horizontal dimension string between feet positions, at pixel row `y`. */
function drawHorizontalDimension(
  ctx: CanvasRenderingContext2D,
  stops: number[],
  y: number,
  towardsFeetY: number,
  system: MeasurementSystem,
) {
  ctx.strokeStyle = SOFT_INK
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(px(stops[0]), y)
  ctx.lineTo(px(stops[stops.length - 1]), y)
  ctx.stroke()
  const edge = py(towardsFeetY)
  const gap = edge > y ? -12 : 12
  for (const stop of stops) {
    ctx.beginPath()
    ctx.moveTo(px(stop), y + Math.sign(gap) * 8)
    ctx.lineTo(px(stop), edge + gap)
    ctx.stroke()
    drawTick(ctx, px(stop), y)
  }
  for (let i = 0; i < stops.length - 1; i++) {
    drawLabel(
      ctx,
      dimensionLabel(stops[i + 1] - stops[i], system),
      (px(stops[i]) + px(stops[i + 1])) / 2,
      y,
      false,
    )
  }
}

function drawVerticalDimension(
  ctx: CanvasRenderingContext2D,
  stops: number[],
  x: number,
  towardsFeetX: number,
  system: MeasurementSystem,
) {
  ctx.strokeStyle = SOFT_INK
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x, py(stops[0]))
  ctx.lineTo(x, py(stops[stops.length - 1]))
  ctx.stroke()
  const edge = px(towardsFeetX)
  const gap = edge > x ? -12 : 12
  for (const stop of stops) {
    ctx.beginPath()
    ctx.moveTo(x + Math.sign(gap) * 8, py(stop))
    ctx.lineTo(edge + gap, py(stop))
    ctx.stroke()
    drawTick(ctx, x, py(stop))
  }
  for (let i = 0; i < stops.length - 1; i++) {
    drawLabel(
      ctx,
      dimensionLabel(stops[i + 1] - stops[i], system),
      x,
      (py(stops[i]) + py(stops[i + 1])) / 2,
      true,
    )
  }
}

function drawRooms(ctx: CanvasRenderingContext2D, system: MeasurementSystem) {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const room of ROOMS) {
    ctx.fillStyle = INK
    ctx.font = `600 15px ${FONT}`
    ctx.fillText(room.name, px(room.x), py(room.y))
    if (room.w && room.d) {
      ctx.fillStyle = SOFT_INK
      ctx.font = `400 12px ${FONT}`
      ctx.fillText(
        `${dimensionLabel(room.w, system)} x ${dimensionLabel(room.d, system)}`,
        px(room.x),
        py(room.y) + 20,
      )
    }
  }
}

function drawScaleBar(ctx: CanvasRenderingContext2D, system: MeasurementSystem, y: number) {
  const unitFeet = system === 'imperial' ? 5 : 1 / 0.3048
  const unitLabel = (i: number) => (system === 'imperial' ? `${i * 5}'` : `${i} m`)
  const segments = system === 'imperial' ? 2 : 3
  const x0 = px(0)
  ctx.strokeStyle = INK
  ctx.lineWidth = 1
  ctx.font = `500 12px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (let i = 0; i < segments; i++) {
    const left = x0 + i * unitFeet * PIXELS_PER_FOOT
    ctx.fillStyle = i % 2 === 0 ? INK : '#ffffff'
    ctx.fillRect(left, y, unitFeet * PIXELS_PER_FOOT, 8)
    ctx.strokeRect(left, y, unitFeet * PIXELS_PER_FOOT, 8)
  }
  ctx.fillStyle = INK
  for (let i = 0; i <= segments; i++) {
    ctx.fillText(unitLabel(i), x0 + i * unitFeet * PIXELS_PER_FOOT, y + 13)
  }
}

/** Draws the sample plan and returns it as a PNG raster. */
export async function renderSamplePlan(system: MeasurementSystem): Promise<LoadedPlan> {
  const width = MARGIN_LEFT + HOUSE_WIDTH_FT * PIXELS_PER_FOOT + MARGIN_RIGHT
  const height = MARGIN_TOP + HOUSE_DEPTH_FT * PIXELS_PER_FOOT + MARGIN_BOTTOM
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new PlanLoadError('failed')

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#d4d4d8'
  ctx.lineWidth = 1
  ctx.strokeRect(20.5, 20.5, width - 41, height - 41)

  drawWalls(ctx)
  for (const opening of OPENINGS) drawOpening(ctx, opening)
  drawRooms(ctx, system)

  drawHorizontalDimension(ctx, [0, 24, 40], py(0) - 55, 0, system)
  drawHorizontalDimension(ctx, [0, 40], py(0) - 110, 0, system)
  drawHorizontalDimension(ctx, [0, 14, 24, 40], py(HOUSE_DEPTH_FT) + 55, HOUSE_DEPTH_FT, system)
  drawVerticalDimension(ctx, [0, 16, 28], px(0) - 55, 0, system)
  drawVerticalDimension(ctx, [0, 28], px(0) - 110, 0, system)
  drawVerticalDimension(ctx, [0, 16, 28], px(HOUSE_WIDTH_FT) + 55, HOUSE_WIDTH_FT, system)

  drawScaleBar(ctx, system, py(HOUSE_DEPTH_FT) + 120)

  ctx.textAlign = 'right'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = INK
  ctx.font = `700 18px ${FONT}`
  ctx.fillText('SAMPLE FLOOR PLAN', width - 44, height - 74)
  ctx.fillStyle = SOFT_INK
  ctx.font = `400 12px ${FONT}`
  ctx.fillText('Built-in demo drawing. Dimensions are to wall centrelines.', width - 44, height - 54)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new PlanLoadError('failed'))),
      'image/png',
    )
  })
  return {
    blob,
    meta: { kind: 'sample', fileName: 'Sample floor plan', width, height },
  }
}

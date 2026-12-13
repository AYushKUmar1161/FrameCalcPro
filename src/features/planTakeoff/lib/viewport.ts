import type { Point } from './types'

/** Screen position = plan position * zoom + (x, y). */
export interface View {
  zoom: number
  x: number
  y: number
}

export const MIN_ZOOM = 0.02
export const MAX_ZOOM = 40

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/** Centres the plan in the viewport with some padding. */
export function fitView(
  viewportWidth: number,
  viewportHeight: number,
  planWidth: number,
  planHeight: number,
  padding = 24,
): View {
  if (!(viewportWidth > 0 && viewportHeight > 0 && planWidth > 0 && planHeight > 0)) {
    return { zoom: 1, x: 0, y: 0 }
  }
  const availableWidth = Math.max(1, viewportWidth - padding * 2)
  const availableHeight = Math.max(1, viewportHeight - padding * 2)
  const zoom = clampZoom(
    Math.min(availableWidth / planWidth, availableHeight / planHeight),
  )
  return {
    zoom,
    x: (viewportWidth - planWidth * zoom) / 2,
    y: (viewportHeight - planHeight * zoom) / 2,
  }
}

/** Zooms by `factor` keeping the plan point under (screenX, screenY) fixed. */
export function zoomAt(
  view: View,
  screenX: number,
  screenY: number,
  factor: number,
): View {
  const zoom = clampZoom(view.zoom * factor)
  const ratio = zoom / view.zoom
  return {
    zoom,
    x: screenX - (screenX - view.x) * ratio,
    y: screenY - (screenY - view.y) * ratio,
  }
}

export function panBy(view: View, dx: number, dy: number): View {
  return { zoom: view.zoom, x: view.x + dx, y: view.y + dy }
}

export function screenToPlan(view: View, screenX: number, screenY: number): Point {
  return { x: (screenX - view.x) / view.zoom, y: (screenY - view.y) / view.zoom }
}

export function planToScreen(view: View, point: Point): Point {
  return { x: point.x * view.zoom + view.x, y: point.y * view.zoom + view.y }
}

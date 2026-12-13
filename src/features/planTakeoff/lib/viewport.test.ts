import { describe, expect, it } from 'vitest'
import {
  MAX_ZOOM,
  MIN_ZOOM,
  fitView,
  panBy,
  planToScreen,
  screenToPlan,
  zoomAt,
} from './viewport'

describe('viewport', () => {
  it('fits and centres a plan', () => {
    const view = fitView(1000, 600, 2000, 1000, 0)
    expect(view.zoom).toBe(0.5)
    expect(view.x).toBe(0)
    expect(view.y).toBe(50)
  })

  it('falls back to identity before the viewport is measured', () => {
    expect(fitView(0, 0, 2000, 1000)).toEqual({ zoom: 1, x: 0, y: 0 })
    expect(fitView(800, 600, 0, 0)).toEqual({ zoom: 1, x: 0, y: 0 })
  })

  it('keeps the point under the cursor fixed while zooming', () => {
    const view = { zoom: 0.5, x: 40, y: -20 }
    const before = screenToPlan(view, 300, 200)
    const zoomed = zoomAt(view, 300, 200, 1.7)
    const after = screenToPlan(zoomed, 300, 200)
    expect(zoomed.zoom).toBeCloseTo(0.85)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('clamps zoom at both ends without drifting', () => {
    const view = { zoom: 1, x: 0, y: 0 }
    expect(zoomAt(view, 10, 10, 1e9).zoom).toBe(MAX_ZOOM)
    expect(zoomAt(view, 10, 10, 1e-9).zoom).toBe(MIN_ZOOM)
    const max = zoomAt(view, 10, 10, 1e9)
    expect(zoomAt(max, 10, 10, 2)).toEqual(max)
  })

  it('pans and converts both ways', () => {
    const view = panBy({ zoom: 2, x: 10, y: 10 }, 5, -5)
    expect(view).toEqual({ zoom: 2, x: 15, y: 5 })
    const screen = planToScreen(view, { x: 100, y: 50 })
    expect(screen).toEqual({ x: 215, y: 105 })
    expect(screenToPlan(view, screen.x, screen.y)).toEqual({ x: 100, y: 50 })
  })
})

// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Project } from '../../types/project'
import { PlanTakeoffWorkspace } from './PlanTakeoffWorkspace'
import { createEmptyDoc } from './lib/doc'
import { parseSession, serializeSession } from './lib/sessionCodec'
import { createTestProject } from './lib/testUtils'
import type { StoredSession } from './lib/types'

const STORAGE_KEY = 'framecalcpro_plan_takeoff_v1:project-1'

/** A session with a plan remembered by name only: no scale, nothing traced. */
function storedSession(): StoredSession {
  return {
    version: 1,
    doc: createEmptyDoc(96),
    plan: { kind: 'image', fileName: 'ground-floor.png', width: 800, height: 600 },
    links: { walls: {}, openings: {} },
    angleSnap: true,
    planOpacity: 1,
  }
}

beforeAll(() => {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  if (typeof globalThis.PointerEvent === 'undefined') {
    class PointerEventPolyfill extends MouseEvent {
      pointerId: number
      pointerType: string
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init)
        this.pointerId = init.pointerId ?? 1
        this.pointerType = init.pointerType ?? 'mouse'
      }
    }
    vi.stubGlobal('PointerEvent', PointerEventPolyfill)
  }
  // jsdom does not implement pointer capture.
  HTMLElement.prototype.setPointerCapture = () => {}
  HTMLElement.prototype.releasePointerCapture = () => {}
  HTMLElement.prototype.hasPointerCapture = () => false
})

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
})

function renderWorkspace(project: Project = createTestProject()) {
  const onSaveProject = vi.fn<(project: Project) => void>()
  const onToast = vi.fn()
  const view = render(
    <MemoryRouter>
      <PlanTakeoffWorkspace project={project} onSaveProject={onSaveProject} onToast={onToast} />
    </MemoryRouter>,
  )
  return { ...view, onSaveProject, onToast }
}

/** With an unmeasured (0 x 0) viewport the view is identity: client px = plan px. */
function click(canvas: HTMLElement, x: number, y: number) {
  const init = { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y }
  fireEvent.pointerMove(canvas, init)
  fireEvent.pointerDown(canvas, init)
  fireEvent.pointerUp(canvas, init)
}

describe('PlanTakeoffWorkspace', () => {
  it('shows the empty state with a file picker and sample plan before any plan is loaded', () => {
    renderWorkspace()
    expect(screen.getByText('Drop a floor plan here')).toBeTruthy()
    expect(screen.getByRole('button', { name: /choose a file/i })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /use sample plan/i }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('toolbar')).toBeNull()
    const apply = screen.getByRole('button', { name: /trace walls to add them/i })
    expect((apply as HTMLButtonElement).disabled).toBe(true)
  })

  it('rejects an unsupported file with a readable error', async () => {
    renderWorkspace()
    const input = screen.getByLabelText('Choose a floor plan file')
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    fireEvent.change(input, { target: { files: [file] } })
    expect(await screen.findByText(/file type is not supported/i)).toBeTruthy()
  })

  it('calibrates, traces a closed room, places a door and applies it to the project', async () => {
    localStorage.setItem(STORAGE_KEY, serializeSession(storedSession()))
    const { onSaveProject } = renderWorkspace()

    // The plan image is not in IndexedDB (unavailable here), so only the tracing is restored.
    expect(await screen.findByText('Re-open the plan to see it')).toBeTruthy()
    expect(screen.getByText('Scale not set')).toBeTruthy()
    expect(screen.getByRole('button', { name: /trace walls \(w\)/i }).getAttribute('aria-disabled')).toBe('true')

    const canvas = screen.getByRole('application')

    // Calibrate: 240 px along a known 20 ft dimension => 1 px per inch.
    click(canvas, 100, 100)
    click(canvas, 340, 100)
    const dialog = await screen.findByRole('dialog')
    const lengthInput = within(dialog).getByLabelText(/real length/i)
    fireEvent.change(lengthInput, { target: { value: 'nonsense' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Set scale' }))
    expect(within(dialog).getByRole('alert').textContent).toMatch(/enter the real length/i)
    fireEvent.change(lengthInput, { target: { value: `20'` } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Set scale' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('Scale not set')).toBeNull()

    // The wall tool is selected automatically after calibrating.
    expect(screen.getByRole('button', { name: /trace walls \(w\)/i }).getAttribute('aria-pressed')).toBe('true')

    // Trace a 20 ft x 16 ft room and close the loop on the first corner.
    click(canvas, 100, 100)
    click(canvas, 340, 100)
    click(canvas, 340, 292)
    click(canvas, 100, 292)
    click(canvas, 103, 102) // within snap range of the first corner

    const list = screen.getByText('Traced walls').closest('div[class*="rounded-xl"]') as HTMLElement
    expect(within(list).getByText('Wall 4')).toBeTruthy()
    expect(within(list).queryByText('Wall 5')).toBeNull()
    expect(within(list).getAllByText(`20' 0"`)).toHaveLength(2)
    expect(within(list).getAllByText(`16' 0"`)).toHaveLength(2)
    expect(within(list).getByText(`72' 0"`)).toBeTruthy()
    expect(within(list).getByText('320.0 sq ft')).toBeTruthy()

    // Door tool: click the top wall.
    fireEvent.keyDown(window, { key: 'd' })
    expect(screen.getByRole('button', { name: /place door \(d\)/i }).getAttribute('aria-pressed')).toBe('true')
    click(canvas, 220, 104)
    expect(within(list).getByText('Door 1')).toBeTruthy()

    // Apply (append).
    const apply = screen.getByRole('button', { name: 'Add 4 walls and 1 opening to project' })
    fireEvent.click(apply)
    expect(onSaveProject).toHaveBeenCalledTimes(1)
    const saved = onSaveProject.mock.calls[0][0]
    expect(saved.walls.map((w) => w.length)).toEqual([20, 16, 20, 16])
    expect(saved.walls.map((w) => w.height)).toEqual([8, 8, 8, 8])
    expect(saved.openings).toHaveLength(1)
    expect(saved.openings[0]).toMatchObject({
      type: 'door',
      width: 36,
      height: 80,
      quantity: 1,
      headerSize: '2x8',
      wallId: saved.walls[0].id,
    })
    expect(screen.getByRole('link', { name: /open the estimate/i }).getAttribute('href')).toBe(
      '/projects/project-1/estimate',
    )

    // Undo removes the door; redo brings it back.
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(within(list).queryByText('Door 1')).toBeNull()
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true })
    expect(within(list).getByText('Door 1')).toBeTruthy()

    // The session is persisted for the next visit.
    await waitFor(() => {
      const persisted = parseSession(localStorage.getItem(STORAGE_KEY))
      expect(persisted?.doc.walls).toHaveLength(4)
      expect(persisted?.doc.openings).toHaveLength(1)
      expect(persisted?.doc.scale?.pixelsPerInch).toBe(1)
      expect(Object.keys(persisted?.links.walls ?? {})).toHaveLength(4)
    })
  })

  it('deletes the selected wall with the Delete key and asks before replacing project walls', async () => {
    localStorage.setItem(STORAGE_KEY, serializeSession(storedSession()))
    const project = createTestProject({
      walls: [{ id: 'old', name: 'Old wall', length: 10, height: 8 }],
    })
    const { onSaveProject } = renderWorkspace(project)
    const canvas = await screen.findByRole('application')

    click(canvas, 100, 100)
    click(canvas, 340, 100)
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/real length/i), { target: { value: '20' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Set scale' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    click(canvas, 100, 100)
    click(canvas, 340, 100)
    click(canvas, 340, 292)
    fireEvent.keyDown(window, { key: 'Enter' })

    const list = screen.getByText('Traced walls').closest('div[class*="rounded-xl"]') as HTMLElement
    fireEvent.click(within(list).getByRole('button', { name: /wall 2/i }))
    expect(screen.getByText('Selected wall')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(within(list).queryByText('Wall 2')).toBeNull()
    expect(within(list).getByText('Wall 1')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /replace/i }))
    fireEvent.click(screen.getByRole('button', { name: /replace project walls with 1 wall/i }))
    expect(onSaveProject).not.toHaveBeenCalled()
    const confirm = await screen.findByRole('dialog')
    expect(within(confirm).getByText('1 wall will be removed')).toBeTruthy()
    expect(within(confirm).getByText('Old wall')).toBeTruthy()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Remove and replace' }))
    expect(onSaveProject).toHaveBeenCalledTimes(1)
    expect(onSaveProject.mock.calls[0][0].walls.map((w) => w.name)).toEqual(['Wall 1'])
  })
})

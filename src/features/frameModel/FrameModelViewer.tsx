import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Minus, Plus, RotateCcw, RotateCw, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import type { Project } from '../../types/project'
import { lengthToInches } from '../../utils/units'
import { formatCutLength } from '../cutlist/lib/format'
import { ROLE_LABELS } from '../cutlist/lib/pieces'
import { ROLE_FILL, ROLE_LEGEND } from '../cutlist/lib/roleStyles'
import { loadStoredSession } from '../planTakeoff/storage'
import { createFrameScene, type CameraView, type FrameScene, type FrameView } from './frameScene'
import { layoutWalls, type LayoutKind } from './layout'
import { frameWall, type Member } from './members'

const LAYOUT_NOTE: Record<LayoutKind, string> = {
  traced: 'Walls and openings stand where you traced them on the floor plan.',
  rectangle:
    'Your four walls pair up in length, so they are shown as a rectangle. Trace the floor plan to use the real positions.',
  lineup:
    'The project does not say where these walls meet, so they stand side by side. Trace every wall in Plan Takeoff to see the real layout.',
}

const VIEWS: { id: CameraView; label: string }[] = [
  { id: '3d', label: '3D' },
  { id: 'front', label: 'Front' },
  { id: 'top', label: 'Top' },
]

/** The project's own walls, framed piece by piece in 3D. */
export function FrameModelViewer({ project }: { project: Project }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<FrameScene | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<Member | null>(null)
  const [view, setView] = useState<FrameView>({ wallId: null, sheathing: false, colourByPart: false })

  const model = useMemo(() => {
    const layout = layoutWalls(project, loadStoredSession(project.id))
    const placements = new Map(layout.walls.map((w) => [w.wallId, w]))
    const framed = project.walls.map((wall) => ({ wall, ...frameWall(wall, project, layout.openingAt) }))
    return {
      kind: layout.kind,
      unplaced: framed.flatMap((f) => f.unplaced.map((name) => `${name} (${f.wall.name})`)),
      pieces: framed.reduce((n, f) => n + f.members.filter((m) => m.role !== 'sheathing').length, 0),
      walls: framed.flatMap(({ wall, members }) => {
        const placement = placements.get(wall.id)
        return placement
          ? [{ placement, lengthIn: lengthToInches(wall.length, project.measurementSystem), members }]
          : []
      }),
    }
  }, [project])
  const hasWalls = model.walls.length > 0

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    try {
      sceneRef.current = createFrameScene(host, setSelected, () => setFailed(true))
    } catch {
      // no WebGL here; report it once this effect is done
      queueMicrotask(() => setFailed(true))
    }
    return () => {
      sceneRef.current?.dispose()
      sceneRef.current = null
    }
  }, [hasWalls])

  useEffect(() => sceneRef.current?.setWalls(model.walls), [model])
  useEffect(() => sceneRef.current?.setView(view), [view])

  if (!hasWalls) {
    return (
      <EmptyState
        title="No walls to show yet"
        description="Add walls to this project and they appear here, framed stud by stud."
        action={
          <Link to={`/projects/${project.id}/walls`} className="font-semibold text-brand-700 hover:underline">
            Add walls
          </Link>
        }
      />
    )
  }

  const wallName = (id: string): string => project.walls.find((w) => w.id === id)?.name ?? ''
  const toggle = 'flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-zinc-800'

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-zinc-800">
          Show
          <select
            className="h-11 rounded-lg border border-zinc-300 bg-white px-3 text-base sm:h-9 sm:text-sm"
            value={view.wallId ?? ''}
            onChange={(e) => setView({ ...view, wallId: e.target.value || null })}
          >
            <option value="">All walls</option>
            {project.walls.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <label className={toggle}>
          <input
            type="checkbox"
            className="h-5 w-5 accent-brand-600"
            checked={view.colourByPart}
            onChange={(e) => setView({ ...view, colourByPart: e.target.checked })}
          />
          Colour by part
        </label>
        {project.settings.includeSheathing && (
          <label className={toggle}>
            <input
              type="checkbox"
              className="h-5 w-5 accent-brand-600"
              checked={view.sheathing}
              onChange={(e) => setView({ ...view, sheathing: e.target.checked })}
            />
            Sheathing
          </label>
        )}
        <div role="group" aria-label="Camera" className="flex flex-wrap gap-1.5 sm:ml-auto">
          {VIEWS.map(({ id, label }) => (
            <Button key={id} variant="secondary" onClick={() => sceneRef.current?.look(id)} disabled={failed}>
              {label}
            </Button>
          ))}
        </div>
      </div>

      <div className="relative h-[clamp(300px,46dvh,720px)] sm:h-[clamp(320px,60dvh,720px)] w-full overflow-hidden rounded-2xl border border-zinc-200 bg-[#e9edf2]">
        {failed ? (
          <p role="alert" className="flex h-full items-center justify-center p-6 text-center text-sm text-zinc-700">
            This browser could not start the 3D view. The same pieces are listed wall by wall in the cut list.
          </p>
        ) : (
          <>
            <div
              ref={hostRef}
              data-testid="frame-model"
              role="img"
              aria-label={`3D framing of ${project.name}: ${project.walls.length} walls, ${model.pieces} pieces of lumber drawn`}
              className="absolute inset-0"
            />
            <div role="group" aria-label="Move the camera" className="absolute right-3 bottom-3 flex gap-1.5">
              {(
                [
                  ['Turn left', RotateCcw, 0.4, 1],
                  ['Turn right', RotateCw, -0.4, 1],
                  ['Zoom in', Plus, 0, 0.8],
                  ['Zoom out', Minus, 0, 1.25],
                ] as const
              ).map(([label, Icon, turn, zoom]) => (
                <Button key={label} size="icon" variant="secondary" aria-label={label} onClick={() => sceneRef.current?.nudge(turn, zoom)}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </Button>
              ))}
            </div>
          </>
        )}
        <div aria-live="polite" className="absolute top-3 left-3 max-w-[calc(100%-1.5rem)]">
          {selected && (
            <div className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-white py-2.5 pr-2 pl-3.5 text-sm shadow-sm">
              <div>
                <p className="font-bold text-zinc-900">
                  {selected.role === 'sheathing' ? 'Sheathing' : ROLE_LABELS[selected.role]}
                </p>
                <p className="text-zinc-700 tabular-nums">
                  {selected.sizeLabel}
                  {selected.role !== 'sheathing' &&
                    `, ${formatCutLength(Math.max(selected.sizeAlong, selected.sizeUp), project.measurementSystem)}`}
                </p>
                <p className="text-zinc-600">
                  {wallName(selected.wallId)}
                  {selected.openingName ? `, ${selected.openingName}` : ''}
                </p>
              </div>
              <button
                type="button"
                aria-label="Clear selection"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100"
                onClick={() => {
                  sceneRef.current?.clearSelection()
                  setSelected(null)
                }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      {view.colourByPart && (
        <ul aria-label="Part colours" className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-zinc-700">
          {ROLE_LEGEND.map(({ label, role }) => (
            <li key={role} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-3.5 w-3.5 rounded-sm border border-zinc-400" style={{ background: ROLE_FILL[role] }} />
              {label}
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-1 text-sm text-zinc-600">
        <p>
          {LAYOUT_NOTE[model.kind]}
          {model.kind !== 'traced' && project.openings.length > 0 && ' Openings are spread evenly along their wall.'}
        </p>
        <p>
          The estimate counts a few more studs than you see: it does not subtract studs an opening replaces, and it adds
          corner studs per wall. Select any piece for its size and cut length.
        </p>
        {model.unplaced.length > 0 && (
          <p className="font-medium text-amber-900">
            Not drawn because there is no room on the wall: {model.unplaced.join(', ')}. The estimate still counts them, so
            check these sizes.
          </p>
        )}
      </div>
    </div>
  )
}

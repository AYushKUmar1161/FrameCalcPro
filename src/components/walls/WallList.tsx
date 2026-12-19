import { useState } from 'react'
import { ClipboardList, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import type { MeasurementSystem, Opening, Wall } from '../../types/project'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { EmptyState } from '../ui/EmptyState'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { PageHeader } from '../ui/PageHeader'
import { StatTile } from '../ui/StatTile'
import { generateId } from '../../utils/id'
import { formatNumber } from '../../utils/calculations'
import { checkOpeningFit, validateWallDimensionInput } from '../../utils/validation'
import { getAreaUnitLabel, getDimensionDefaults, getLengthUnitLabel } from '../../utils/units'
import { countLabel } from '../../utils/projectDisplay'

interface WallFormData {
  name: string
  length: string
  height: string
}

interface WallListProps {
  walls: Wall[]
  /** Used to warn before deleting or shrinking a wall that has openings. */
  openings?: Opening[]
  measurementSystem: MeasurementSystem
  onAdd: (wall: Wall) => void
  onUpdate: (wall: Wall) => void
  onDelete: (id: string) => void
  onDuplicate: (wall: Wall) => void
  /** Shown inside another page: the title becomes an h2 and Add is not the primary action. */
  embedded?: boolean
}

const MAX_NAME_LENGTH = 60

export function WallList({
  walls,
  openings = [],
  measurementSystem,
  onAdd,
  onUpdate,
  onDelete,
  onDuplicate,
  embedded = false,
}: WallListProps) {
  const ItemHeading = embedded ? 'h3' : 'h2'
  const [modalOpen, setModalOpen] = useState(false)
  const [editingWall, setEditingWall] = useState<Wall | null>(null)
  const [deleting, setDeleting] = useState<Wall | null>(null)
  const [form, setForm] = useState<WallFormData>({ name: '', length: '', height: '' })
  const [errors, setErrors] = useState<Partial<WallFormData>>({})
  const unit = getLengthUnitLabel(measurementSystem)
  const areaUnit = getAreaUnitLabel(measurementSystem)
  const defaults = getDimensionDefaults(measurementSystem)

  const openAdd = () => {
    setEditingWall(null)
    // Start from the last wall's height: most walls in a project share one.
    const lastHeight = walls.length > 0 ? walls[walls.length - 1].height : defaults.wallHeight
    setForm({ name: `Wall ${walls.length + 1}`, length: '', height: String(lastHeight) })
    setErrors({})
    setModalOpen(true)
  }

  const openEdit = (wall: Wall) => {
    setEditingWall(wall)
    setForm({ name: wall.name, length: String(wall.length), height: String(wall.height) })
    setErrors({})
    setModalOpen(true)
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const next: Partial<WallFormData> = {}
    const name = form.name.trim()
    if (!name) next.name = 'Give the wall a name, like "North wall".'
    else if (name.length > MAX_NAME_LENGTH) next.name = `Keep the name under ${MAX_NAME_LENGTH} characters.`

    const length = validateWallDimensionInput(form.length, 'length', measurementSystem)
    if (!length.valid) next.length = length.message
    const height = validateWallDimensionInput(form.height, 'height', measurementSystem)
    if (!height.valid) next.height = height.message

    // Shrinking a wall must not leave its openings hanging outside it.
    if (editingWall && length.valid && height.valid) {
      const onWall = openings.filter((o) => o.wallId === editingWall.id)
      const resized = { length: length.value, height: height.value }
      for (const opening of onWall) {
        const others = onWall.filter((o) => o.id !== opening.id)
        const fit = checkOpeningFit(opening, resized, measurementSystem, others)
        if (fit.height && !next.height) {
          next.height = `"${opening.name}" would no longer fit. Resize or remove it first.`
        }
        if ((fit.width || fit.quantity) && !next.length) {
          next.length = `The openings on this wall would no longer fit. Resize or remove "${opening.name}" first.`
        }
      }
    }

    setErrors(next)
    if (Object.keys(next).length > 0) return

    const wall: Wall = {
      id: editingWall?.id ?? generateId(),
      name,
      length: length.value,
      height: height.value,
    }
    if (editingWall) onUpdate(wall)
    else onAdd(wall)
    setModalOpen(false)
  }

  const totalLength = walls.reduce((sum, w) => sum + w.length, 0)
  const totalArea = walls.reduce((sum, w) => sum + w.length * w.height, 0)
  const openingsOn = (wallId: string) => openings.filter((o) => o.wallId === wallId)
  const deletingOpenings = deleting ? openingsOn(deleting.id) : []

  const rowActions = (wall: Wall) => (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon" onClick={() => openEdit(wall)} aria-label={`Edit ${wall.name}`}>
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button variant="ghost" size="icon" onClick={() => onDuplicate(wall)} aria-label={`Duplicate ${wall.name}`}>
        <Copy className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setDeleting(wall)}
        aria-label={`Delete ${wall.name}`}
        className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Walls"
        as={embedded ? 'h2' : 'h1'}
        description={`Enter each wall's length and height in ${measurementSystem === 'imperial' ? 'feet' : 'metres'}. Doors and windows are added on the Openings tab.`}
        actions={
          walls.length > 0 ? (
            <Button variant={embedded ? 'secondary' : 'primary'} onClick={openAdd}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add wall
            </Button>
          ) : undefined
        }
      />

      {walls.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" aria-hidden="true" />}
          title="No walls yet"
          titleAs={embedded ? 'h3' : 'h2'}
          description="Add the first wall to start the estimate. You only need a name, a length and a height."
          action={
            <Button size="lg" className="text-sm" onClick={openAdd}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add wall
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <StatTile label="Walls" value={walls.length} />
            <StatTile label="Total length" value={`${formatNumber(totalLength, 1)} ${unit}`} />
            <StatTile label="Gross wall area" value={`${formatNumber(totalArea, 1)} ${areaUnit}`} />
          </div>

          {/* Phones: one card per wall */}
          <ul className="space-y-3 md:hidden">
            {walls.map((wall) => (
              <li key={wall.id} className="rounded-xl border border-zinc-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <ItemHeading className="min-w-0 pt-2 text-base font-semibold text-zinc-900 break-words">
                    {wall.name}
                  </ItemHeading>
                  <div className="-mr-2 shrink-0">{rowActions(wall)}</div>
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <dt className="text-zinc-600">Length</dt>
                    <dd className="font-semibold text-zinc-900 tabular-nums">
                      {formatNumber(wall.length, 2)} {unit}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-600">Height</dt>
                    <dd className="font-semibold text-zinc-900 tabular-nums">
                      {formatNumber(wall.height, 2)} {unit}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-600">Area</dt>
                    <dd className="font-semibold text-zinc-900 tabular-nums">
                      {formatNumber(wall.length * wall.height, 1)} {areaUnit}
                    </dd>
                  </div>
                </dl>
                <p className="mt-2 text-sm text-zinc-600">
                  {countLabel(openingsOn(wall.id).length, 'opening')}
                </p>
              </li>
            ))}
          </ul>

          {/* md and up: table */}
          <div className="hidden overflow-x-auto rounded-xl border border-zinc-200 bg-white md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">Walls in this project</caption>
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-left text-zinc-700">
                  <th scope="col" className="px-4 py-3 font-semibold">Name</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Length ({unit})</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Height ({unit})</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Area ({areaUnit})</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Openings</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {walls.map((wall) => (
                  <tr key={wall.id}>
                    <th scope="row" className="max-w-xs px-4 py-2 text-left font-medium text-zinc-900 break-words">
                      {wall.name}
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums">{formatNumber(wall.length, 2)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatNumber(wall.height, 2)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatNumber(wall.length * wall.height, 1)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{openingsOn(wall.id).length}</td>
                    <td className="px-2 py-1">
                      <div className="flex justify-end">{rowActions(wall)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingWall ? 'Edit wall' : 'Add wall'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="wall-form">
              {editingWall ? 'Save changes' : 'Add wall'}
            </Button>
          </>
        }
      >
        <form id="wall-form" onSubmit={handleSubmit} noValidate className="space-y-4">
          <Input
            label="Name"
            name="wall-name"
            autoComplete="off"
            enterKeyHint="next"
            maxLength={MAX_NAME_LENGTH + 20}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            error={errors.name}
          />
          <Input
            label={`Length (${unit})`}
            name="wall-length"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="next"
            value={form.length}
            onChange={(e) => setForm({ ...form, length: e.target.value })}
            error={errors.length}
            hint="The horizontal run of the wall."
            rightElement={unit}
            data-autofocus={editingWall ? undefined : true}
          />
          <Input
            label={`Height (${unit})`}
            name="wall-height"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            value={form.height}
            onChange={(e) => setForm({ ...form, height: e.target.value })}
            error={errors.height}
            rightElement={unit}
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this wall?"
        confirmLabel={deletingOpenings.length > 0 ? 'Delete wall and openings' : 'Delete wall'}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) onDelete(deleting.id)
          setDeleting(null)
        }}
      >
        {deleting && (
          <>
            <p>
              <strong className="font-semibold text-zinc-900 break-words">{deleting.name}</strong>{' '}
              will be removed from the project.
            </p>
            {deletingOpenings.length > 0 && (
              <p className="mt-2">
                Its {countLabel(deletingOpenings.length, 'opening')} will be deleted too:{' '}
                {deletingOpenings.map((o) => o.name).join(', ')}.
              </p>
            )}
            <p className="mt-2">This cannot be undone.</p>
          </>
        )}
      </ConfirmDialog>
    </div>
  )
}

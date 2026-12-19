import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DoorOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import type { HeaderSize, MeasurementSystem, Opening, Wall } from '../../types/project'
import type { OpeningFramingDetail } from '../../types/estimate'
import { HEADER_ROUGH_OPENING_ALLOWANCE_IN, HEADER_SIZE_OPTIONS } from '../../data/constants'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { EmptyState } from '../ui/EmptyState'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { PageHeader } from '../ui/PageHeader'
import { Select } from '../ui/Select'
import { generateId } from '../../utils/id'
import { formatSizeLabel } from '../../utils/projectDisplay'
import {
  checkOpeningFit,
  validateOpeningCountInput,
  validateOpeningDimensionInput,
} from '../../utils/validation'
import {
  formatLength,
  formatLinear,
  formatSmallLength,
  getDimensionDefaults,
  getSmallLengthUnitLabel,
  smallLengthToInches,
} from '../../utils/units'

interface OpeningFormData {
  type: 'door' | 'window'
  name: string
  wallId: string
  width: string
  height: string
  quantity: string
  headerSize: HeaderSize
}

type FormErrors = Partial<Record<'name' | 'wallId' | 'width' | 'height' | 'quantity', string>>

interface OpeningListProps {
  openings: Opening[]
  walls: Wall[]
  measurementSystem: MeasurementSystem
  openingDetails: OpeningFramingDetail[]
  onAdd: (opening: Opening) => void
  onUpdate: (opening: Opening) => void
  onDelete: (id: string) => void
  /** Where the "add walls first" prompt links to. */
  wallsHref?: string
  /** Shown inside another page: the title becomes an h2 and Add is not the primary action. */
  embedded?: boolean
  /** Replaces the link in the "add a wall first" prompt. */
  onGoToWalls?: () => void
}

const MAX_NAME_LENGTH = 60

export function OpeningList({
  openings,
  walls,
  measurementSystem: system,
  openingDetails,
  onAdd,
  onUpdate,
  onDelete,
  wallsHref = '../walls',
  embedded = false,
  onGoToWalls,
}: OpeningListProps) {
  const ItemHeading = embedded ? 'h3' : 'h2'
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Opening | null>(null)
  const [deleting, setDeleting] = useState<Opening | null>(null)
  const [form, setForm] = useState<OpeningFormData>({
    type: 'door',
    name: '',
    wallId: '',
    width: '',
    height: '',
    quantity: '1',
    headerSize: '2x8',
  })
  const [errors, setErrors] = useState<FormErrors>({})
  const smallUnit = getSmallLengthUnitLabel(system)
  const defaults = getDimensionDefaults(system)
  const hasWalls = walls.length > 0

  const openAdd = (type: 'door' | 'window') => {
    const count = openings.filter((o) => o.type === type).length + 1
    setEditing(null)
    setForm({
      type,
      name: `${type === 'door' ? 'Door' : 'Window'} ${count}`,
      wallId: walls[0]?.id ?? '',
      width: String(type === 'door' ? defaults.doorWidth : defaults.windowWidth),
      height: String(type === 'door' ? defaults.doorHeight : defaults.windowHeight),
      quantity: '1',
      headerSize: type === 'door' ? '2x8' : '2x6',
    })
    setErrors({})
    setModalOpen(true)
  }

  const openEdit = (opening: Opening) => {
    setEditing(opening)
    setForm({
      type: opening.type,
      name: opening.name,
      // An opening whose wall no longer exists must be re-assigned.
      wallId: walls.some((w) => w.id === opening.wallId) ? opening.wallId : '',
      width: String(opening.width),
      height: String(opening.height),
      quantity: String(opening.quantity),
      headerSize: opening.headerSize,
    })
    setErrors({})
    setModalOpen(true)
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const next: FormErrors = {}
    const name = form.name.trim()
    if (!name) next.name = 'Give the opening a name, like "Front door".'
    else if (name.length > MAX_NAME_LENGTH) next.name = `Keep the name under ${MAX_NAME_LENGTH} characters.`

    const wall = walls.find((w) => w.id === form.wallId)
    if (!wall) next.wallId = 'Choose the wall this opening is in.'

    const width = validateOpeningDimensionInput(form.width, 'Width', system)
    if (!width.valid) next.width = width.message
    const height = validateOpeningDimensionInput(form.height, 'Height', system)
    if (!height.valid) next.height = height.message
    const quantity = validateOpeningCountInput(form.quantity)
    if (!quantity.valid) next.quantity = quantity.message

    if (wall && width.valid && height.valid && quantity.valid) {
      const others = openings.filter((o) => o.wallId === wall.id && o.id !== editing?.id)
      const fit = checkOpeningFit(
        { width: width.value, height: height.value, quantity: quantity.value },
        wall,
        system,
        others,
      )
      Object.assign(next, fit)
    }

    setErrors(next)
    if (Object.keys(next).length > 0 || !wall) return

    const opening: Opening = {
      id: editing?.id ?? generateId(),
      type: form.type,
      name,
      wallId: wall.id,
      width: width.value,
      height: height.value,
      quantity: quantity.value,
      headerSize: form.headerSize,
    }
    if (editing) onUpdate(opening)
    else onAdd(opening)
    setModalOpen(false)
  }

  const wallOf = (wallId: string) => walls.find((w) => w.id === wallId)
  const detailOf = (id: string) => openingDetails.find((d) => d.openingId === id)

  // Live rough-opening preview in the dialog, in the project's own unit.
  const previewWidth = validateOpeningDimensionInput(form.width, 'Width', system)
  const previewHeight = validateOpeningDimensionInput(form.height, 'Height', system)
  const roughPreview =
    previewWidth.valid && previewHeight.valid
      ? `${formatSmallLength(smallLengthToInches(previewWidth.value, system) + HEADER_ROUGH_OPENING_ALLOWANCE_IN, system)} × ${formatSmallLength(smallLengthToInches(previewHeight.value, system) + HEADER_ROUGH_OPENING_ALLOWANCE_IN, system)}`
      : null

  const addButtons = (large = false) => (
    <>
      <Button
        variant="secondary"
        size={large ? 'lg' : 'md'}
        className={large ? 'text-sm' : undefined}
        onClick={() => openAdd('window')}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Add window
      </Button>
      <Button
        variant={embedded ? 'secondary' : 'primary'}
        size={large ? 'lg' : 'md'}
        className={large ? 'text-sm' : undefined}
        onClick={() => openAdd('door')}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Add door
      </Button>
    </>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Doors and windows"
        as={embedded ? 'h2' : 'h1'}
        description={`Sizes are in ${system === 'imperial' ? 'inches' : 'millimetres'}. Each opening adds king studs, jack studs, cripples and a header to the estimate.`}
        actions={hasWalls && openings.length > 0 ? addButtons() : undefined}
      />

      {!hasWalls ? (
        <EmptyState
          icon={<DoorOpen className="h-6 w-6" aria-hidden="true" />}
          title="Add a wall first"
          titleAs={embedded ? 'h3' : 'h2'}
          description="Doors and windows belong to a wall, so the project needs at least one wall before you can add openings."
          action={
            onGoToWalls ? (
              <Button size="lg" className="text-sm" onClick={onGoToWalls}>
                Go to walls
              </Button>
            ) : (
              <Link
                to={wallsHref}
                className="inline-flex h-11 items-center rounded-lg bg-zinc-900 px-5 text-sm font-semibold text-white hover:bg-zinc-800"
              >
                Go to walls
              </Link>
            )
          }
        />
      ) : openings.length === 0 ? (
        <EmptyState
          icon={<DoorOpen className="h-6 w-6" aria-hidden="true" />}
          title="No doors or windows yet"
          titleAs={embedded ? 'h3' : 'h2'}
          description="Add openings so the estimate includes their headers and extra studs. A project with no openings is fine too."
          action={addButtons(true)}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 sm:gap-4">
          {openings.map((opening) => {
            const detail = detailOf(opening.id)
            const wall = wallOf(opening.wallId)
            return (
              <li key={opening.id} className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <ItemHeading className="text-base font-semibold text-zinc-900 break-words">{opening.name}</ItemHeading>
                      <Badge variant={opening.type === 'door' ? 'brand' : 'default'}>
                        {opening.type === 'door' ? 'Door' : 'Window'}
                      </Badge>
                      {opening.quantity > 1 && <Badge variant="outline">× {opening.quantity}</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-zinc-600">
                      {formatSmallLength(smallLengthToInches(opening.width, system), system)} wide ×{' '}
                      {formatSmallLength(smallLengthToInches(opening.height, system), system)} high
                      {' · '}
                      {wall ? (
                        <>in {wall.name}</>
                      ) : (
                        <span className="font-semibold text-rose-700">wall missing — edit to reassign</span>
                      )}
                    </p>
                  </div>
                  <div className="-mr-2 -mt-1 flex shrink-0 items-center gap-1">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(opening)} aria-label={`Edit ${opening.name}`}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleting(opening)}
                      aria-label={`Delete ${opening.name}`}
                      className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                {detail ? (
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-zinc-100 pt-3 text-sm sm:grid-cols-3">
                    <div className="col-span-2 sm:col-span-1">
                      <dt className="text-zinc-600">Rough opening</dt>
                      <dd className="font-semibold text-zinc-900 tabular-nums">
                        {formatSmallLength(smallLengthToInches(opening.width, system) + HEADER_ROUGH_OPENING_ALLOWANCE_IN, system)} ×{' '}
                        {formatSmallLength(smallLengthToInches(opening.height, system) + HEADER_ROUGH_OPENING_ALLOWANCE_IN, system)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-600">Header</dt>
                      <dd className="font-semibold text-zinc-900 tabular-nums">
                        {formatSizeLabel(detail.headerSize.toUpperCase())}, {formatLinear(detail.headerLength, system)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-600">King studs</dt>
                      <dd className="font-semibold text-zinc-900 tabular-nums">{detail.kingStuds}</dd>
                    </div>
                    <div>
                      <dt className="text-zinc-600">Jack studs</dt>
                      <dd className="font-semibold text-zinc-900 tabular-nums">{detail.jackStuds}</dd>
                    </div>
                    <div>
                      <dt className="text-zinc-600">Cripple studs</dt>
                      <dd className="font-semibold text-zinc-900 tabular-nums">
                        {detail.crippleStudsAbove + detail.crippleStudsBelow}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="mt-3 border-t border-zinc-100 pt-3 text-sm text-zinc-600">
                    Not counted in the estimate until it is assigned to a wall.
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`${editing ? 'Edit' : 'Add'} ${form.type === 'door' ? 'door' : 'window'}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="opening-form">
              {editing ? 'Save changes' : `Add ${form.type}`}
            </Button>
          </>
        }
      >
        <form id="opening-form" onSubmit={handleSubmit} noValidate className="space-y-4">
          <Input
            label="Name"
            name="opening-name"
            autoComplete="off"
            enterKeyHint="next"
            maxLength={MAX_NAME_LENGTH + 20}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            error={errors.name}
          />
          <Select
            label="Wall"
            value={form.wallId}
            onChange={(e) => setForm({ ...form, wallId: e.target.value })}
            options={[
              ...(form.wallId === '' ? [{ value: '', label: 'Choose a wall' }] : []),
              ...walls.map((w) => ({
                value: w.id,
                label: `${w.name} (${formatLength(w.length, system)} × ${formatLength(w.height, system)})`,
              })),
            ]}
            error={errors.wallId}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label={`Width (${smallUnit})`}
              name="opening-width"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="next"
              value={form.width}
              onChange={(e) => setForm({ ...form, width: e.target.value })}
              error={errors.width}
              rightElement={smallUnit}
            />
            <Input
              label={`Height (${smallUnit})`}
              name="opening-height"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="next"
              value={form.height}
              onChange={(e) => setForm({ ...form, height: e.target.value })}
              error={errors.height}
              rightElement={smallUnit}
            />
          </div>

          {roughPreview && (
            <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-700">
              Rough opening: <span className="font-semibold text-zinc-900 tabular-nums">{roughPreview}</span>{' '}
              (adds {formatSmallLength(HEADER_ROUGH_OPENING_ALLOWANCE_IN, system)} each way for framing)
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Quantity"
              name="opening-quantity"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="done"
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              error={errors.quantity}
              hint="How many identical openings in this wall."
            />
            <Select
              label="Header lumber"
              value={form.headerSize}
              onChange={(e) => setForm({ ...form, headerSize: e.target.value as HeaderSize })}
              options={HEADER_SIZE_OPTIONS.map((o) => ({ value: o.value, label: formatSizeLabel(o.label) }))}
              hint="Have header sizes confirmed against your local code."
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete this ${deleting?.type ?? 'opening'}?`}
        confirmLabel={`Delete ${deleting?.type ?? 'opening'}`}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) onDelete(deleting.id)
          setDeleting(null)
        }}
      >
        {deleting && (
          <>
            <p>
              <strong className="font-semibold text-zinc-900 break-words">{deleting.name}</strong>
              {wallOf(deleting.wallId) ? ` in ${wallOf(deleting.wallId)?.name}` : ''} will be removed
              from the project and the estimate.
            </p>
            <p className="mt-2">This cannot be undone.</p>
          </>
        )}
      </ConfirmDialog>
    </div>
  )
}

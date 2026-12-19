import { useMemo, useState } from 'react'
import { Pencil, Plus, RotateCcw, Search, SearchX, Trash2 } from 'lucide-react'
import type { MaterialLine } from '../../types/estimate'
import type { CustomTakeoffLine, MeasurementSystem } from '../../types/project'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { Select } from '../ui/Select'
import { formatCurrency, formatNumber } from '../../utils/calculations'
import { getCurrency } from '../../utils/currency'
import { feetToDisplayLength, getLinearUnitLabel } from '../../utils/units'
import { generateId } from '../../utils/id'
import { formatSizeLabel } from '../../utils/projectDisplay'
import { validateMoneyInput, validateQuantityInput } from '../../utils/validation'

type SortKey = 'category' | 'material' | 'quantityWithWaste' | 'totalCost'

const SORT_OPTIONS = [
  { value: 'category', label: 'Category' },
  { value: 'material', label: 'Material (A–Z)' },
  { value: 'quantityWithWaste', label: 'Order quantity (high to low)' },
  { value: 'totalCost', label: 'Total cost (high to low)' },
] as const

const CUSTOM_CATEGORIES = ['Hardware', 'Framing', 'Plates', 'Headers', 'Sheathing', 'Blocking', 'Fasteners']

interface TakeoffTableProps {
  lines: MaterialLine[]
  onUpdateLine: (lineId: string, updates: { quantity?: number; unitCost?: number }) => void
  onAddCustom: (line: CustomTakeoffLine) => void
  onDeleteCustom: (lineId: string) => void
  onResetLineOverride?: (lineId: string) => void
  /** Unit system for the length column. Defaults to imperial. */
  measurementSystem?: MeasurementSystem
  /** Estimate totals shown under the list. */
  totals?: { subtotal: number; miscHardware: number; estimatedTotal: number }
  /** Heading element for "Material list". */
  headingAs?: 'h2' | 'h3'
}

function qty(value: number): string {
  return formatNumber(value, Number.isInteger(value) ? 0 : 2)
}

export function TakeoffTable({
  lines,
  onUpdateLine,
  onAddCustom,
  onDeleteCustom,
  onResetLineOverride,
  measurementSystem = 'imperial',
  totals,
  headingAs: Heading = 'h2',
}: TakeoffTableProps) {
  const ItemHeading = Heading === 'h2' ? 'h3' : 'h4'
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [sortKey, setSortKey] = useState<SortKey>('category')

  const [editing, setEditing] = useState<MaterialLine | null>(null)
  const [editForm, setEditForm] = useState({ quantity: '', unitCost: '' })
  const [editErrors, setEditErrors] = useState<{ quantity?: string; unitCost?: string }>({})

  const [addOpen, setAddOpen] = useState(false)
  const [addForm, setAddForm] = useState({ category: 'Hardware', material: '', size: '', quantity: '1', unitCost: '' })
  const [addErrors, setAddErrors] = useState<{ material?: string; quantity?: string; unitCost?: string }>({})

  const [deleting, setDeleting] = useState<MaterialLine | null>(null)

  const lengthUnit = getLinearUnitLabel(measurementSystem)
  const currency = getCurrency()

  const categoryOptions = useMemo(
    () => [
      { value: 'all', label: 'All categories' },
      ...Array.from(new Set(lines.map((l) => l.category))).map((c) => ({ value: c, label: c })),
    ],
    [lines],
  )
  const activeCategory = categoryOptions.some((o) => o.value === category) ? category : 'all'

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase()
    const result = lines.filter(
      (l) =>
        (activeCategory === 'all' || l.category === activeCategory) &&
        (query === '' ||
          l.category.toLowerCase().includes(query) ||
          l.material.toLowerCase().includes(query) ||
          l.size.toLowerCase().includes(query)),
    )
    if (sortKey === 'material') result.sort((a, b) => a.material.localeCompare(b.material))
    else if (sortKey === 'category') result.sort((a, b) => a.category.localeCompare(b.category))
    else result.sort((a, b) => b[sortKey] - a[sortKey])
    return result
  }, [lines, search, activeCategory, sortKey])

  const filtering = search.trim() !== '' || activeCategory !== 'all'
  const visibleTotal = visible.reduce((sum, l) => sum + l.totalCost, 0)
  const lengthOf = (line: MaterialLine) =>
    line.linearFeet > 0 ? `${formatNumber(feetToDisplayLength(line.linearFeet, measurementSystem), 1)} ${lengthUnit}` : '—'

  const startEdit = (line: MaterialLine) => {
    setEditing(line)
    setEditForm({ quantity: String(line.quantityWithWaste), unitCost: String(line.unitCost) })
    setEditErrors({})
  }

  const submitEdit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!editing) return
    const quantity = validateQuantityInput(editForm.quantity, 'Order quantity')
    const unitCost = validateMoneyInput(editForm.unitCost, 'Unit cost')
    const errors = {
      quantity: quantity.valid ? undefined : quantity.message,
      unitCost: unitCost.valid ? undefined : unitCost.message,
    }
    setEditErrors(errors)
    if (errors.quantity || errors.unitCost) return

    const updates: { quantity?: number; unitCost?: number } = {}
    if (quantity.value !== editing.quantityWithWaste) updates.quantity = quantity.value
    if (unitCost.value !== editing.unitCost) updates.unitCost = unitCost.value
    if (Object.keys(updates).length > 0) onUpdateLine(editing.id, updates)
    setEditing(null)
  }

  const openAdd = () => {
    setAddForm({ category: 'Hardware', material: '', size: '', quantity: '1', unitCost: '' })
    setAddErrors({})
    setAddOpen(true)
  }

  const submitAdd = (event: React.FormEvent) => {
    event.preventDefault()
    const material = addForm.material.trim()
    const quantity = validateQuantityInput(addForm.quantity)
    const unitCost = validateMoneyInput(addForm.unitCost, 'Unit cost')
    const errors = {
      material: material ? (material.length > 80 ? 'Keep the name under 80 characters.' : undefined) : 'Enter a name for the item.',
      quantity: !quantity.valid ? quantity.message : quantity.value === 0 ? 'Quantity must be greater than zero.' : undefined,
      unitCost: unitCost.valid ? undefined : addForm.unitCost.trim() === '' ? 'Enter the cost of one unit (0 is allowed).' : unitCost.message,
    }
    setAddErrors(errors)
    if (errors.material || errors.quantity || errors.unitCost) return

    onAddCustom({
      id: generateId(),
      category: addForm.category,
      material,
      size: addForm.size.trim() || 'Each',
      quantity: quantity.value,
      linearFeet: 0,
      unitCost: unitCost.value,
    })
    setAddOpen(false)
  }

  const markers = (line: MaterialLine) => (
    <>
      {line.isCustom && <Badge variant="outline">Added by you</Badge>}
      {line.isOverridden && <Badge variant="warning">Edited</Badge>}
    </>
  )

  const actions = (line: MaterialLine) => (
    <div className="no-print flex items-center justify-end gap-1">
      <Button variant="ghost" size="icon" onClick={() => startEdit(line)} aria-label={`Edit ${line.material}`}>
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </Button>
      {line.isOverridden && onResetLineOverride && (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onResetLineOverride(line.id)}
          aria-label={`Reset ${line.material} to the calculated values`}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}
      {line.isCustom && (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setDeleting(line)}
          aria-label={`Delete ${line.material}`}
          className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}
    </div>
  )

  return (
    <section aria-labelledby="takeoff-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Heading id="takeoff-heading" className="text-lg font-semibold tracking-tight text-zinc-900">
            Material list
          </Heading>
          <p className="mt-0.5 text-sm text-zinc-600">
            Order quantities include waste. Costs are in {currency}.
          </p>
        </div>
        <Button variant="secondary" onClick={openAdd} className="no-print">
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add item
        </Button>
      </div>

      <form
        role="search"
        aria-label="Filter the material list"
        onSubmit={(e) => e.preventDefault()}
        className="no-print grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_13rem_16rem]"
      >
        <div className="sm:col-span-2 lg:col-span-1">
          <Input
            label="Search"
            type="search"
            name="takeoff-search"
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Material, size or category"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
          />
        </div>
        <Select label="Category" value={activeCategory} onChange={(e) => setCategory(e.target.value)} options={categoryOptions} />
        <Select label="Sort by" value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)} options={SORT_OPTIONS} />
      </form>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white/60 px-4 py-10 text-center">
          <SearchX className="mx-auto h-6 w-6 text-zinc-500" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-zinc-900">No items match</p>
          <Button
            variant="secondary"
            className="mt-3"
            onClick={() => {
              setSearch('')
              setCategory('all')
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <>
          {/* Phones: one card per line */}
          <ul className="space-y-3 md:hidden print:hidden">
            {visible.map((line) => (
              <li key={line.id} className="rounded-xl border border-zinc-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm text-zinc-600">{line.category}</p>
                    <ItemHeading className="text-base font-semibold text-zinc-900 break-words">{line.material}</ItemHeading>
                    <p className="text-sm text-zinc-600 break-words">{formatSizeLabel(line.size)}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">{markers(line)}</div>
                  </div>
                  <div className="-mr-2 -mt-1 shrink-0">{actions(line)}</div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-zinc-100 pt-3 text-sm">
                  <div>
                    <dt className="text-zinc-600">Order quantity</dt>
                    <dd className="font-semibold text-zinc-900 tabular-nums">{qty(line.quantityWithWaste)}</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-600">Needed before waste</dt>
                    <dd className="font-semibold text-zinc-900 tabular-nums">{qty(line.quantity)}</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-600">Unit cost</dt>
                    <dd className="font-semibold text-zinc-900 tabular-nums">{formatCurrency(line.unitCost)}</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-600">Total</dt>
                    <dd className="font-bold text-zinc-900 tabular-nums">{formatCurrency(line.totalCost)}</dd>
                  </div>
                  {line.linearFeet > 0 && (
                    <div className="col-span-2">
                      <dt className="text-zinc-600">Running length</dt>
                      <dd className="font-semibold text-zinc-900 tabular-nums">{lengthOf(line)}</dd>
                    </div>
                  )}
                </dl>
              </li>
            ))}
          </ul>

          {/* md and up, and print: table with a sticky first column */}
          <div className="hidden overflow-x-auto rounded-xl border border-zinc-200 bg-white md:block print:block">
            <table className="w-full min-w-[46rem] text-sm print:min-w-0">
              <caption className="sr-only">Material list with quantities and costs</caption>
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-left text-zinc-700">
                  <th scope="col" className="sticky left-0 z-10 bg-zinc-50 px-4 py-3 font-semibold">Material</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Size</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Needed</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Order qty</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Length</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Unit cost</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Total</th>
                  <th scope="col" className="no-print px-3 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {visible.map((line) => (
                  <tr key={line.id}>
                    <th scope="row" className="sticky left-0 z-10 max-w-[16rem] bg-white px-4 py-2.5 text-left align-top font-normal">
                      <span className="block font-semibold text-zinc-900 break-words">{line.material}</span>
                      <span className="block text-zinc-600">{line.category}</span>
                      <span className="mt-1 flex flex-wrap gap-1.5 empty:hidden">{markers(line)}</span>
                    </th>
                    <td className="px-3 py-2.5 align-top text-zinc-700 break-words">{formatSizeLabel(line.size)}</td>
                    <td className="px-3 py-2.5 text-right align-top tabular-nums">{qty(line.quantity)}</td>
                    <td className="px-3 py-2.5 text-right align-top font-semibold tabular-nums">{qty(line.quantityWithWaste)}</td>
                    <td className="px-3 py-2.5 text-right align-top tabular-nums whitespace-nowrap">{lengthOf(line)}</td>
                    <td className="px-3 py-2.5 text-right align-top tabular-nums whitespace-nowrap">{formatCurrency(line.unitCost)}</td>
                    <td className="px-3 py-2.5 text-right align-top font-semibold tabular-nums whitespace-nowrap">{formatCurrency(line.totalCost)}</td>
                    <td className="no-print px-1 py-1 align-top">{actions(line)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <dl className="print-avoid-break ml-auto w-full max-w-md space-y-1.5 rounded-xl border border-zinc-200 bg-white p-4 text-sm">
        {filtering && (
          <div className="flex items-baseline justify-between gap-4 border-b border-zinc-100 pb-2 text-zinc-700">
            <dt>
              {visible.length} of {lines.length} lines shown
            </dt>
            <dd className="font-semibold tabular-nums">{formatCurrency(visibleTotal)}</dd>
          </div>
        )}
        {totals ? (
          <>
            <div className="flex items-baseline justify-between gap-4 text-zinc-700">
              <dt>Materials subtotal</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(totals.subtotal)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 text-zinc-700">
              <dt>Misc hardware allowance</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(totals.miscHardware)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-t border-zinc-200 pt-2 text-base text-zinc-900">
              <dt className="font-semibold">Estimated total</dt>
              <dd className="font-bold tabular-nums">{formatCurrency(totals.estimatedTotal)}</dd>
            </div>
          </>
        ) : (
          !filtering && (
            <div className="flex items-baseline justify-between gap-4 text-base text-zinc-900">
              <dt className="font-semibold">Total of {lines.length} lines</dt>
              <dd className="font-bold tabular-nums">{formatCurrency(visibleTotal)}</dd>
            </div>
          )
        )}
      </dl>

      {/* Edit a line */}
      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit line"
        description={editing ? `${editing.material}, ${formatSizeLabel(editing.size)}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" form="takeoff-edit-form">
              Save changes
            </Button>
          </>
        }
      >
        <form id="takeoff-edit-form" onSubmit={submitEdit} noValidate className="space-y-4">
          <Input
            label="Order quantity"
            name="order-quantity"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="next"
            value={editForm.quantity}
            onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })}
            error={editErrors.quantity}
            hint={
              editing && !editing.isCustom
                ? 'Replaces the calculated quantity until you reset the line.'
                : undefined
            }
          />
          <Input
            label={`Unit cost (${currency})`}
            name="unit-cost"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            value={editForm.unitCost}
            onChange={(e) => setEditForm({ ...editForm, unitCost: e.target.value })}
            error={editErrors.unitCost}
          />
          {editing?.isOverridden && onResetLineOverride && (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                onResetLineOverride(editing.id)
                setEditing(null)
              }}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset to calculated values
            </Button>
          )}
        </form>
      </Modal>

      {/* Add a custom item */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add item"
        description="For anything the calculator does not cover, such as anchors, house wrap or delivery."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="takeoff-add-form">
              Add item
            </Button>
          </>
        }
      >
        <form id="takeoff-add-form" onSubmit={submitAdd} noValidate className="space-y-4">
          <Input
            label="Item"
            name="item-name"
            autoComplete="off"
            enterKeyHint="next"
            placeholder="Anchor bolts"
            value={addForm.material}
            onChange={(e) => setAddForm({ ...addForm, material: e.target.value })}
            error={addErrors.material}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Category"
              value={addForm.category}
              onChange={(e) => setAddForm({ ...addForm, category: e.target.value })}
              options={CUSTOM_CATEGORIES.map((c) => ({ value: c, label: c }))}
            />
            <Input
              label="Size or unit (optional)"
              name="item-size"
              autoComplete="off"
              enterKeyHint="next"
              placeholder='1/2" × 10", box of 25'
              value={addForm.size}
              onChange={(e) => setAddForm({ ...addForm, size: e.target.value })}
            />
            <Input
              label="Quantity"
              name="item-quantity"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="next"
              value={addForm.quantity}
              onChange={(e) => setAddForm({ ...addForm, quantity: e.target.value })}
              error={addErrors.quantity}
            />
            <Input
              label={`Unit cost (${currency})`}
              name="item-unit-cost"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              value={addForm.unitCost}
              onChange={(e) => setAddForm({ ...addForm, unitCost: e.target.value })}
              error={addErrors.unitCost}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this item?"
        confirmLabel="Delete item"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) onDeleteCustom(deleting.id)
          setDeleting(null)
        }}
      >
        {deleting && (
          <p>
            <strong className="font-semibold text-zinc-900 break-words">{deleting.material}</strong>{' '}
            ({formatCurrency(deleting.totalCost)}) will be removed from the material list. This
            cannot be undone.
          </p>
        )}
      </ConfirmDialog>
    </section>
  )
}

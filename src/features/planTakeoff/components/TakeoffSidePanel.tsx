import { Link } from 'react-router-dom'
import { ArrowRight, Scaling, Trash2 } from 'lucide-react'
import type { FramingEstimate } from '../../../types/estimate'
import type { MeasurementSystem } from '../../../types/project'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Select } from '../../../components/ui/Select'
import { HEADER_SIZE_OPTIONS } from '../../../data/constants'
import { cn } from '../../../lib/cn'
import { formatCurrency, formatNumber } from '../../../utils/calculations'
import {
  buildNodeMap,
  deleteOpening,
  deleteWall,
  setScale,
  updateOpening,
  updateWall,
  wallLengthIn,
} from '../lib/doc'
import {
  formatRealArea,
  formatRealLength,
  formatSmallLength,
  inchesToFeet,
} from '../lib/lengths'
import {
  OPENING_ISSUE_LABELS,
  resolveOpeningCenter,
  type OpeningIssue,
} from '../lib/openings'
import { ARCH_SCALE_PRESETS, presetPixelsPerInch } from '../lib/scale'
import type { ApplyMode, ApplySummary, SkippedWallReason } from '../lib/toProject'
import type { OpeningKind, PlanMeta, TakeoffDoc } from '../lib/types'
import { OPENING_CLEARANCE_IN, wallHeightHint, type Selection } from '../tools'
import { LengthField, NameField } from './LengthField'

export interface WallRow {
  id: string
  name: string
  lengthIn: number
  heightIn: number
  skipped?: SkippedWallReason
}

export interface OpeningRow {
  id: string
  kind: OpeningKind
  name: string
  wallName: string
  widthIn: number
  heightIn: number
  issue?: OpeningIssue
}

export interface TakeoffTotals {
  wallLengthIn: number
  wallCount: number
  openingCount: number
  areaSqIn: number
  loopCount: number
}

export interface TakeoffPreview {
  estimate: FramingEstimate
  summary: ApplySummary
}

export interface AppliedInfo {
  walls: number
  openings: number
  mode: ApplyMode
}

export interface TakeoffSidePanelProps {
  system: MeasurementSystem
  doc: TakeoffDoc
  planMeta: PlanMeta | null
  wallRows: WallRow[]
  openingRows: OpeningRow[]
  totals: TakeoffTotals
  selection: Selection | null
  preview: TakeoffPreview | null
  mode: ApplyMode
  applyLabel: string
  canApply: boolean
  applied: AppliedInfo | null
  estimateHref: string
  existingWallCount: number
  onSelect: (selection: Selection | null) => void
  onCommit: (doc: TakeoffDoc) => void
  onStartCalibrate: () => void
  onModeChange: (mode: ApplyMode) => void
  onApply: () => void
}

const SKIP_LABELS: Record<SkippedWallReason, string> = {
  'too-short': 'Too short',
  'too-long': 'Too long',
  'invalid-height': 'Height out of range',
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="text-base font-semibold tabular-nums text-zinc-900">{value}</p>
    </div>
  )
}

function ScaleCard({
  system,
  doc,
  planMeta,
  onCommit,
  onStartCalibrate,
}: Pick<TakeoffSidePanelProps, 'system' | 'doc' | 'planMeta' | 'onCommit' | 'onStartCalibrate'>) {
  const scale = doc.scale
  const paperPixels = planMeta?.pixelsPerPaperInch
  const activePreset =
    scale?.source === 'preset'
      ? (ARCH_SCALE_PRESETS.find((preset) => preset.label === scale.label)?.id ?? '')
      : ''

  return (
    <Card
      title="Scale"
      description="Nothing can be measured until the plan has a scale."
      action={
        scale ? <Badge variant="success">Set</Badge> : <Badge variant="warning">Not set</Badge>
      }
    >
      <div className="space-y-4">
        {scale ? (
          <p className="text-sm text-zinc-700">
            <span className="font-medium text-zinc-900">{scale.label}</span>
            <span className="mt-0.5 block text-xs text-zinc-500 tabular-nums">
              {system === 'imperial'
                ? `${(scale.pixelsPerInch * 12).toFixed(1)} plan pixels per foot`
                : `${(scale.pixelsPerInch * 39.3701).toFixed(1)} plan pixels per metre`}
            </span>
          </p>
        ) : (
          <p className="text-sm text-zinc-600">
            Click two ends of a dimension you know, then type its real length.
          </p>
        )}

        <Button variant={scale ? 'secondary' : 'primary'} size="sm" onClick={onStartCalibrate}>
          <Scaling className="h-4 w-4" />
          {scale ? 'Re-calibrate from a dimension' : 'Calibrate from a dimension'}
        </Button>

        {paperPixels !== undefined && (
          <Select
            id="plan-takeoff-preset-scale"
            label="Or use the drawing's stated scale"
            value={activePreset}
            options={[
              { value: '', label: 'Choose a scale…' },
              ...ARCH_SCALE_PRESETS.map((preset) => ({ value: preset.id, label: preset.label })),
            ]}
            hint="Only correct for a PDF exported to scale. Scans and fit-to-page prints need calibrating."
            onChange={(event) => {
              const preset = ARCH_SCALE_PRESETS.find((p) => p.id === event.target.value)
              const pixelsPerInch = preset ? presetPixelsPerInch(paperPixels, preset.ratio) : null
              if (!preset || pixelsPerInch === null) return
              onCommit(setScale(doc, { pixelsPerInch, source: 'preset', label: preset.label }))
            }}
          />
        )}

        <LengthField
          id="plan-takeoff-default-height"
          label="Default wall height"
          valueIn={doc.defaultWallHeightIn}
          system={system}
          hint={`Used for walls you trace from now on, ${wallHeightHint(system)}.`}
          onCommit={(inches) => {
            onCommit({ ...doc, defaultWallHeightIn: inches })
            return null
          }}
        />
      </div>
    </Card>
  )
}

function SelectionCard({
  system,
  doc,
  selection,
  openingRows,
  onSelect,
  onCommit,
}: Pick<
  TakeoffSidePanelProps,
  'system' | 'doc' | 'selection' | 'openingRows' | 'onSelect' | 'onCommit'
>) {
  if (!selection) return null
  const nodes = buildNodeMap(doc)

  if (selection.kind === 'wall') {
    const wall = doc.walls.find((w) => w.id === selection.id)
    if (!wall) return null
    return (
      <Card title="Selected wall" description="Press Delete to remove it.">
        <div className="space-y-4">
          <NameField
            id="plan-takeoff-wall-name"
            label="Name"
            value={wall.name}
            onCommit={(name) => onCommit(updateWall(doc, wall.id, { name }))}
          />
          <LengthField
            id="plan-takeoff-wall-height"
            label="Height"
            valueIn={wall.heightIn}
            system={system}
            onCommit={(inches) => {
              onCommit(updateWall(doc, wall.id, { heightIn: inches }))
              return null
            }}
          />
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-zinc-600">
              Length{' '}
              <span className="font-semibold tabular-nums text-zinc-900">
                {doc.scale ? formatRealLength(wallLengthIn(nodes, wall, doc.scale), system) : '—'}
              </span>
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onCommit(deleteWall(doc, wall.id))
                onSelect(null)
              }}
            >
              <Trash2 className="h-3.5 w-3.5 text-red-500" />
              Delete wall
            </Button>
          </div>
        </div>
      </Card>
    )
  }

  const opening = doc.openings.find((o) => o.id === selection.id)
  if (!opening) return null
  const wall = doc.walls.find((w) => w.id === opening.wallId)
  const issue = openingRows.find((row) => row.id === opening.id)?.issue
  const lengthIn = wall && doc.scale ? wallLengthIn(nodes, wall, doc.scale) : 0

  return (
    <Card
      title={opening.kind === 'door' ? 'Selected door' : 'Selected window'}
      description={`On ${wall?.name ?? 'a missing wall'}. Drag it along the wall to move it.`}
    >
      <div className="space-y-4">
        {issue && (
          <Alert variant="warning" title={OPENING_ISSUE_LABELS[issue]}>
            This opening will be left out of the project until it fits.
          </Alert>
        )}
        <NameField
          id="plan-takeoff-opening-name"
          label="Name"
          value={opening.name}
          onCommit={(name) => onCommit(updateOpening(doc, opening.id, { name }))}
        />
        <div className="grid grid-cols-2 gap-3">
          <LengthField
            id="plan-takeoff-opening-width"
            label="Width"
            valueIn={opening.widthIn}
            system={system}
            small
            onCommit={(inches) => {
              const others = doc.openings
                .filter((o) => o.wallId === opening.wallId && o.id !== opening.id)
                .map((o) => ({ centerIn: o.t * lengthIn, widthIn: o.widthIn }))
              const centerIn = resolveOpeningCenter({
                wallLengthIn: lengthIn,
                widthIn: inches,
                desiredCenterIn: opening.t * lengthIn,
                others,
                clearanceIn: OPENING_CLEARANCE_IN,
              })
              if (centerIn === null || lengthIn <= 0) {
                return 'That width does not fit on this wall.'
              }
              onCommit(updateOpening(doc, opening.id, { widthIn: inches, t: centerIn / lengthIn }))
              return null
            }}
          />
          <LengthField
            id="plan-takeoff-opening-height"
            label="Height"
            valueIn={opening.heightIn}
            system={system}
            small
            onCommit={(inches) => {
              if (wall && inches >= wall.heightIn) {
                return 'Must be shorter than the wall.'
              }
              onCommit(updateOpening(doc, opening.id, { heightIn: inches }))
              return null
            }}
          />
        </div>
        <Select
          id="plan-takeoff-opening-header"
          label="Header size"
          value={opening.headerSize}
          options={HEADER_SIZE_OPTIONS.map((option) => ({
            value: option.value,
            label: option.label,
          }))}
          onChange={(event) => {
            const headerSize = HEADER_SIZE_OPTIONS.find(
              (option) => option.value === event.target.value,
            )?.value
            if (headerSize) onCommit(updateOpening(doc, opening.id, { headerSize }))
          }}
        />
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onCommit(deleteOpening(doc, opening.id))
              onSelect(null)
            }}
          >
            <Trash2 className="h-3.5 w-3.5 text-red-500" />
            Delete {opening.kind}
          </Button>
        </div>
      </div>
    </Card>
  )
}

function rowClass(selected: boolean) {
  return cn(
    'flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors',
    selected
      ? 'border-brand-300 bg-brand-50/60'
      : 'border-transparent hover:border-zinc-200 hover:bg-zinc-50',
  )
}

export function TakeoffSidePanel(props: TakeoffSidePanelProps) {
  const {
    system,
    doc,
    wallRows,
    openingRows,
    totals,
    selection,
    preview,
    mode,
    applyLabel,
    canApply,
    applied,
    estimateHref,
    existingWallCount,
    onSelect,
    onModeChange,
    onApply,
  } = props
  const hasScale = doc.scale !== null
  const skippedWalls = wallRows.filter((row) => row.skipped).length
  const skippedOpenings = openingRows.filter((row) => row.issue).length
  const lengthUnit = system === 'imperial' ? 'LF' : 'm'

  return (
    <div className="space-y-4">
      <ScaleCard {...props} />
      <SelectionCard {...props} />

      <Card title="Traced walls" description="Select a row to edit it.">
        {wallRows.length === 0 ? (
          <p className="py-4 text-center text-sm text-zinc-500">
            {hasScale
              ? 'No walls yet. Choose the wall tool and click along the plan.'
              : 'Set the scale, then trace walls with the wall tool.'}
          </p>
        ) : (
          <ul className="-mx-1 max-h-64 space-y-0.5 overflow-y-auto px-1 scrollbar-thin">
            {wallRows.map((row) => {
              const selected = selection?.kind === 'wall' && selection.id === row.id
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    className={rowClass(selected)}
                    onClick={() => onSelect({ kind: 'wall', id: row.id })}
                  >
                    <span className="min-w-0 truncate font-medium text-zinc-900">{row.name}</span>
                    <span className="flex shrink-0 items-center gap-2 tabular-nums text-zinc-600">
                      {row.skipped && <Badge variant="warning">{SKIP_LABELS[row.skipped]}</Badge>}
                      <span>{formatRealLength(row.lengthIn, system)}</span>
                      <span className="text-zinc-400">×</span>
                      <span>{formatRealLength(row.heightIn, system)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {openingRows.length > 0 && (
          <div className="mt-4 border-t border-zinc-100 pt-4">
            <h4 className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-600">
              Openings
            </h4>
            <ul className="-mx-1 max-h-52 space-y-0.5 overflow-y-auto px-1 scrollbar-thin">
              {openingRows.map((row) => {
                const selected = selection?.kind === 'opening' && selection.id === row.id
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      className={rowClass(selected)}
                      onClick={() => onSelect({ kind: 'opening', id: row.id })}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium text-zinc-900">{row.name}</span>
                        <Badge variant={row.kind === 'door' ? 'brand' : 'default'}>{row.kind}</Badge>
                        {row.issue && <Badge variant="destructive">Does not fit</Badge>}
                      </span>
                      <span className="shrink-0 text-right text-xs tabular-nums text-zinc-600">
                        {formatSmallLength(row.widthIn, system)} ×{' '}
                        {formatSmallLength(row.heightIn, system)}
                        <span className="block text-zinc-400">{row.wallName}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-zinc-100 pt-4">
          <Stat
            label="Total wall length"
            value={hasScale ? formatRealLength(totals.wallLengthIn, system) : '—'}
          />
          <Stat label="Walls" value={String(totals.wallCount)} />
          <Stat label="Openings" value={String(totals.openingCount)} />
          <Stat
            label="Enclosed floor area"
            value={
              hasScale && totals.loopCount > 0 ? formatRealArea(totals.areaSqIn, system) : '—'
            }
          />
        </div>
        {hasScale && totals.wallCount > 0 && totals.loopCount === 0 && (
          <p className="mt-2 text-xs text-zinc-500">
            Floor area appears once walls form a closed loop.
          </p>
        )}
      </Card>

      <Card
        title="Material preview"
        description={
          mode === 'replace'
            ? 'The project if the traced walls replace the existing ones.'
            : 'The project with the traced walls added.'
        }
      >
        {preview && canApply ? (
          <div className="grid grid-cols-2 gap-4">
            <Stat
              label="Studs (with waste)"
              value={formatNumber(preview.estimate.studBreakdown.totalWithWaste)}
            />
            <Stat
              label={`Plates (${lengthUnit})`}
              value={formatNumber(preview.estimate.plateBreakdown.totalLinearFeet, 1)}
            />
            <Stat
              label="Sheathing sheets"
              value={
                preview.estimate.sheathing
                  ? formatNumber(preview.estimate.sheathing.sheetsWithWaste)
                  : 'Off'
              }
            />
            <Stat label="Estimated total" value={formatCurrency(preview.estimate.estimatedTotal)} />
            <p className="col-span-2 text-xs leading-relaxed text-zinc-500">
              Calculated with this project's framing settings and material prices.
              {system === 'imperial' &&
                ` Traced wall length: ${formatNumber(inchesToFeet(totals.wallLengthIn), 1)} LF.`}
            </p>
          </div>
        ) : (
          <p className="py-2 text-sm text-zinc-500">
            Trace at least one wall to see studs, plates, sheathing and cost.
          </p>
        )}
      </Card>

      <Card title="Apply to project">
        <div className="space-y-4">
          <div role="radiogroup" aria-label="How to apply the traced walls" className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'append', title: 'Append', detail: 'Keep existing walls' },
                { id: 'replace', title: 'Replace', detail: 'Remove existing walls' },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={mode === option.id}
                onClick={() => onModeChange(option.id)}
                className={cn(
                  'cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors',
                  mode === option.id
                    ? 'border-brand-300 bg-brand-50/60'
                    : 'border-zinc-200 hover:bg-zinc-50',
                )}
              >
                <span className="block text-sm font-semibold text-zinc-900">{option.title}</span>
                <span className="block text-xs text-zinc-500">{option.detail}</span>
              </button>
            ))}
          </div>

          {mode === 'replace' && existingWallCount > 0 && (
            <p className="text-xs text-zinc-600">
              You will be asked to confirm before {existingWallCount} existing wall
              {existingWallCount === 1 ? ' is' : 's are'} removed.
            </p>
          )}
          {(skippedWalls > 0 || skippedOpenings > 0) && (
            <Alert variant="warning">
              {skippedWalls > 0 &&
                `${skippedWalls} wall${skippedWalls === 1 ? '' : 's'} outside the allowed size will be left out. `}
              {skippedOpenings > 0 &&
                `${skippedOpenings} opening${skippedOpenings === 1 ? '' : 's'} that do not fit will be left out.`}
            </Alert>
          )}

          <Button variant="gradient" className="w-full h-auto min-h-10 py-2 whitespace-normal" disabled={!canApply} onClick={onApply}>
            {applyLabel}
          </Button>

          {applied && (
            <Alert variant="brand" title="Saved to the project">
              {applied.walls} wall{applied.walls === 1 ? '' : 's'} and {applied.openings} opening
              {applied.openings === 1 ? '' : 's'} {applied.mode === 'replace' ? 'now make up' : 'are now in'}{' '}
              the project.{' '}
              <Link
                to={estimateHref}
                className="inline-flex items-center gap-1 font-semibold text-brand-700 underline-offset-4 hover:underline"
              >
                Open the estimate
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Alert>
          )}
        </div>
      </Card>
    </div>
  )
}

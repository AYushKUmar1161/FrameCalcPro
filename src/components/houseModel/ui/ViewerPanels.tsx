import { useId, type ReactNode } from 'react'
import {
  HOUSE_REFERENCE_VIEWS,
  type HouseLayers,
  type HouseObjectMetadata,
  type LightingPreset,
  type ReferenceView,
  type RenderMode,
  type RenderQuality,
} from '../types'
import { SECTION_RANGES, formatMeasuredDistance, type SectionAxis } from '../viewerMath'

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600'

export interface MeasureState {
  active: boolean
  /** Points placed so far: 0, 1 or 2. */
  points: number
  metres: number | null
}

function Group({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <div className="space-y-2 border-b border-zinc-100 pb-4 last:border-b-0 last:pb-0">
      <h4 className="text-sm font-semibold text-zinc-900">{title}</h4>
      {children}
      {hint && <p className="text-sm leading-snug text-zinc-600">{hint}</p>}
    </div>
  )
}

interface SegmentedProps<T extends string> {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (value: T) => void
  columns?: 2 | 3 | 4
}

/** Radio group drawn as a row of large buttons. Arrow keys move between options like native radios. */
function Segmented<T extends string>({ label, value, options, onChange, columns }: SegmentedProps<T>) {
  const cols = columns ?? (options.length as 2 | 3 | 4)
  const grid = cols === 2 ? 'grid-cols-2' : cols === 3 ? 'grid-cols-3' : 'grid-cols-4'
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const index = options.findIndex(([v]) => v === value)
    let next = index
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % options.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + options.length) % options.length
    else return
    event.preventDefault()
    onChange(options[next][0])
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button')
    buttons[next]?.focus()
  }
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={`grid gap-1 rounded-xl bg-zinc-100 p-1 ${grid}`}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          tabIndex={value === v ? 0 : -1}
          onClick={() => onChange(v)}
          className={`min-h-11 rounded-lg px-2 text-sm font-semibold transition-colors ${focusRing} ${
            value === v ? 'bg-white text-zinc-950 shadow-sm ring-1 ring-zinc-300' : 'text-zinc-700 hover:bg-white/70'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

function Toggle({ label, checked, onChange, description }: { label: string; checked: boolean; onChange: (v: boolean) => void; description?: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-1 hover:bg-zinc-50">
      <span className="text-sm text-zinc-800">
        <span className="font-medium">{label}</span>
        {description && <span className="block text-zinc-600">{description}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className={`h-5 w-5 shrink-0 cursor-pointer accent-brand-700 ${focusRing}`}
      />
    </label>
  )
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  valueText,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  valueText: string
}) {
  const id = useId()
  return (
    <div>
      <div className="flex items-center justify-between text-sm text-zinc-800">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <span className="tabular-nums text-zinc-700">{valueText}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={valueText}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className={`h-11 w-full cursor-pointer accent-brand-700 ${focusRing}`}
      />
    </div>
  )
}

const RENDER_MODES = [
  ['realistic', 'Realistic'],
  ['clay', 'Clay'],
  ['technical', 'Technical'],
  ['wireframe', 'Wireframe'],
] as const satisfies readonly (readonly [RenderMode, string])[]

const LIGHTING = [
  ['daylight', 'Day'],
  ['goldenHour', 'Golden hour'],
  ['dusk', 'Dusk'],
] as const satisfies readonly (readonly [LightingPreset, string])[]

const QUALITY = [
  ['low', 'Standard'],
  ['high', 'High'],
] as const satisfies readonly (readonly [RenderQuality, string])[]

export function DisplayPanel(props: {
  renderMode: RenderMode
  onRenderMode: (m: RenderMode) => void
  lighting: LightingPreset
  onLighting: (l: LightingPreset) => void
  landscape: boolean
  onLandscape: (v: boolean) => void
  quality: RenderQuality
  onQuality: (q: RenderQuality) => void
  autoRotate: boolean
  onAutoRotate: (v: boolean) => void
}) {
  return (
    <div className="space-y-4">
      <Group title="Style">
        <Segmented label="Render style" columns={2} value={props.renderMode} options={RENDER_MODES} onChange={props.onRenderMode} />
      </Group>
      <Group title="Time of day">
        <Segmented label="Time of day" value={props.lighting} options={LIGHTING} onChange={props.onLighting} />
      </Group>
      <Group
        title="Quality"
        hint="High adds ambient occlusion, sharper shadows and denser vegetation. Use Standard on phones and laptops without a dedicated graphics card."
      >
        <Segmented label="Render quality" value={props.quality} options={QUALITY} onChange={props.onQuality} />
      </Group>
      <Group title="Scene">
        <Toggle label="Landscape" description="Terrain and trees around the house" checked={props.landscape} onChange={props.onLandscape} />
        <Toggle label="Slow turntable" description="Rotates the camera around the house" checked={props.autoRotate} onChange={props.onAutoRotate} />
      </Group>
    </div>
  )
}

export const LAYER_LABELS: readonly (readonly [keyof HouseLayers, string])[] = [
  ['roof', 'Roof and gables'],
  ['dormers', 'Rear dormers'],
  ['chimney', 'Stone chimney'],
  ['mainWalls', 'Log walls'],
  ['windows', 'Windows'],
  ['doors', 'Entry door'],
  ['porch', 'Porch and deck'],
  ['railings', 'Porch railings'],
  ['stairs', 'Front stairs'],
  ['foundation', 'Stone piers'],
  ['details', 'Firewood stacks'],
]

export function LayersPanel({ layers, onChange }: { layers: HouseLayers; onChange: (next: HouseLayers) => void }) {
  const setAll = (visible: boolean): void => {
    const next = { ...layers }
    for (const [key] of LAYER_LABELS) next[key] = visible
    onChange(next)
  }
  const buttonClass = `min-h-11 rounded-lg border border-zinc-300 px-3 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 ${focusRing}`
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={buttonClass} onClick={() => setAll(true)}>
          Show all
        </button>
        <button type="button" className={buttonClass} onClick={() => setAll(false)}>
          Hide all
        </button>
      </div>
      <ul className="grid grid-cols-1 gap-x-4 sm:grid-cols-2 md:grid-cols-1">
        {LAYER_LABELS.map(([key, label]) => (
          <li key={key}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-1 text-sm font-medium text-zinc-800 hover:bg-zinc-50">
              <input
                type="checkbox"
                checked={layers[key]}
                onChange={(e) => onChange({ ...layers, [key]: e.target.checked })}
                className={`h-5 w-5 shrink-0 cursor-pointer accent-brand-700 ${focusRing}`}
              />
              {label}
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}

const SECTION_OPTIONS = [
  ['off', 'Off'],
  ['x', 'Width'],
  ['y', 'Height'],
  ['z', 'Depth'],
] as const satisfies readonly (readonly [SectionAxis, string])[]

export function ToolsPanel(props: {
  measure: MeasureState
  onToggleMeasure: () => void
  onClearMeasure: () => void
  sectionAxis: SectionAxis
  onSectionAxis: (axis: SectionAxis) => void
  sectionOffset: number
  onSectionOffset: (v: number) => void
  exploded: boolean
  onExploded: (v: boolean) => void
  explodeFactor: number
  onExplodeFactor: (v: number) => void
}) {
  const { measure, sectionAxis } = props
  const range = sectionAxis === 'off' ? null : SECTION_RANGES[sectionAxis]
  const buttonClass = `min-h-11 rounded-lg border border-zinc-300 px-3 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 ${focusRing}`
  return (
    <div className="space-y-4">
      <Group
        title="Measure"
        hint="Pick two points on the model to read the straight-line distance. The model is an approximation, so treat the result as a rough figure."
      >
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={measure.active}
            onClick={props.onToggleMeasure}
            className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${focusRing} ${
              measure.active ? 'bg-amber-600 text-white' : 'border border-zinc-300 text-zinc-800 hover:bg-zinc-50'
            }`}
          >
            {measure.active ? 'Stop measuring' : 'Start measuring'}
          </button>
          <button type="button" className={buttonClass} disabled={!measure.active || measure.points === 0} onClick={props.onClearMeasure}>
            Clear points
          </button>
        </div>
        {measure.active && (
          <p className="text-sm font-medium text-zinc-900" aria-live="polite">
            {measure.metres !== null
              ? `Distance: ${formatMeasuredDistance(measure.metres)}`
              : measure.points === 1
                ? 'First point set. Pick the second point.'
                : 'Pick the first point on the model.'}
          </p>
        )}
      </Group>

      <Group title="Section cut" hint={range ? range.label : 'Slices the house open along one direction so you can look inside.'}>
        <Segmented label="Section direction" value={sectionAxis} options={SECTION_OPTIONS} onChange={props.onSectionAxis} />
        {range && (
          <Slider
            label="Cut position"
            min={range.min}
            max={range.max}
            step={0.1}
            value={props.sectionOffset}
            onChange={props.onSectionOffset}
            valueText={`${props.sectionOffset.toFixed(1)} m`}
          />
        )}
      </Group>

      <Group title="Exploded view">
        <Toggle label="Pull the assemblies apart" description="Roof up, foundation and porch down" checked={props.exploded} onChange={props.onExploded} />
        {props.exploded && (
          <Slider
            label="Separation"
            min={0.1}
            max={1.5}
            step={0.05}
            value={props.explodeFactor}
            onChange={props.onExplodeFactor}
            valueText={`${Math.round((props.explodeFactor / 1.5) * 100)}%`}
          />
        )}
      </Group>
    </div>
  )
}

export function ReferencePanel(props: {
  selected: ReferenceView
  onSelect: (rv: ReferenceView) => void
  overlayOpacity: number
  onOverlayOpacity: (v: number) => void
  sideBySide: boolean
  onSideBySide: (v: boolean) => void
}) {
  return (
    <div className="space-y-4">
      <Group title="Reference images" hint="The five views the model was built from by eye. Choosing one also moves the camera to the matching side.">
        <ul className="flex gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-2 md:overflow-visible">
          {HOUSE_REFERENCE_VIEWS.map((rv) => {
            const active = props.selected.id === rv.id
            return (
              <li key={rv.id} className="w-28 shrink-0 md:w-auto">
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => props.onSelect(rv)}
                  className={`block w-full rounded-xl border p-1.5 text-left ${focusRing} ${
                    active ? 'border-brand-700 ring-2 ring-brand-200' : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <span className="flex h-16 items-center justify-center overflow-hidden rounded-lg bg-zinc-900">
                    <img src={rv.imageUrl} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
                  </span>
                  <span className="mt-1 block truncate text-sm font-semibold text-zinc-900">{rv.title}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </Group>
      <Group title="Compare">
        <Slider
          label="Overlay on the model"
          min={0}
          max={1}
          step={0.05}
          value={props.overlayOpacity}
          onChange={props.onOverlayOpacity}
          valueText={props.overlayOpacity === 0 ? 'Off' : `${Math.round(props.overlayOpacity * 100)}%`}
        />
        <Toggle label="Side by side" description="Shows the image next to the model" checked={props.sideBySide} onChange={props.onSideBySide} />
      </Group>
    </div>
  )
}

export function InspectorBody({ meta }: { meta: HouseObjectMetadata }) {
  const rows: [string, string | undefined][] = [
    ['Material', meta.material],
    ['Dimensions', meta.dimensions],
    ['Location', meta.position],
  ]
  return (
    <div className="space-y-3 text-sm">
      <dl className="space-y-2">
        {rows.map(([term, value]) =>
          value ? (
            <div key={term}>
              <dt className="text-zinc-600">{term}</dt>
              <dd className="font-semibold text-zinc-900">{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {meta.description && <p className="leading-relaxed text-zinc-800">{meta.description}</p>}
      {meta.source && <p className="text-zinc-600">{meta.source}</p>}
      <p className="text-zinc-600">Sizes are estimated from the reference images, not measured.</p>
    </div>
  )
}

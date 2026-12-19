import { useEffect, useId, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, Download, FileText, LayoutTemplate, RotateCcw, Ruler, Save } from 'lucide-react'
import type { CustomTakeoffLine, MeasurementSystem, Opening, Project, Wall } from '../../types/project'
import type { PropertyTypeId } from '../../types/propertyType'
import { useToast } from '../../context/ToastContext'
import { getPropertyTypeConfig } from '../../data/propertyTypes'
import { calculateFramingEstimate } from '../../services/framingCalculator'
import { exportToCsv, exportToPdf } from '../../services/exportService'
import { AssumptionsPanel } from '../estimate/AssumptionsPanel'
import { ResultsDashboard } from '../dashboard/ResultsDashboard'
import { PriceFields } from '../materials/PriceFields'
import { TakeoffTable } from '../materials/TakeoffTable'
import { OpeningList } from '../openings/OpeningList'
import { PropertyTypeSelector } from '../property/PropertyTypeSelector'
import { FramingSettingsFields } from '../settings/FramingSettingsFields'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { EmptyState } from '../ui/EmptyState'
import { Input } from '../ui/Input'
import { PageHeader } from '../ui/PageHeader'
import { WallList } from '../walls/WallList'
import { cn } from '../../lib/cn'
import { getCurrency } from '../../utils/currency'
import {
  addCustomLine,
  applyLineEdit,
  buildStarterLayout,
  duplicateWall,
  removeCustomLine,
  removeWall,
  resetLineOverride,
  settingsForPropertyType,
} from '../../utils/projectEdits'
import { countLabel } from '../../utils/projectDisplay'
import { formatLength } from '../../utils/units'

const STEPS = [
  { id: 'basics', title: 'Basics' },
  { id: 'walls', title: 'Walls' },
  { id: 'openings', title: 'Openings' },
  { id: 'framing', title: 'Framing and prices' },
  { id: 'estimate', title: 'Estimate' },
] as const

type StepId = (typeof STEPS)[number]['id']

const PROPERTY_TYPE_IDS: readonly string[] = ['residential', 'multi-family', 'commercial', 'garage-adu', 'addition-remodel']
const MAX_NAME_LENGTH = 80

const UNIT_OPTIONS: { value: MeasurementSystem; label: string; detail: string }[] = [
  { value: 'imperial', label: 'Imperial', detail: 'Feet and inches' },
  { value: 'metric', label: 'Metric', detail: 'Metres and millimetres' },
]

export interface StepByStepCalculatorProps {
  /** The project being worked on. */
  project: Project
  /** Receives every change. The parent decides whether that saves it. */
  onChange: (project: Project) => void
  /**
   * `draft`: nothing is in the project list until `onSave` is used.
   * `saved`: an existing project whose changes are saved as they are made.
   */
  mode: 'draft' | 'saved'
  /** Draft only: store the draft as a project. Receives the named project. */
  onSave?: (project: Project) => void
  /** Draft only: throw the draft away and start a new one. */
  onStartOver?: () => void
}

/** A five-step path through the same forms the project tabs use. */
export function StepByStepCalculator({ project, onChange, mode, onSave, onStartOver }: StepByStepCalculatorProps) {
  const { showToast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const unitsLabelId = useId()
  const stepRef = useRef<HTMLElement>(null)
  const focusNameNext = useRef(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const firstRender = useRef(true)
  const [nameError, setNameError] = useState<string>()
  const [confirmStartOver, setConfirmStartOver] = useState(false)
  const [pricesKey, setPricesKey] = useState(0)

  const isDraft = mode === 'draft'
  const system = project.measurementSystem
  const requested = searchParams.get('step')
  const stepIndex = Math.max(0, STEPS.findIndex((s) => s.id === requested))
  const step = STEPS[stepIndex]
  const estimate = calculateFramingEstimate(project)
  const hasWalls = project.walls.length > 0
  const hasContent = hasWalls || project.openings.length > 0 || project.name.trim() !== ''

  const goTo = (id: StepId) => {
    const next = new URLSearchParams(searchParams)
    next.set('step', id)
    setSearchParams(next)
  }

  // Each step is a new screen: start at its top and move focus to its heading.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    document.getElementById('main-content')?.scrollTo({ top: 0 })
    if (focusNameNext.current && nameRef.current) nameRef.current.focus()
    else stepRef.current?.focus({ preventScroll: true })
    focusNameNext.current = false
  }, [step.id])

  const selectedType: PropertyTypeId = PROPERTY_TYPE_IDS.includes(project.projectType)
    ? (project.projectType as PropertyTypeId)
    : 'residential'
  const typeConfig = getPropertyTypeConfig(selectedType)
  const starter = buildStarterLayout(selectedType, system)

  const handleSelectType = (type: PropertyTypeId) => {
    onChange({ ...project, projectType: type, settings: settingsForPropertyType(type, project.settings) })
  }

  const handleStarterLayout = () => {
    onChange({ ...project, ...starter })
    showToast(
      `Added ${countLabel(starter.walls.length, 'wall')} and ${countLabel(starter.openings.length, 'opening')}. Edit them in the next steps.`,
      'success',
    )
  }

  // Walls
  const handleAddWall = (wall: Wall) => onChange({ ...project, walls: [...project.walls, wall] })
  const handleUpdateWall = (wall: Wall) =>
    onChange({ ...project, walls: project.walls.map((w) => (w.id === wall.id ? wall : w)) })
  const handleDeleteWall = (wallId: string) => {
    const wall = project.walls.find((w) => w.id === wallId)
    const result = removeWall(project, wallId)
    onChange(result.project)
    showToast(
      result.removedOpenings.length > 0
        ? `Deleted "${wall?.name ?? 'wall'}" and ${countLabel(result.removedOpenings.length, 'opening')}.`
        : `Deleted "${wall?.name ?? 'wall'}".`,
      'success',
    )
  }
  const handleDuplicateWall = (wall: Wall) => {
    const result = duplicateWall(project, wall)
    onChange(result.project)
    showToast(`Added "${result.copy.name}". Openings were not copied.`, 'success')
  }

  // Openings
  const handleAddOpening = (opening: Opening) => onChange({ ...project, openings: [...project.openings, opening] })
  const handleUpdateOpening = (opening: Opening) =>
    onChange({ ...project, openings: project.openings.map((o) => (o.id === opening.id ? opening : o)) })
  const handleDeleteOpening = (openingId: string) => {
    const opening = project.openings.find((o) => o.id === openingId)
    onChange({ ...project, openings: project.openings.filter((o) => o.id !== openingId) })
    showToast(`Deleted "${opening?.name ?? 'opening'}".`, 'success')
  }

  // Material list
  const handleUpdateLine = (lineId: string, updates: { quantity?: number; unitCost?: number }) => {
    const line = estimate.materialLines.find((l) => l.id === lineId)
    if (line) onChange(applyLineEdit(project, line, updates))
  }
  const handleAddCustom = (line: CustomTakeoffLine) => onChange(addCustomLine(project, line))

  const exportable = (): Project => ({ ...project, name: project.name.trim() || 'Untitled estimate' })

  const handleExport = (kind: 'pdf' | 'csv') => {
    try {
      if (kind === 'pdf') exportToPdf(exportable(), estimate)
      else exportToCsv(exportable(), estimate)
      showToast(`${kind === 'pdf' ? 'PDF' : 'CSV'} saved to your downloads.`, 'success')
    } catch {
      showToast(`The ${kind === 'pdf' ? 'PDF' : 'CSV'} could not be created. Try again.`, 'error')
    }
  }

  const handleSave = () => {
    const name = project.name.trim()
    const error =
      name === ''
        ? 'Give the project a name before saving it.'
        : name.length > MAX_NAME_LENGTH
          ? `Keep the name under ${MAX_NAME_LENGTH} characters.`
          : undefined
    setNameError(error)
    if (error) {
      if (step.id === 'basics') {
        nameRef.current?.focus()
      } else {
        // The step effect focuses the name field once Basics has rendered.
        focusNameNext.current = true
        goTo('basics')
      }
      return
    }
    onSave?.({ ...project, name })
  }

  const previous = stepIndex > 0 ? STEPS[stepIndex - 1] : null
  const next = stepIndex < STEPS.length - 1 ? STEPS[stepIndex + 1] : null

  return (
    <div className="space-y-6">
      <PageHeader
        title={isDraft ? 'Quick calculator' : 'Guided setup'}
        description={
          isDraft
            ? 'Work out a framing estimate in five steps. It stays in this browser tab until you save it as a project.'
            : `The same information as the tabs above, in order. Changes to ${project.name} are saved as you make them.`
        }
        actions={
          isDraft && hasContent && onStartOver ? (
            <Button variant="secondary" onClick={() => setConfirmStartOver(true)}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Start over
            </Button>
          ) : undefined
        }
      />

      <nav aria-label="Steps" className="no-print">
        {/* Phones: where you are, and a progress bar */}
        <div className="sm:hidden">
          <p className="text-sm font-medium text-zinc-700">
            Step {stepIndex + 1} of {STEPS.length}:{' '}
            <span className="font-semibold text-zinc-900">{step.title}</span>
          </p>
          <div className="mt-2 flex gap-1.5" aria-hidden="true">
            {STEPS.map((s, index) => (
              <span
                key={s.id}
                className={cn('h-1.5 flex-1 rounded-full', index <= stepIndex ? 'bg-zinc-900' : 'bg-zinc-200')}
              />
            ))}
          </div>
        </div>
        {/* sm and up: every step, clickable */}
        <ol className="hidden gap-2 sm:grid sm:grid-cols-5">
          {STEPS.map((s, index) => {
            const current = index === stepIndex
            const done = index < stepIndex
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => goTo(s.id)}
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'flex h-full min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors',
                    current
                      ? 'border-zinc-900 bg-white font-semibold text-zinc-900 ring-1 ring-zinc-900'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                      current ? 'bg-zinc-900 text-white' : done ? 'bg-emerald-700 text-white' : 'bg-zinc-100 text-zinc-700',
                    )}
                    aria-hidden="true"
                  >
                    {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="sr-only">Step {index + 1}: </span>
                    {s.title}
                    {done && <span className="sr-only"> (visited)</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      {step.id === 'basics' && (
        <section ref={stepRef} tabIndex={-1} aria-labelledby="wizard-step-heading" className="space-y-6 outline-none">
          <h2 id="wizard-step-heading" className="text-xl font-bold tracking-tight text-zinc-900">
            Basics
          </h2>

          <Card title="Project" titleAs="h3">
            <div className="space-y-5">
              {isDraft ? (
                <Input
                  ref={nameRef}
                  label="Project name"
                  name="project-name"
                  autoComplete="off"
                  enterKeyHint="next"
                  maxLength={MAX_NAME_LENGTH + 20}
                  value={project.name}
                  onChange={(e) => {
                    if (nameError) setNameError(undefined)
                    onChange({ ...project, name: e.target.value })
                  }}
                  error={nameError}
                  placeholder="Smith residence"
                  hint="Only needed when you save the estimate as a project."
                />
              ) : (
                <div>
                  <p className="text-sm font-medium text-zinc-800">Project name</p>
                  <p className="mt-1 text-sm text-zinc-700 break-words">
                    {project.name}. Rename it on the Settings tab.
                  </p>
                </div>
              )}

              <div>
                <p id={unitsLabelId} className="text-sm font-medium text-zinc-800">
                  Units
                </p>
                {isDraft && !hasWalls && project.openings.length === 0 ? (
                  <div role="radiogroup" aria-labelledby={unitsLabelId} className="mt-1.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {UNIT_OPTIONS.map((option) => {
                      const checked = system === option.value
                      return (
                        <label
                          key={option.value}
                          className={cn(
                            'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-white px-3.5 py-2.5',
                            'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600',
                            checked ? 'border-zinc-900 ring-1 ring-zinc-900' : 'border-zinc-300 hover:border-zinc-400',
                          )}
                        >
                          <input
                            type="radio"
                            name="measurement-system"
                            value={option.value}
                            checked={checked}
                            onChange={() => onChange({ ...project, measurementSystem: option.value })}
                            className="h-4 w-4 shrink-0 accent-zinc-900"
                          />
                          <span>
                            <span className="block text-sm font-semibold text-zinc-900">{option.label}</span>
                            <span className="block text-sm text-zinc-600">{option.detail}</span>
                          </span>
                        </label>
                      )
                    })}
                  </div>
                ) : (
                  <p className="mt-1 text-sm leading-relaxed text-zinc-700">
                    {system === 'imperial' ? 'Imperial: feet and inches.' : 'Metric: metres and millimetres.'}{' '}
                    {isDraft
                      ? 'Units are fixed once there are walls, because their sizes are stored in them. Use Start over to change units.'
                      : 'Units are fixed when a project is created.'}
                  </p>
                )}
              </div>
            </div>
          </Card>

          <Card>
            <PropertyTypeSelector
              selectedType={selectedType}
              onSelectType={handleSelectType}
              measurementSystem={system}
              description="Choosing a type sets the wall thickness, stud spacing and top plate in step 4. You can change them there."
            />
          </Card>

          {!hasWalls && (
            <Card title="Start from a typical layout (optional)" titleAs="h3">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-2xl text-sm leading-relaxed text-zinc-700">
                  Adds four walls for a {typeConfig.name.toLowerCase()} building,{' '}
                  {formatLength(starter.walls[0].length, system)} by {formatLength(starter.walls[2].length, system)} and{' '}
                  {formatLength(starter.walls[0].height, system)} high, with{' '}
                  {countLabel(starter.openings.length, 'example opening')}. Everything can be edited or
                  deleted afterwards. Skip this to enter your own walls.
                </p>
                <Button variant="secondary" onClick={handleStarterLayout} className="shrink-0">
                  <LayoutTemplate className="h-4 w-4" aria-hidden="true" />
                  Add typical layout
                </Button>
              </div>
            </Card>
          )}
        </section>
      )}

      {step.id === 'walls' && (
        <section ref={stepRef} tabIndex={-1} aria-label="Walls" className="outline-none">
          <WallList
            embedded
            walls={project.walls}
            openings={project.openings}
            measurementSystem={system}
            onAdd={handleAddWall}
            onUpdate={handleUpdateWall}
            onDelete={handleDeleteWall}
            onDuplicate={handleDuplicateWall}
          />
        </section>
      )}

      {step.id === 'openings' && (
        <section ref={stepRef} tabIndex={-1} aria-label="Doors and windows" className="outline-none">
          <OpeningList
            embedded
            openings={project.openings}
            walls={project.walls}
            measurementSystem={system}
            openingDetails={estimate.openingDetails}
            onAdd={handleAddOpening}
            onUpdate={handleUpdateOpening}
            onDelete={handleDeleteOpening}
            onGoToWalls={() => goTo('walls')}
          />
        </section>
      )}

      {step.id === 'framing' && (
        <section ref={stepRef} tabIndex={-1} aria-labelledby="wizard-step-heading" className="space-y-6 outline-none">
          <div>
            <h2 id="wizard-step-heading" className="text-xl font-bold tracking-tight text-zinc-900">
              Framing and prices
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600">
              How the walls are built and what the materials cost, in {getCurrency()}. The defaults
              are a reasonable start; the prices are placeholders until you enter your supplier's.
            </p>
          </div>
          <Card title="Framing" titleAs="h3">
            <FramingSettingsFields
              key={project.id}
              settings={project.settings}
              onChange={(settings) => onChange({ ...project, settings })}
              measurementSystem={system}
            />
          </Card>
          <PriceFields
            key={`${project.id}-${pricesKey}`}
            titleAs="h3"
            prices={project.materialPrices}
            onChange={(materialPrices) => onChange({ ...project, materialPrices })}
            measurementSystem={system}
            boardLength={project.settings.boardLength}
          />
        </section>
      )}

      {step.id === 'estimate' && (
        <section ref={stepRef} tabIndex={-1} aria-labelledby="wizard-step-heading" className="space-y-6 outline-none">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h2 id="wizard-step-heading" className="text-xl font-bold tracking-tight text-zinc-900">
                Estimate
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600">
                {hasWalls
                  ? `${countLabel(project.walls.length, 'wall')}, ${countLabel(project.openings.length, 'opening')}, ${project.settings.wastePercent}% waste allowance. Amounts are in ${getCurrency()}.`
                  : 'There is nothing to estimate until the project has a wall.'}
              </p>
            </div>
            {hasWalls && (
              <div className="no-print flex shrink-0 flex-wrap gap-2 [&>*]:max-sm:flex-1">
                <Button variant="secondary" onClick={() => handleExport('csv')}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  CSV
                </Button>
                <Button variant="secondary" onClick={() => handleExport('pdf')}>
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  PDF
                </Button>
              </div>
            )}
          </div>

          {hasWalls ? (
            <>
              <ResultsDashboard project={project} estimate={estimate} />
              <TakeoffTable
                headingAs="h3"
                lines={estimate.materialLines}
                onUpdateLine={handleUpdateLine}
                onAddCustom={handleAddCustom}
                onDeleteCustom={(lineId) => onChange(removeCustomLine(project, lineId))}
                onResetLineOverride={(lineId) => onChange(resetLineOverride(project, lineId))}
                measurementSystem={system}
                totals={{
                  subtotal: estimate.subtotal,
                  miscHardware: estimate.miscHardware,
                  estimatedTotal: estimate.estimatedTotal,
                }}
              />
              <AssumptionsPanel assumptions={estimate.assumptions} />
            </>
          ) : (
            <EmptyState
              icon={<Ruler className="h-6 w-6" aria-hidden="true" />}
              title="Add a wall first"
              titleAs="h3"
              description="Quantities and costs are calculated from the walls and their openings."
              action={
                <Button size="lg" className="text-sm" onClick={() => goTo('walls')}>
                  Go to walls
                </Button>
              }
            />
          )}
        </section>
      )}

      <div className="no-print flex flex-col-reverse gap-3 border-t border-zinc-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          {previous && (
            <Button variant="secondary" onClick={() => goTo(previous.id)} className="w-full sm:w-auto">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back: {previous.title}
            </Button>
          )}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          {next ? (
            <Button onClick={() => goTo(next.id)}>
              Next: {next.title}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : isDraft ? (
            <Button onClick={handleSave} disabled={!hasWalls}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Save as project
            </Button>
          ) : (
            <Link
              to={`/projects/${project.id}`}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-800 sm:min-h-10"
            >
              Done: open project overview
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmStartOver}
        title="Start over?"
        confirmLabel="Discard and start over"
        onCancel={() => setConfirmStartOver(false)}
        onConfirm={() => {
          setConfirmStartOver(false)
          setNameError(undefined)
          setPricesKey((n) => n + 1)
          onStartOver?.()
          goTo('basics')
        }}
      >
        <p>
          This unsaved estimate
          {project.name.trim() ? (
            <>
              , <strong className="font-semibold text-zinc-900 break-words">{project.name.trim()}</strong>,
            </>
          ) : null}{' '}
          with its {countLabel(project.walls.length, 'wall')} and{' '}
          {countLabel(project.openings.length, 'opening')} will be discarded. Saved projects are not
          affected. This cannot be undone.
        </p>
      </ConfirmDialog>
    </div>
  )
}

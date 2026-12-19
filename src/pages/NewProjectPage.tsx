import { useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { FramingSettingsFields } from '../components/settings/FramingSettingsFields'
import { PropertyTypeSelector } from '../components/property/PropertyTypeSelector'
import { DEFAULT_FRAMING_SETTINGS } from '../data/constants'
import { getPropertyTypeConfig } from '../data/propertyTypes'
import { cn } from '../lib/cn'
import type { FramingSettings, MeasurementSystem } from '../types/project'
import type { PropertyTypeId } from '../types/propertyType'

const MAX_NAME_LENGTH = 80
const MAX_NOTES_LENGTH = 2000

const UNIT_OPTIONS: { value: MeasurementSystem; label: string; detail: string }[] = [
  { value: 'imperial', label: 'Imperial', detail: 'Feet and inches' },
  { value: 'metric', label: 'Metric', detail: 'Metres and millimetres' },
]

function settingsFor(type: PropertyTypeId, previous: FramingSettings): FramingSettings {
  const config = getPropertyTypeConfig(type)
  return {
    ...previous,
    wallThickness: config.defaultWallThickness,
    studSpacing: config.defaultStudSpacing,
    topPlate: config.defaultTopPlate,
  }
}

export function NewProjectPage() {
  const { addProject } = useProjectContext()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const notesId = useId()
  const unitsLabelId = useId()
  const nameRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string>()
  const [projectType, setProjectType] = useState<PropertyTypeId>('residential')
  const [measurementSystem, setMeasurementSystem] = useState<MeasurementSystem>('imperial')
  const [notes, setNotes] = useState('')
  const [settings, setSettings] = useState<FramingSettings>(() =>
    settingsFor('residential', { ...DEFAULT_FRAMING_SETTINGS }),
  )
  const [settingsInvalid, setSettingsInvalid] = useState(false)
  const [submitError, setSubmitError] = useState<string>()

  const handleSelectType = (type: PropertyTypeId) => {
    setProjectType(type)
    setSettings((previous) => settingsFor(type, previous))
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    setSubmitError(undefined)
    const trimmed = name.trim()
    const error =
      trimmed === ''
        ? 'Give the project a name, like "Smith residence".'
        : trimmed.length > MAX_NAME_LENGTH
          ? `Keep the name under ${MAX_NAME_LENGTH} characters.`
          : undefined
    setNameError(error)
    if (error) {
      nameRef.current?.focus()
      return
    }
    if (settingsInvalid) {
      setSubmitError('Fix the highlighted framing option before creating the project.')
      return
    }
    try {
      const project = addProject({
        name: trimmed,
        projectType,
        measurementSystem,
        settings,
        notes: notes.trim(),
      })
      showToast(`Created "${project.name}". Add its walls next.`, 'success')
      navigate(`/projects/${project.id}/walls`)
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'The project could not be saved on this device. Free up some browser storage and try again.',
      )
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title="New project"
        description={
          <>
            Name the project and choose its units and framing. You add walls and openings next.
            Prefer to be walked through it?{' '}
            <Link to="/calculator" className="font-semibold text-brand-800 underline underline-offset-4">
              Use the quick calculator
            </Link>
            .
          </>
        }
      />

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-6">
        <Card title="Project details">
          <div className="space-y-5">
            <Input
              ref={nameRef}
              label="Project name"
              name="project-name"
              autoComplete="off"
              enterKeyHint="next"
              maxLength={MAX_NAME_LENGTH + 20}
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                if (nameError) setNameError(undefined)
              }}
              error={nameError}
              placeholder="Smith residence"
              required
            />

            <div>
              <p id={unitsLabelId} className="text-sm font-medium text-zinc-800">
                Units
              </p>
              <div role="radiogroup" aria-labelledby={unitsLabelId} className="mt-1.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {UNIT_OPTIONS.map((option) => {
                  const checked = measurementSystem === option.value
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
                        onChange={() => setMeasurementSystem(option.value)}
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
              <p className="mt-1.5 text-sm text-zinc-600">
                Units cannot be changed after the project is created.
              </p>
            </div>

            <div>
              <label htmlFor={notesId} className="block text-sm font-medium text-zinc-800">
                Notes (optional)
              </label>
              <textarea
                id={notesId}
                name="project-notes"
                rows={3}
                maxLength={MAX_NOTES_LENGTH}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Site address, client, anything worth remembering"
                className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-base text-zinc-900 placeholder:text-zinc-500 sm:text-sm"
              />
            </div>
          </div>
        </Card>

        <Card>
          <PropertyTypeSelector
            selectedType={projectType}
            onSelectType={handleSelectType}
            measurementSystem={measurementSystem}
          />
        </Card>

        <Card title="Framing" description="Sensible defaults are filled in. Everything here can be changed later in the project's Settings.">
          <FramingSettingsFields
            compact
            settings={settings}
            onChange={setSettings}
            measurementSystem={measurementSystem}
            onInvalidChange={setSettingsInvalid}
          />
        </Card>

        {submitError && <Alert variant="destructive">{submitError}</Alert>}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link
            to="/projects"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 sm:min-h-10"
          >
            Cancel
          </Link>
          <Button type="submit">
            Create project
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </form>
    </div>
  )
}

import { useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Copy, Trash2 } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { Select } from '../components/ui/Select'
import { FramingSettingsFields } from '../components/settings/FramingSettingsFields'
import { useProjectActions } from '../components/projects/useProjectActions'
import { PROJECT_TYPES } from '../data/constants'
import { countLabel } from '../utils/projectDisplay'
import type { Project } from '../types/project'

const MAX_NAME_LENGTH = 80
const MAX_NOTES_LENGTH = 2000

export function SettingsPage() {
  const { activeProject } = useProjectContext()
  // ProjectLayout only renders this page once the project is loaded.
  if (!activeProject) return null
  // Keyed so typed-but-unsaved text never carries over to another project.
  return <SettingsForm key={activeProject.id} project={activeProject} />
}

function SettingsForm({ project }: { project: Project }) {
  const { saveProject, copyProject } = useProjectContext()
  const navigate = useNavigate()
  const notesId = useId()
  const [nameDraft, setNameDraft] = useState<string | null>(null)
  const { requestDelete, dialog } = useProjectActions({
    onDeleted: () => navigate('/projects', { replace: true }),
  })

  const nameText = nameDraft ?? project.name
  const nameError =
    nameDraft === null
      ? undefined
      : nameDraft.trim() === ''
        ? `A project needs a name. It is still saved as "${project.name}".`
        : nameDraft.trim().length > MAX_NAME_LENGTH
          ? `Keep the name under ${MAX_NAME_LENGTH} characters.`
          : undefined

  const handleName = (text: string) => {
    setNameDraft(text)
    const name = text.trim()
    if (name !== '' && name.length <= MAX_NAME_LENGTH && name !== project.name) {
      saveProject({ ...project, name })
    }
  }

  const handleDuplicate = () => {
    const copy = copyProject(project.id)
    if (copy) navigate(`/projects/${copy.id}`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Changes are saved as you make them and the estimate updates straight away."
      />

      <Card title="Project details">
        <div className="space-y-4">
          <Input
            label="Project name"
            name="project-name"
            autoComplete="off"
            enterKeyHint="done"
            maxLength={MAX_NAME_LENGTH + 20}
            value={nameText}
            onChange={(e) => handleName(e.target.value)}
            onBlur={() => {
              if (!nameError) setNameDraft(null)
            }}
            error={nameError}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Project type"
              value={project.projectType}
              onChange={(e) => saveProject({ ...project, projectType: e.target.value as Project['projectType'] })}
              options={PROJECT_TYPES.map((t) => ({ value: t.value, label: t.label }))}
              hint="A label for your records. It does not change the calculation."
            />
            <div>
              <p className="text-sm font-medium text-zinc-800">Units</p>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-700">
                {project.measurementSystem === 'imperial'
                  ? 'Imperial: feet and inches.'
                  : 'Metric: metres and millimetres.'}{' '}
                Units are fixed when a project is created, because the wall and opening sizes
                are stored in them.
              </p>
            </div>
          </div>
          <div>
            <label htmlFor={notesId} className="block text-sm font-medium text-zinc-800">
              Notes
            </label>
            <textarea
              id={notesId}
              name="project-notes"
              rows={4}
              maxLength={MAX_NOTES_LENGTH}
              value={project.notes}
              onChange={(e) => saveProject({ ...project, notes: e.target.value })}
              className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-base text-zinc-900 placeholder:text-zinc-500 sm:text-sm"
              placeholder="Site address, client, anything worth remembering"
            />
            <p className="mt-1 text-sm text-zinc-600">Shown on the project overview. Not included in exports.</p>
          </div>
        </div>
      </Card>

      <Card
        title="Framing"
        description="These drive every quantity in the estimate."
      >
        <FramingSettingsFields
          settings={project.settings}
          onChange={(settings) => saveProject({ ...project, settings })}
          measurementSystem={project.measurementSystem}
        />
      </Card>

      <Card title="Copy or delete">
        <div className="divide-y divide-zinc-100">
          <div className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-zinc-900">Duplicate this project</h3>
              <p className="mt-0.5 text-sm text-zinc-600">
                Makes a separate copy with the same walls, openings, prices and settings.
              </p>
            </div>
            <Button variant="secondary" onClick={handleDuplicate} className="shrink-0">
              <Copy className="h-4 w-4" aria-hidden="true" />
              Duplicate
            </Button>
          </div>
          <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-zinc-900">Delete this project</h3>
              <p className="mt-0.5 text-sm text-zinc-600">
                Removes the project and its {countLabel(project.walls.length, 'wall')} and{' '}
                {countLabel(project.openings.length, 'opening')} for good.
              </p>
            </div>
            <Button variant="danger" onClick={() => requestDelete(project)} className="shrink-0">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete project…
            </Button>
          </div>
        </div>
      </Card>

      {dialog}
    </div>
  )
}

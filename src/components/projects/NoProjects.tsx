import { Link, useNavigate } from 'react-router-dom'
import { FolderKanban, Plus, Upload } from 'lucide-react'
import { useProjectContext } from '../../context/ProjectContext'
import { useToast } from '../../context/ToastContext'
import { useBackup } from '../../hooks/useBackup'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'

/** Empty state for a workspace with no projects: every way to get started. */
export function NoProjects() {
  const { restoreDemo } = useProjectContext()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const backup = useBackup()

  const loadSample = () => {
    const demo = restoreDemo()
    if (demo) navigate(`/projects/${demo.id}`)
    else showToast('The sample project could not be saved on this device.', 'error')
  }

  return (
    <EmptyState
      icon={<FolderKanban className="h-6 w-6" aria-hidden="true" />}
      title="No projects yet"
      description="Create a project, add its walls and openings, and get a framing material list with costs. Not sure where to start? Open the sample project."
      action={
        <>
          <Link
            to="/projects/new"
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-zinc-900 px-5 text-sm font-semibold text-white hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New project
          </Link>
          <Button variant="secondary" size="lg" className="text-sm" onClick={loadSample}>
            Open sample project
          </Button>
          <Button variant="secondary" size="lg" className="text-sm" onClick={backup.chooseFile}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Import backup
          </Button>
          <input {...backup.inputProps} />
        </>
      }
    />
  )
}

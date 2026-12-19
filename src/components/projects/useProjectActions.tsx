import { useState } from 'react'
import type { Project } from '../../types/project'
import { useProjectContext } from '../../context/ProjectContext'
import { useToast } from '../../context/ToastContext'
import { countLabel } from '../../utils/projectDisplay'
import { ConfirmDialog } from '../ui/ConfirmDialog'

/**
 * Duplicate and delete for a project, with a confirmation that names the
 * project. Render `dialog` once in the page.
 */
export function useProjectActions(options: { onDeleted?: (project: Project) => void } = {}) {
  const { removeProject, copyProject, projects } = useProjectContext()
  const { showToast } = useToast()
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null)

  const duplicate = (project: Project) => {
    const copy = copyProject(project.id)
    if (copy) showToast(`Duplicated as "${copy.name}".`, 'success')
    else showToast('The project could not be duplicated.', 'error')
  }

  const confirmDelete = () => {
    if (!pendingDelete) return
    const project = pendingDelete
    setPendingDelete(null)
    removeProject(project.id)
    showToast(`Deleted "${project.name}".`, 'success')
    options.onDeleted?.(project)
  }

  // If the project disappears while the dialog is open (another tab), close it.
  const target = pendingDelete && projects.some((p) => p.id === pendingDelete.id) ? pendingDelete : null

  const dialog = (
    <ConfirmDialog
      open={target !== null}
      title="Delete this project?"
      confirmLabel="Delete project"
      onConfirm={confirmDelete}
      onCancel={() => setPendingDelete(null)}
    >
      {target && (
        <>
          <p>
            <strong className="font-semibold text-zinc-900 break-words">{target.name}</strong> will
            be deleted with its {countLabel(target.walls.length, 'wall')},{' '}
            {countLabel(target.openings.length, 'opening')}, prices and estimate.
          </p>
          <p className="mt-2">This cannot be undone.</p>
        </>
      )}
    </ConfirmDialog>
  )

  return { duplicate, requestDelete: setPendingDelete, dialog }
}

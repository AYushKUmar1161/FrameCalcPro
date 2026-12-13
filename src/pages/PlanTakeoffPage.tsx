import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { PlanTakeoffWorkspace } from '../features/planTakeoff/PlanTakeoffWorkspace'

export function PlanTakeoffPage() {
  const { id } = useParams<{ id: string }>()
  const { loadProject, activeProject, saveProject } = useProjectContext()
  const { showToast } = useToast()

  useEffect(() => {
    if (id && (!activeProject || activeProject.id !== id)) {
      loadProject(id)
    }
  }, [id, activeProject, loadProject])

  if (!activeProject || activeProject.id !== id) {
    return <div className="flex items-center justify-center py-20"><p className="text-zinc-500">Loading…</p></div>
  }

  return (
    <PlanTakeoffWorkspace
      key={activeProject.id}
      project={activeProject}
      onSaveProject={saveProject}
      onToast={showToast}
    />
  )
}

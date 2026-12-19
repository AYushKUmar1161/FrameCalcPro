import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { OpeningList } from '../components/openings/OpeningList'
import type { Opening } from '../types/project'

export function OpeningsPage() {
  const { activeProject, estimate, saveProject } = useProjectContext()
  const { showToast } = useToast()

  // ProjectLayout only renders this page once the project is loaded.
  if (!activeProject || !estimate) return null

  const handleAdd = (opening: Opening) => {
    saveProject({ ...activeProject, openings: [...activeProject.openings, opening] })
    showToast(`Added "${opening.name}".`, 'success')
  }

  const handleUpdate = (opening: Opening) => {
    saveProject({
      ...activeProject,
      openings: activeProject.openings.map((o) => (o.id === opening.id ? opening : o)),
    })
    showToast(`Updated "${opening.name}".`, 'success')
  }

  const handleDelete = (openingId: string) => {
    const opening = activeProject.openings.find((o) => o.id === openingId)
    saveProject({
      ...activeProject,
      openings: activeProject.openings.filter((o) => o.id !== openingId),
    })
    showToast(`Deleted "${opening?.name ?? 'opening'}".`, 'success')
  }

  return (
    <OpeningList
      openings={activeProject.openings}
      walls={activeProject.walls}
      measurementSystem={activeProject.measurementSystem}
      openingDetails={estimate.openingDetails}
      onAdd={handleAdd}
      onUpdate={handleUpdate}
      onDelete={handleDelete}
      wallsHref={`/projects/${activeProject.id}/walls`}
    />
  )
}

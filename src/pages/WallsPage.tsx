import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { WallList } from '../components/walls/WallList'
import type { Wall } from '../types/project'
import { duplicateWall, removeWall } from '../utils/projectEdits'

export function WallsPage() {
  const { activeProject, saveProject } = useProjectContext()
  const { showToast } = useToast()

  // ProjectLayout only renders this page once the project is loaded.
  if (!activeProject) return null

  const handleAdd = (wall: Wall) => {
    saveProject({ ...activeProject, walls: [...activeProject.walls, wall] })
    showToast(`Added "${wall.name}".`, 'success')
  }

  const handleUpdate = (wall: Wall) => {
    saveProject({
      ...activeProject,
      walls: activeProject.walls.map((w) => (w.id === wall.id ? wall : w)),
    })
    showToast(`Updated "${wall.name}".`, 'success')
  }

  const handleDelete = (wallId: string) => {
    const wall = activeProject.walls.find((w) => w.id === wallId)
    const { project, removedOpenings } = removeWall(activeProject, wallId)
    saveProject(project)
    showToast(
      removedOpenings.length > 0
        ? `Deleted "${wall?.name ?? 'wall'}" and ${removedOpenings.length} opening${removedOpenings.length === 1 ? '' : 's'}.`
        : `Deleted "${wall?.name ?? 'wall'}".`,
      'success',
    )
  }

  const handleDuplicate = (wall: Wall) => {
    const { project, copy } = duplicateWall(activeProject, wall)
    saveProject(project)
    showToast(`Added "${copy.name}". Openings were not copied.`, 'success')
  }

  return (
    <WallList
      walls={activeProject.walls}
      openings={activeProject.openings}
      measurementSystem={activeProject.measurementSystem}
      onAdd={handleAdd}
      onUpdate={handleUpdate}
      onDelete={handleDelete}
      onDuplicate={handleDuplicate}
    />
  )
}

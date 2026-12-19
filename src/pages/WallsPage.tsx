import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { WallList } from '../components/walls/WallList'
import type { Wall } from '../types/project'
import { generateId } from '../utils/id'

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
    const removedOpenings = activeProject.openings.filter((o) => o.wallId === wallId)
    const removedIds = new Set(removedOpenings.map((o) => o.id))
    saveProject({
      ...activeProject,
      walls: activeProject.walls.filter((w) => w.id !== wallId),
      // Openings cannot exist without their wall.
      openings: activeProject.openings.filter((o) => !removedIds.has(o.id)),
    })
    showToast(
      removedOpenings.length > 0
        ? `Deleted "${wall?.name ?? 'wall'}" and ${removedOpenings.length} opening${removedOpenings.length === 1 ? '' : 's'}.`
        : `Deleted "${wall?.name ?? 'wall'}".`,
      'success',
    )
  }

  const handleDuplicate = (wall: Wall) => {
    const names = new Set(activeProject.walls.map((w) => w.name))
    const base = wall.name.replace(/ \(copy( \d+)?\)$/i, '')
    let name = `${base} (copy)`
    for (let n = 2; names.has(name); n++) name = `${base} (copy ${n})`
    saveProject({
      ...activeProject,
      walls: [...activeProject.walls, { ...wall, id: generateId(), name }],
    })
    showToast(`Added "${name}". Openings were not copied.`, 'success')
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

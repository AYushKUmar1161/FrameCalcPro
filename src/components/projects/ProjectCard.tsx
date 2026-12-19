import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Copy, FolderOpen, MoreVertical, Trash2 } from 'lucide-react'
import type { Project } from '../../types/project'
import { calculateFramingEstimate } from '../../services/framingCalculator'
import { formatProjectTypeLabel } from '../../services/exportService'
import { formatCurrency } from '../../utils/calculations'
import { countLabel, formatDate, studSpacingLabel, unitSystemLabel } from '../../utils/projectDisplay'
import { Badge } from '../ui/Badge'
import { Dropdown } from '../ui/Dropdown'

interface ProjectCardProps {
  project: Project
  onDuplicate: (project: Project) => void
  onDelete: (project: Project) => void
  /** Heading level for the project name. */
  headingAs?: 'h2' | 'h3'
}

export function ProjectCard({ project, onDuplicate, onDelete, headingAs: Heading = 'h3' }: ProjectCardProps) {
  const navigate = useNavigate()
  const estimate = useMemo(() => calculateFramingEstimate(project), [project])
  const hasWalls = project.walls.length > 0

  return (
    <article className="relative flex min-w-0 flex-col rounded-xl border border-zinc-200 bg-white p-4 shadow-2xs transition-colors hover:border-zinc-300 focus-within:border-brand-300 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Heading className="text-base font-semibold leading-snug text-zinc-900 break-words">
            {/* The stretched link makes the whole card open the project. */}
            <Link
              to={`/projects/${project.id}`}
              className="rounded after:absolute after:inset-0 after:rounded-xl hover:text-brand-800 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand-600"
            >
              {project.name}
            </Link>
          </Heading>
          <p className="mt-1 text-sm text-zinc-600">Updated {formatDate(project.updatedAt)}</p>
        </div>
        <Dropdown
          className="relative z-10 -mr-2 -mt-2 shrink-0"
          trigger={
            <button
              type="button"
              aria-label={`Actions for ${project.name}`}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
            >
              <MoreVertical className="h-5 w-5" aria-hidden="true" />
            </button>
          }
          items={[
            {
              label: 'Open',
              icon: <FolderOpen className="h-4 w-4" />,
              onClick: () => navigate(`/projects/${project.id}`),
            },
            {
              label: 'Duplicate',
              icon: <Copy className="h-4 w-4" />,
              onClick: () => onDuplicate(project),
            },
            {
              label: 'Delete…',
              icon: <Trash2 className="h-4 w-4" />,
              danger: true,
              onClick: () => onDelete(project),
            },
          ]}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge>{formatProjectTypeLabel(project)}</Badge>
        <Badge variant="outline">{unitSystemLabel(project)}</Badge>
      </div>

      <p className="mt-3 text-sm text-zinc-600">
        {countLabel(project.walls.length, 'wall')} ·{' '}
        {countLabel(project.openings.length, 'opening')} · {studSpacingLabel(project)}
      </p>

      <div className="mt-4 border-t border-zinc-100 pt-3">
        <p className="text-sm text-zinc-600">Estimated materials</p>
        <p className="text-lg font-bold text-zinc-900 tabular-nums break-words">
          {hasWalls ? formatCurrency(estimate.estimatedTotal) : 'No walls yet'}
        </p>
      </div>
    </article>
  )
}

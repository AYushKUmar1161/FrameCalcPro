import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Calculator, Plus } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { useCurrency } from '../hooks/useCurrency'
import { PageHeader } from '../components/ui/PageHeader'
import { StatTile } from '../components/ui/StatTile'
import { ProjectCard } from '../components/projects/ProjectCard'
import { NoProjects } from '../components/projects/NoProjects'
import { useProjectActions } from '../components/projects/useProjectActions'
import { calculateFramingEstimate } from '../services/framingCalculator'
import { formatCurrency } from '../utils/calculations'
import { countLabel } from '../utils/projectDisplay'

const RECENT_LIMIT = 6

export function DashboardPage() {
  const { projects } = useProjectContext()
  const currency = useCurrency()
  const actions = useProjectActions()

  const totals = useMemo(() => {
    let cost = 0
    let walls = 0
    let openings = 0
    let estimated = 0
    for (const project of projects) {
      walls += project.walls.length
      openings += project.openings.reduce((sum, o) => sum + o.quantity, 0)
      if (project.walls.length > 0) {
        cost += calculateFramingEstimate(project).estimatedTotal
        estimated++
      }
    }
    return { cost, walls, openings, estimated }
  }, [projects])

  const recent = projects.slice(0, RECENT_LIMIT)

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title="Dashboard"
        description="Your framing projects and their estimated material costs."
        actions={
          <>
            <Link
              to="/calculator"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 sm:h-10"
            >
              <Calculator className="h-4 w-4" aria-hidden="true" />
              Quick calculator
            </Link>
            <Link
              to="/projects/new"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-800 sm:hidden"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New project
            </Link>
          </>
        }
      />

      {projects.length === 0 ? (
        <NoProjects />
      ) : (
        <>
          <section aria-labelledby="totals-heading">
            <h2 id="totals-heading" className="sr-only">
              Totals across all projects
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
              <StatTile
                emphasis
                label={`Estimated materials (${currency})`}
                value={formatCurrency(totals.cost)}
                detail={
                  totals.estimated === projects.length
                    ? `Across ${countLabel(projects.length, 'project')}`
                    : `${totals.estimated} of ${countLabel(projects.length, 'project')} have walls`
                }
              />
              <StatTile label="Projects" value={projects.length} detail="Saved in this workspace" />
              <StatTile label="Walls" value={totals.walls} detail="Across all projects" />
              <StatTile
                label="Doors and windows"
                value={totals.openings}
                detail="Counting quantities"
              />
            </div>
          </section>

          <section aria-labelledby="recent-heading" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 id="recent-heading" className="text-lg font-semibold tracking-tight text-zinc-900">
                {projects.length > RECENT_LIMIT ? 'Recently updated' : 'Projects'}
              </h2>
              {projects.length > RECENT_LIMIT && (
                <Link
                  to="/projects"
                  className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800 hover:underline underline-offset-4"
                >
                  All {projects.length} projects
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 sm:gap-4">
              {recent.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  onDuplicate={actions.duplicate}
                  onDelete={actions.requestDelete}
                />
              ))}
            </div>
          </section>
        </>
      )}

      {actions.dialog}
    </div>
  )
}

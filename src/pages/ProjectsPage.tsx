import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search, SearchX } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { Select } from '../components/ui/Select'
import { NoProjects } from '../components/projects/NoProjects'
import { ProjectCard } from '../components/projects/ProjectCard'
import { useProjectActions } from '../components/projects/useProjectActions'
import { formatProjectTypeLabel } from '../services/exportService'
import { countLabel } from '../utils/projectDisplay'

type SortKey = 'updated' | 'name' | 'created'

const SORT_OPTIONS = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'created', label: 'Newest first' },
] as const

export function ProjectsPage() {
  const { projects } = useProjectContext()
  const actions = useProjectActions()
  const [search, setSearch] = useState('')
  const [type, setType] = useState('all')
  const [sort, setSort] = useState<SortKey>('updated')

  const typeOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const project of projects) {
      if (!seen.has(project.projectType)) {
        seen.set(project.projectType, formatProjectTypeLabel({ ...project, propertyConfig: undefined }))
      }
    }
    return [
      { value: 'all', label: 'All types' },
      ...[...seen.entries()]
        .sort((a, b) => a[1].localeCompare(b[1]))
        .map(([value, label]) => ({ value, label })),
    ]
  }, [projects])

  // A type whose last project was just deleted falls back to "all".
  const activeType = typeOptions.some((o) => o.value === type) ? type : 'all'

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase()
    const filtered = projects.filter(
      (p) =>
        (activeType === 'all' || p.projectType === activeType) &&
        (query === '' ||
          p.name.toLowerCase().includes(query) ||
          p.notes.toLowerCase().includes(query)),
    )
    const time = (iso: string) => new Date(iso).getTime() || 0
    return filtered.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      if (sort === 'created') return time(b.createdAt) - time(a.createdAt)
      return time(b.updatedAt) - time(a.updatedAt)
    })
  }, [projects, search, activeType, sort])

  const filtering = search.trim() !== '' || activeType !== 'all'

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title="Projects"
        description="Every project saved in this workspace."
        actions={
          <Link
            to="/projects/new"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-800 sm:hidden"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New project
          </Link>
        }
      />

      {projects.length === 0 ? (
        <NoProjects />
      ) : (
        <>
          <form
            role="search"
            aria-label="Filter projects"
            onSubmit={(event) => event.preventDefault()}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_14rem_14rem]"
          >
            <div className="sm:col-span-2 lg:col-span-1">
              <Input
                label="Search"
                type="search"
                name="project-search"
                autoComplete="off"
                enterKeyHint="search"
                placeholder="Project name or notes"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
              />
            </div>
            <Select
              label="Type"
              value={activeType}
              onChange={(event) => setType(event.target.value)}
              options={typeOptions}
            />
            <Select
              label="Sort by"
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              options={SORT_OPTIONS}
            />
          </form>

          <p className="text-sm text-zinc-600" role="status" aria-live="polite">
            {filtering
              ? `Showing ${visible.length} of ${countLabel(projects.length, 'project')}`
              : countLabel(projects.length, 'project')}
          </p>

          {visible.length === 0 ? (
            <EmptyState
              icon={<SearchX className="h-6 w-6" aria-hidden="true" />}
              title="No projects match"
              description="Try a different search or type."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('')
                    setType('all')
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 sm:gap-4">
              {visible.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  headingAs="h2"
                  onDuplicate={actions.duplicate}
                  onDelete={actions.requestDelete}
                />
              ))}
            </div>
          )}
        </>
      )}

      {actions.dialog}
    </div>
  )
}

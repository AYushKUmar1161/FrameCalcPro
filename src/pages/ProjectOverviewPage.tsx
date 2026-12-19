import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Check, Copy, MoreHorizontal, Trash2 } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { formatCurrency, formatNumber } from '../utils/calculations'
import { ResultsDashboard } from '../components/dashboard/ResultsDashboard'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { Dropdown } from '../components/ui/Dropdown'
import { PageHeader } from '../components/ui/PageHeader'
import { useProjectActions } from '../components/projects/useProjectActions'
import { formatProjectTypeLabel } from '../services/exportService'
import { getDefaultMaterialPrices } from '../data/defaultPrices'
import { countLabel, formatDate, studSpacingLabel, unitSystemLabel } from '../utils/projectDisplay'
import { cn } from '../lib/cn'
import type { MaterialPrices } from '../types/project'

const primaryLink =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-800 sm:min-h-10'
const secondaryLink =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 sm:min-h-10'

export function ProjectOverviewPage() {
  const { activeProject, estimate, copyProject } = useProjectContext()
  const navigate = useNavigate()
  const { requestDelete, dialog } = useProjectActions({
    onDeleted: () => navigate('/projects', { replace: true }),
  })

  // ProjectLayout only renders this page once the project is loaded.
  if (!activeProject || !estimate) return null

  const base = `/projects/${activeProject.id}`
  const hasWalls = activeProject.walls.length > 0
  const hasOpenings = activeProject.openings.length > 0
  const defaults = getDefaultMaterialPrices()
  const pricesEdited = (Object.keys(defaults) as (keyof MaterialPrices)[]).some(
    (key) => activeProject.materialPrices[key] !== defaults[key],
  )

  const steps = [
    {
      to: `${base}/walls`,
      title: 'Add the walls',
      detail: hasWalls ? countLabel(activeProject.walls.length, 'wall') + ' entered' : 'Length and height of each wall',
      done: hasWalls,
    },
    {
      to: `${base}/openings`,
      title: 'Add doors and windows',
      detail: hasOpenings
        ? countLabel(activeProject.openings.length, 'opening') + ' entered'
        : 'Optional. Each one adds a header and extra studs',
      done: hasOpenings,
    },
    {
      to: `${base}/materials`,
      title: 'Check the prices',
      detail: pricesEdited ? 'Prices edited for this project' : 'Still using the placeholder prices',
      done: pricesEdited,
    },
    {
      to: `${base}/estimate`,
      title: 'Review the estimate',
      detail: hasWalls ? `${formatCurrency(estimate.estimatedTotal)} estimated` : 'Available once there is a wall',
      done: false,
    },
  ]
  const nextStep = steps.find((s) => !s.done) ?? steps[steps.length - 1]

  const topLines = [...estimate.materialLines].sort((a, b) => b.totalCost - a.totalCost).slice(0, 5)

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        title={activeProject.name}
        description={
          <>
            {formatProjectTypeLabel(activeProject)} · {unitSystemLabel(activeProject)} units · Studs at{' '}
            {studSpacingLabel(activeProject)} · Last changed {formatDate(activeProject.updatedAt)}
          </>
        }
        actions={
          <>
            {hasWalls ? (
              <Link to={`${base}/estimate`} className={primaryLink}>
                View estimate
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <Link to={`${base}/walls`} className={primaryLink}>
                Add walls
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
            <Dropdown
              align="right"
              trigger={
                <span className={cn(secondaryLink, 'px-3')}>
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Project actions</span>
                </span>
              }
              items={[
                {
                  id: 'duplicate',
                  label: 'Duplicate project',
                  icon: <Copy className="h-4 w-4" aria-hidden="true" />,
                  onClick: () => {
                    const copy = copyProject(activeProject.id)
                    if (copy) navigate(`/projects/${copy.id}`)
                  },
                },
                {
                  id: 'delete',
                  label: 'Delete project…',
                  icon: <Trash2 className="h-4 w-4" aria-hidden="true" />,
                  destructive: true,
                  onClick: () => requestDelete(activeProject),
                },
              ]}
            />
          </>
        }
      />

      {activeProject.notes.trim() !== '' && (
        <p className="max-w-3xl whitespace-pre-line rounded-xl border border-zinc-200 bg-white p-4 text-sm leading-relaxed text-zinc-700 break-words">
          {activeProject.notes}
        </p>
      )}

      <Card title="Steps" description="Work through these in order, or jump to any tab above.">
        <ol className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {steps.map((step, index) => {
            const isNext = step === nextStep
            return (
              <li key={step.to}>
                <Link
                  to={step.to}
                  aria-current={isNext ? 'step' : undefined}
                  className={cn(
                    'flex h-full min-h-[4.5rem] items-start gap-3 rounded-xl border p-3.5 transition-colors',
                    isNext ? 'border-zinc-900 bg-white ring-1 ring-zinc-900' : 'border-zinc-200 bg-white hover:border-zinc-400',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums',
                      step.done ? 'bg-emerald-700 text-white' : isNext ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-700',
                    )}
                    aria-hidden="true"
                  >
                    {step.done ? <Check className="h-4 w-4" strokeWidth={3} /> : index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-900">
                      {step.title}
                      {step.done && <span className="sr-only">(done)</span>}
                      {isNext && <Badge variant="brand">Next</Badge>}
                    </span>
                    <span className="mt-0.5 block text-sm text-zinc-600 tabular-nums">{step.detail}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ol>
      </Card>

      {hasWalls && (
        <>
          <ResultsDashboard project={activeProject} estimate={estimate} />

          <Card
            title="Largest costs"
            action={
              <Link
                to={`${base}/estimate`}
                className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-800 underline-offset-4 hover:underline sm:min-h-0"
              >
                Full material list
              </Link>
            }
          >
            <table className="w-full text-sm">
              <caption className="sr-only">The five most expensive lines of the estimate</caption>
              <thead>
                <tr className="border-b border-zinc-200 text-left text-zinc-600">
                  <th scope="col" className="py-2 pr-3 font-medium">Material</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Order qty</th>
                  <th scope="col" className="py-2 pl-3 text-right font-medium">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {topLines.map((line) => (
                  <tr key={line.id}>
                    <th scope="row" className="py-2 pr-3 text-left font-normal">
                      <span className="block font-medium text-zinc-900 break-words">{line.material}</span>
                      <span className="block text-zinc-600 break-words">{line.size}</span>
                    </th>
                    <td className="px-3 py-2 text-right align-top tabular-nums text-zinc-700">
                      {formatNumber(line.quantityWithWaste, Number.isInteger(line.quantityWithWaste) ? 0 : 2)}
                    </td>
                    <td className="py-2 pl-3 text-right align-top font-semibold tabular-nums text-zinc-900 whitespace-nowrap">
                      {formatCurrency(line.totalCost)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-zinc-200">
                  <th scope="row" colSpan={2} className="py-2.5 pr-3 text-left font-semibold text-zinc-900">
                    Estimated total, all {estimate.materialLines.length} lines and misc hardware
                  </th>
                  <td className="py-2.5 pl-3 text-right font-bold tabular-nums text-zinc-900 whitespace-nowrap">
                    {formatCurrency(estimate.estimatedTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </Card>
        </>
      )}

      {dialog}
    </div>
  )
}

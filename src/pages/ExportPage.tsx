import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Braces, FileSpreadsheet, FileText, Printer, Ruler } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { formatCurrency } from '../utils/calculations'
import { getCurrency } from '../utils/currency'
import { countLabel, formatDate, unitSystemLabel } from '../utils/projectDisplay'
import {
  downloadTextFile,
  exportToCsv,
  exportToPdf,
  formatProjectTypeLabel,
  safeFileName,
} from '../services/exportService'

interface ExportOption {
  id: string
  icon: ReactNode
  title: string
  description: string
  label: string
  primary?: boolean
  run: () => void
}

export function ExportPage() {
  const { activeProject, estimate } = useProjectContext()
  const { showToast } = useToast()

  // ProjectLayout only renders this page once the project is loaded.
  if (!activeProject || !estimate) return null

  const hasWalls = activeProject.walls.length > 0

  const attempt = (action: () => void, done: string, failed: string) => () => {
    try {
      action()
      showToast(done, 'success')
    } catch {
      showToast(failed, 'error')
    }
  }

  const options: ExportOption[] = [
    {
      id: 'pdf',
      icon: <FileText className="h-5 w-5" aria-hidden="true" />,
      title: 'PDF estimate',
      description:
        'A report to hand to a client or supplier: totals, the full material list, assumptions and the disclaimer.',
      label: 'Download PDF',
      primary: true,
      run: attempt(
        () => exportToPdf(activeProject, estimate),
        'PDF saved to your downloads.',
        'The PDF could not be created. Try again, or print the Estimate page instead.',
      ),
    },
    {
      id: 'csv',
      icon: <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />,
      title: 'CSV spreadsheet',
      description:
        'The material list as rows and columns, for Excel, Google Sheets or other estimating software.',
      label: 'Download CSV',
      run: attempt(
        () => exportToCsv(activeProject, estimate),
        'CSV saved to your downloads.',
        'The CSV could not be created. Try again.',
      ),
    },
    {
      id: 'json',
      icon: <Braces className="h-5 w-5" aria-hidden="true" />,
      title: 'Project file',
      description:
        'This one project as a JSON file. Bring it back, here or on another device, with Import backup in the More actions menu.',
      label: 'Download project file',
      run: attempt(
        () =>
          downloadTextFile(
            `${safeFileName(activeProject.name)}_project.json`,
            JSON.stringify(activeProject, null, 2),
            'application/json',
          ),
        'Project file saved to your downloads.',
        'The project file could not be created. Try again.',
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Export"
        description="Download the estimate to share it, or keep a copy of the project."
      />

      <dl className="grid grid-cols-1 gap-x-8 gap-y-3 rounded-xl border border-zinc-200 bg-white p-4 text-sm sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
        <div className="min-w-0">
          <dt className="text-zinc-600">Project</dt>
          <dd className="font-semibold text-zinc-900 break-words">{activeProject.name}</dd>
          <dd className="text-zinc-600">{formatProjectTypeLabel(activeProject)}</dd>
        </div>
        <div>
          <dt className="text-zinc-600">Contents</dt>
          <dd className="font-semibold text-zinc-900">
            {countLabel(activeProject.walls.length, 'wall')},{' '}
            {countLabel(activeProject.openings.length, 'opening')}
          </dd>
          <dd className="text-zinc-600">{unitSystemLabel(activeProject)}</dd>
        </div>
        <div>
          <dt className="text-zinc-600">Estimated total ({getCurrency()})</dt>
          <dd className="font-semibold text-zinc-900 tabular-nums">
            {formatCurrency(estimate.estimatedTotal)}
          </dd>
        </div>
        <div>
          <dt className="text-zinc-600">Last changed</dt>
          <dd className="font-semibold text-zinc-900">{formatDate(activeProject.updatedAt)}</dd>
        </div>
      </dl>

      {!hasWalls ? (
        <EmptyState
          icon={<Ruler className="h-6 w-6" aria-hidden="true" />}
          title="Nothing to export yet"
          titleAs="h2"
          description="Add at least one wall so there is an estimate to export."
          action={
            <Link
              to={`/projects/${activeProject.id}/walls`}
              className="inline-flex h-11 items-center rounded-lg bg-zinc-900 px-5 text-sm font-semibold text-white hover:bg-zinc-800"
            >
              Add walls
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {options.map((option) => (
            <li
              key={option.id}
              className="flex flex-col rounded-xl border border-zinc-200 bg-white p-4 sm:p-5"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700">
                  {option.icon}
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-zinc-900">{option.title}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-zinc-600">{option.description}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-1 items-end">
                <Button
                  variant={option.primary ? 'primary' : 'secondary'}
                  className="w-full sm:w-auto"
                  onClick={option.run}
                >
                  {option.label}
                </Button>
              </div>
            </li>
          ))}
          <li className="flex flex-col rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700">
                <Printer className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-zinc-900">Print</h2>
                <p className="mt-1 text-sm leading-relaxed text-zinc-600">
                  Printing is done from the Estimate page, which lays out the summary, material
                  list and assumptions for paper.
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-1 items-end">
              <Link
                to={`/projects/${activeProject.id}/estimate`}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 sm:min-h-10 sm:w-auto"
              >
                Open the Estimate page
              </Link>
            </div>
          </li>
        </ul>
      )}

      <p className="text-sm leading-relaxed text-zinc-600">
        To copy every project at once, use Download backup in the More actions menu at the top of
        the page.
      </p>
    </div>
  )
}

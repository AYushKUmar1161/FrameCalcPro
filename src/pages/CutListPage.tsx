import { useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useParams } from 'react-router-dom'
import { ClipboardList, Download, FileText, LayoutList, Printer, Ruler, ShoppingCart } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { cn } from '../lib/cn'
import { Alert } from '../components/ui/Alert'
import { Button, buttonSizes, buttonVariants } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Tabs } from '../components/ui/Tabs'
import type { FramingEstimate } from '../types/estimate'
import type { Project } from '../types/project'
import { CutListPrintView, type CutListPrintMode } from '../features/cutlist/components/CutListPrintView'
import { CutListSettingsCard } from '../features/cutlist/components/CutListSettingsCard'
import { CutListSummary } from '../features/cutlist/components/CutListSummary'
import { CuttingDiagrams } from '../features/cutlist/components/CuttingDiagrams'
import { ShoppingListTable } from '../features/cutlist/components/ShoppingListTable'
import { WallTickets } from '../features/cutlist/components/WallTickets'
import { useCutListSettings } from '../features/cutlist/hooks/useCutListSettings'
import { CUT_LIST_LIMITS, exportCutListCsv, exportCutListPdf } from '../features/cutlist/lib/exportCutList'
import { CUT_LIST_ASSUMPTIONS } from '../features/cutlist/lib/pieces'
import { buildCutListPlan, suggestStockPrice } from '../features/cutlist/lib/plan'
import '../features/cutlist/cutlist.css'

type ViewId = 'diagrams' | 'shopping' | 'tickets'

const PRINTING_CLASS = 'cutlist-printing'

function CutListContent({ project, estimate }: { project: Project; estimate: FramingEstimate }) {
  const { showToast } = useToast()
  const { settings, update, reset, isCustomised } = useCutListSettings(project)
  const [view, setView] = useState<ViewId>('diagrams')
  const [printing, setPrinting] = useState(false)
  const [printMode, setPrintMode] = useState<CutListPrintMode>('full')
  const system = project.measurementSystem

  const plan = useMemo(() => buildCutListPlan(project, estimate, settings), [project, estimate, settings])

  // Build the print sheet only while printing (Ctrl+P or the Print button).
  useEffect(() => {
    const before = () => {
      document.body.classList.add(PRINTING_CLASS)
      flushSync(() => setPrinting(true))
    }
    const after = () => {
      document.body.classList.remove(PRINTING_CLASS)
      setPrinting(false)
      setPrintMode('full')
    }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
      document.body.classList.remove(PRINTING_CLASS)
    }
  }, [])

  const print = (mode: CutListPrintMode) => {
    // Commit the mode before the browser snapshots the page for printing.
    flushSync(() => setPrintMode(mode))
    window.print()
  }

  const handlePdf = () => {
    try {
      exportCutListPdf(project, plan, settings)
      showToast('Cut list PDF downloaded.', 'success')
    } catch {
      showToast('Failed to export the cut list PDF.', 'error')
    }
  }

  const handleCsv = () => {
    try {
      exportCutListCsv(project, plan, settings)
      showToast('Cut list CSV downloaded.', 'success')
    } catch {
      showToast('Failed to export the cut list CSV.', 'error')
    }
  }

  const sizes = plan.sizes.map((size) => ({ size: size.size, label: size.label }))
  const layoutCount = plan.totals.boards
  const tabs = [
    { id: 'diagrams', label: 'Cutting diagrams', icon: <LayoutList className="h-4 w-4" />, badge: layoutCount },
    { id: 'shopping', label: 'Shopping list', icon: <ShoppingCart className="h-4 w-4" />, badge: plan.shopping.length },
    { id: 'tickets', label: 'Wall cut tickets', icon: <ClipboardList className="h-4 w-4" />, badge: plan.tickets.length },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-zinc-900">Cut List &amp; Lumber Order</h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-600">
            Which stock boards to buy and how to cut each one, for {project.walls.length} wall
            {project.walls.length !== 1 ? 's' : ''} and {project.openings.length} opening
            {project.openings.length !== 1 ? 's' : ''}.
          </p>
        </div>
        <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Button variant="secondary" className="h-11 px-3 sm:h-9" onClick={() => print('full')}>
            <Printer className="h-4 w-4" aria-hidden="true" /> Print
          </Button>
          <Button variant="secondary" className="h-11 px-3 sm:h-9" onClick={handleCsv} aria-label="Download the cut list as CSV">
            <Download className="h-4 w-4" aria-hidden="true" /> CSV
          </Button>
          <Button className="h-11 px-3 sm:h-9" onClick={handlePdf} aria-label="Download the cut list as PDF">
            <FileText className="h-4 w-4" aria-hidden="true" /> PDF
          </Button>
        </div>
      </div>

      {plan.hasErrors && (
        <Alert variant="destructive" title="Some pieces could not be planned">
          The order below is incomplete. Each affected lumber size lists what is missing under Cutting
          diagrams.
        </Alert>
      )}
      {plan.notes.length > 0 && (
        <Alert variant="warning" title="Framing notes">
          <ul className="list-disc space-y-0.5 pl-4">
            {plan.notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        </Alert>
      )}

      <CutListSummary
        plan={plan}
        system={system}
        objective={settings.objective}
        boardLengthFt={project.settings.boardLength}
      />

      <CutListSettingsCard
        settings={settings}
        sizes={sizes}
        system={system}
        uncountedPieces={plan.reconciliation.uncountedPieces}
        isCustomised={isCustomised}
        suggestPrice={(size, lengthIn) => suggestStockPrice(size, lengthIn, project)}
        onChange={update}
        onReset={reset}
      />

      <div className="space-y-4">
        <Tabs tabs={tabs} activeTab={view} onChange={(id) => setView(id as ViewId)} />
        <div role="tabpanel" aria-label={tabs.find((tab) => tab.id === view)?.label}>
          {view === 'diagrams' && (
            <CuttingDiagrams plan={plan} walls={project.walls} kerfIn={settings.kerfIn} system={system} />
          )}
          {view === 'shopping' && <ShoppingListTable plan={plan} system={system} />}
          {view === 'tickets' && (
            <WallTickets
              projectId={project.id}
              tickets={plan.tickets}
              system={system}
              onPrint={() => print('tickets')}
            />
          )}
        </div>
      </div>

      <details className="group rounded-xl border border-zinc-200/80 bg-white">
        <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-xl px-5 py-3 text-sm font-semibold text-zinc-900 select-none">
          <span className="mr-2 inline-block text-zinc-500 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true">›</span>
          Assumptions and limits
        </summary>
        <div className="space-y-4 border-t border-zinc-100 px-5 py-4 text-sm leading-relaxed text-zinc-700">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Framing assumptions</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              {CUT_LIST_ASSUMPTIONS.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Limits</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              {CUT_LIST_LIMITS.map((text) => (
                <li key={text}>{text}</li>
              ))}
              <li>
                Optimality is reported against a lower bound. &ldquo;Proven optimal&rdquo; appears only
                when the search finished or the plan meets the bound; otherwise the gap shown is the
                most the plan can be off.
              </li>
            </ul>
          </div>
        </div>
      </details>

      {printing && <CutListPrintView project={project} plan={plan} settings={settings} mode={printMode} />}
    </div>
  )
}

export function CutListPage() {
  const { id } = useParams<{ id: string }>()
  const { loadProject, activeProject, estimate } = useProjectContext()

  useEffect(() => {
    if (id && (!activeProject || activeProject.id !== id)) {
      loadProject(id)
    }
  }, [id, activeProject, loadProject])

  if (!activeProject || !estimate) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-zinc-600" role="status">Loading…</p>
      </div>
    )
  }

  if (activeProject.walls.length === 0) {
    return (
      <EmptyState
        icon={<Ruler className="h-6 w-6" />}
        title="No walls yet"
        description="Add walls to this project and the cut list will work out which boards to buy and how to cut them."
        action={
          <Link
            to="../walls"
            className={cn(
              'inline-flex min-h-11 items-center justify-center gap-2 font-medium transition-all duration-150',
              buttonVariants.primary,
              buttonSizes.md,
            )}
          >
            Add Walls
          </Link>
        }
      />
    )
  }

  return <CutListContent project={activeProject} estimate={estimate} />
}

import { Link } from 'react-router-dom'
import { Download, FileText, Printer, Ruler } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { TakeoffTable } from '../components/materials/TakeoffTable'
import { AssumptionsPanel } from '../components/estimate/AssumptionsPanel'
import { ResultsDashboard } from '../components/dashboard/ResultsDashboard'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { formatCurrency, formatNumber } from '../utils/calculations'
import { getCurrency } from '../utils/currency'
import { countLabel, formatDate, unitSystemLabel } from '../utils/projectDisplay'
import { exportToCsv, exportToPdf, formatProjectTypeLabel, printEstimate } from '../services/exportService'
import type { CustomTakeoffLine } from '../types/project'

export function EstimatePage() {
  const { activeProject, estimate, saveProject } = useProjectContext()
  const { showToast } = useToast()

  // ProjectLayout only renders this page once the project is loaded.
  if (!activeProject || !estimate) return null

  if (activeProject.walls.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Estimate" />
        <EmptyState
          icon={<Ruler className="h-6 w-6" aria-hidden="true" />}
          title="Nothing to estimate yet"
          description="The estimate is calculated from the project's walls. Add at least one wall to see quantities and costs."
          action={
            <Link
              to={`/projects/${activeProject.id}/walls`}
              className="inline-flex h-11 items-center rounded-lg bg-zinc-900 px-5 text-sm font-semibold text-white hover:bg-zinc-800"
            >
              Add walls
            </Link>
          }
        />
      </div>
    )
  }

  const handleUpdateLine = (lineId: string, updates: { quantity?: number; unitCost?: number }) => {
    const line = estimate.materialLines.find((l) => l.id === lineId)
    if (!line) return

    if (line.isCustom) {
      saveProject({
        ...activeProject,
        customTakeoffLines: activeProject.customTakeoffLines.map((c) =>
          c.id === lineId
            ? { ...c, quantity: updates.quantity ?? c.quantity, unitCost: updates.unitCost ?? c.unitCost }
            : c,
        ),
      })
      showToast(`Updated "${line.material}".`, 'success')
      return
    }

    const overrides = activeProject.lineOverrides ?? {}
    saveProject({
      ...activeProject,
      lineOverrides: {
        ...overrides,
        [lineId]: {
          ...overrides[lineId],
          ...(updates.quantity !== undefined ? { quantity: updates.quantity } : {}),
          ...(updates.unitCost !== undefined ? { unitCost: updates.unitCost } : {}),
        },
      },
    })
    showToast(`Updated "${line.material}". It no longer follows the calculation until you reset it.`, 'success')
  }

  const handleResetLineOverride = (lineId: string) => {
    if (!activeProject.lineOverrides?.[lineId]) return
    const next = { ...activeProject.lineOverrides }
    delete next[lineId]
    saveProject({ ...activeProject, lineOverrides: next })
    showToast('Line reset to the calculated values.', 'success')
  }

  const handleAddCustom = (line: CustomTakeoffLine) => {
    saveProject({
      ...activeProject,
      customTakeoffLines: [...activeProject.customTakeoffLines, line],
    })
    showToast(`Added "${line.material}".`, 'success')
  }

  const handleDeleteCustom = (lineId: string) => {
    const line = activeProject.customTakeoffLines.find((c) => c.id === lineId)
    saveProject({
      ...activeProject,
      customTakeoffLines: activeProject.customTakeoffLines.filter((c) => c.id !== lineId),
    })
    showToast(`Deleted "${line?.material ?? 'item'}".`, 'success')
  }

  const handleExportPdf = () => {
    try {
      exportToPdf(activeProject, estimate)
      showToast('PDF saved to your downloads.', 'success')
    } catch {
      showToast('The PDF could not be created. Try again, or use Print instead.', 'error')
    }
  }

  const handleExportCsv = () => {
    try {
      exportToCsv(activeProject, estimate)
      showToast('CSV saved to your downloads.', 'success')
    } catch {
      showToast('The CSV could not be created. Try again.', 'error')
    }
  }

  const studs = estimate.studBreakdown
  const studRows = [
    { label: 'Layout studs', value: studs.baseStuds },
    { label: 'Wall end studs', value: studs.endStuds },
    { label: 'Corner studs', value: studs.cornerStuds },
    { label: 'Door king studs', value: studs.doorKingStuds },
    { label: 'Door jack studs', value: studs.doorJackStuds },
    { label: 'Window king studs', value: studs.windowKingStuds },
    { label: 'Window jack studs', value: studs.windowJackStuds },
    { label: 'Cripple studs', value: studs.crippleStuds },
    ...(studs.additionalStuds && studs.additionalStuds > 0
      ? [{ label: 'Extra studs', value: studs.additionalStuds }]
      : []),
  ]

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Shown only on paper: who and what this estimate is for. */}
      <div className="print-only">
        <p className="text-xl font-bold text-zinc-900">Framing material estimate</p>
        <p className="mt-1 text-sm text-zinc-700">
          {activeProject.name} · {formatProjectTypeLabel(activeProject)} ·{' '}
          {unitSystemLabel(activeProject)} · Prepared {formatDate(new Date().toISOString())} ·
          Amounts in {getCurrency()}
        </p>
      </div>

      <PageHeader
        title="Estimate"
        description={`${countLabel(activeProject.walls.length, 'wall')}, ${countLabel(activeProject.openings.length, 'opening')}, ${activeProject.settings.wastePercent}% waste allowance. Amounts are in ${getCurrency()}.`}
        actions={
          <>
            <Button variant="secondary" onClick={() => printEstimate()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print
            </Button>
            <Button variant="secondary" onClick={handleExportCsv}>
              <Download className="h-4 w-4" aria-hidden="true" />
              CSV
            </Button>
            <Button onClick={handleExportPdf}>
              <FileText className="h-4 w-4" aria-hidden="true" />
              Download PDF
            </Button>
          </>
        }
      />

      <ResultsDashboard project={activeProject} estimate={estimate} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 sm:gap-6">
        {estimate.categoryCosts.length > 0 && (
          <Card title="Cost by category" className="print-avoid-break">
            <table className="w-full text-sm">
              <caption className="sr-only">Cost of each material category</caption>
              <thead>
                <tr className="border-b border-zinc-200 text-left text-zinc-600">
                  <th scope="col" className="py-2 pr-3 font-medium">Category</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Share</th>
                  <th scope="col" className="py-2 pl-3 text-right font-medium">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {estimate.categoryCosts.map((cat) => (
                  <tr key={cat.category}>
                    <th scope="row" className="py-2 pr-3 text-left font-medium text-zinc-900">
                      {cat.category}
                    </th>
                    <td className="px-3 py-2 text-right tabular-nums text-zinc-700">
                      {estimate.estimatedTotal > 0
                        ? `${Math.round((cat.cost / estimate.estimatedTotal) * 100)}%`
                        : '—'}
                    </td>
                    <td className="py-2 pl-3 text-right font-semibold tabular-nums text-zinc-900">
                      {formatCurrency(cat.cost)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        <Card title="Stud count" className="print-avoid-break">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {studRows.map(({ label, value }) => (
              <div key={label} className="flex items-baseline justify-between gap-3 border-b border-zinc-100 py-1.5">
                <dt className="text-zinc-700">{label}</dt>
                <dd className="font-semibold tabular-nums text-zinc-900">{formatNumber(value)}</dd>
              </div>
            ))}
          </dl>
          <dl className="mt-4 space-y-1.5 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-zinc-700">Studs needed</dt>
              <dd className="font-semibold tabular-nums text-zinc-900">{formatNumber(studs.totalRequired)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 text-base">
              <dt className="font-semibold text-zinc-900">
                To order, with {activeProject.settings.wastePercent}% waste
              </dt>
              <dd className="font-bold tabular-nums text-zinc-900">{formatNumber(studs.totalWithWaste)}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <TakeoffTable
        lines={estimate.materialLines}
        onUpdateLine={handleUpdateLine}
        onAddCustom={handleAddCustom}
        onDeleteCustom={handleDeleteCustom}
        onResetLineOverride={handleResetLineOverride}
        measurementSystem={activeProject.measurementSystem}
        totals={{
          subtotal: estimate.subtotal,
          miscHardware: estimate.miscHardware,
          estimatedTotal: estimate.estimatedTotal,
        }}
      />

      <AssumptionsPanel assumptions={estimate.assumptions} />
    </div>
  )
}

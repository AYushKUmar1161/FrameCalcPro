import { FileUp, LayoutTemplate } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { cn } from '../../../lib/cn'

export interface PlanDropzoneProps {
  dragActive: boolean
  busy: boolean
  onChooseFile: () => void
  onUseSample: () => void
}

/** Empty state shown before any plan is loaded. */
export function PlanDropzone({ dragActive, busy, onChooseFile, onUseSample }: PlanDropzoneProps) {
  return (
    <div
      className={cn(
        'flex h-full w-full flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors',
        dragActive ? 'border-brand-400 bg-brand-50/60' : 'border-zinc-300 bg-white',
      )}
    >
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-200/50 bg-brand-50/80 text-brand-600 shadow-xs">
        <FileUp className="h-6 w-6" />
      </div>
      <h3 className="text-base font-bold tracking-tight text-zinc-900">
        {dragActive ? 'Drop the plan to open it' : 'Drop a floor plan here'}
      </h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-500">
        PNG, JPG, WebP or PDF. The file is opened in your browser and is never uploaded.
        Set the scale from one known dimension, then trace the walls to measure them.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <Button onClick={onChooseFile} disabled={busy}>
          <FileUp className="h-4 w-4" />
          Choose a file
        </Button>
        <Button variant="secondary" onClick={onUseSample} disabled={busy}>
          <LayoutTemplate className="h-4 w-4" />
          Use sample plan
        </Button>
      </div>
    </div>
  )
}

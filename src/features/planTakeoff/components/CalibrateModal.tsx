import { useState } from 'react'
import type { MeasurementSystem } from '../../../types/project'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { Modal } from '../../../components/ui/Modal'
import { formatRealLength, parseLength } from '../lib/lengths'

export interface CalibrateModalProps {
  /** Length of the reference line in plan pixels. */
  pixels: number
  system: MeasurementSystem
  /** What the line measures at the current scale, when one is already set. */
  currentInches: number | null
  tracedWallCount: number
  onConfirm: (inches: number) => void
  onClose: () => void
}

/** Rendered only while a reference line is waiting for its real length. */
export function CalibrateModal({
  pixels,
  system,
  currentInches,
  tracedWallCount,
  onConfirm,
  onClose,
}: CalibrateModalProps) {
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const imperial = system === 'imperial'

  const submit = () => {
    const inches = parseLength(draft, system)
    if (inches === null || inches <= 0) {
      setError(
        imperial
          ? `Enter the real length, for example 24' 6" or 24.5 (feet).`
          : 'Enter the real length in metres, for example 7.5.',
      )
      return
    }
    onConfirm(inches)
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Set the plan scale"
      description="Type the real-world length of the line you just drew."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit}>Set scale</Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Input
          id="plan-takeoff-calibration-length"
          label={imperial ? 'Real length (feet and inches)' : 'Real length (metres)'}
          value={draft}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          inputMode={imperial ? 'text' : 'decimal'}
          placeholder={imperial ? `24' 6"` : '7.5'}
          error={error ?? undefined}
          hint={
            imperial
              ? `Accepts 24' 6", 24' 6 1/2", 24-6 or 24.5 (decimal feet).`
              : 'Accepts 7.5, 7.5 m or 7500 mm.'
          }
          onChange={(event) => {
            setDraft(event.target.value)
            setError(null)
          }}
        />
        <dl className="space-y-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-600">
          <div className="flex justify-between gap-4">
            <dt>Reference line on the plan</dt>
            <dd className="font-medium tabular-nums text-zinc-900">{Math.round(pixels)} px</dd>
          </div>
          {currentInches !== null && (
            <div className="flex justify-between gap-4">
              <dt>Reads at the current scale as</dt>
              <dd className="font-medium tabular-nums text-zinc-900">
                {formatRealLength(currentInches, system)}
              </dd>
            </div>
          )}
        </dl>
        <p className="text-xs leading-relaxed text-zinc-500">
          Use the longest dimension you can find; a longer reference line makes every
          measurement more accurate.
          {tracedWallCount > 0 &&
            ` The ${tracedWallCount} wall${tracedWallCount === 1 ? '' : 's'} already traced will be re-measured at the new scale.`}
        </p>
      </form>
    </Modal>
  )
}

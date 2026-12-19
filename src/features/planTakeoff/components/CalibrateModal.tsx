import { useState } from 'react'
import type { MeasurementSystem } from '../../../types/project'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { Modal } from '../../../components/ui/Modal'
import { formatRealLength, parseLength } from '../lib/lengths'
import {
  SCALE_CHECK_CLOSE_PCT,
  formatDifferencePct,
  scaleCheckDifferencePct,
  scaleCheckVerdict,
  type ScaleCheckVerdict,
} from '../lib/scale'

export interface CalibrateModalProps {
  /** `set` types the length that defines the scale; `check` verifies an existing scale. */
  mode?: 'set' | 'check'
  /** Length of the reference line in plan pixels. */
  pixels: number
  system: MeasurementSystem
  /** What the line measures at the current scale, when one is already set. */
  currentInches: number | null
  tracedWallCount: number
  /** Sets the scale from this line and the typed real length. */
  onConfirm: (inches: number) => void
  /** Keeps the current scale and records the result of the check. */
  onKeepScale?: (expectedInches: number) => void
  onClose: () => void
}

const VERDICT_TITLES: Record<ScaleCheckVerdict, string> = {
  match: 'The scale checks out',
  close: 'Close, with a small difference',
  mismatch: 'These two dimensions disagree',
}

/** Rendered only while a reference line is waiting for its real length. */
export function CalibrateModal({
  mode = 'set',
  pixels,
  system,
  currentInches,
  tracedWallCount,
  onConfirm,
  onKeepScale,
  onClose,
}: CalibrateModalProps) {
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  /** The typed length once a check has been run. */
  const [checked, setChecked] = useState<number | null>(null)
  const imperial = system === 'imperial'
  const checking = mode === 'check' && currentInches !== null

  const parse = (): number | null => {
    const inches = parseLength(draft, system)
    if (inches === null || inches <= 0) {
      setError(
        imperial
          ? `Enter the real length, for example 24' 6" or 24.5 (feet).`
          : 'Enter the real length in metres, for example 7.5.',
      )
      return null
    }
    return inches
  }

  const submit = () => {
    const inches = parse()
    if (inches === null) return
    if (checking) setChecked(inches)
    else onConfirm(inches)
  }

  const field = (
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
        setChecked(null)
      }}
    />
  )

  if (checking) {
    const differencePct =
      checked !== null
        ? scaleCheckDifferencePct({ expectedIn: checked, measuredIn: currentInches })
        : null
    const verdict = differencePct !== null ? scaleCheckVerdict(differencePct) : null
    return (
      <Modal
        open
        onClose={onClose}
        title="Check the scale"
        description="Type the real length of this second dimension. The scale is not changed unless you choose to."
        size="sm"
        footer={
          checked === null || differencePct === null ? (
            <>
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={submit}>Compare</Button>
            </>
          ) : (
            <>
              {verdict !== 'match' && (
                <Button variant="secondary" onClick={() => onConfirm(checked)}>
                  Re-calibrate from this one
                </Button>
              )}
              <Button onClick={() => onKeepScale?.(checked)}>
                {verdict === 'match' ? 'Done' : 'Keep the current scale'}
              </Button>
            </>
          )
        }
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          {field}
          <dl className="space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-3 text-sm text-zinc-700">
            <div className="flex justify-between gap-4">
              <dt>Measures at the current scale</dt>
              <dd className="font-semibold tabular-nums text-zinc-900">
                {formatRealLength(currentInches, system)}
              </dd>
            </div>
            {checked !== null && (
              <div className="flex justify-between gap-4">
                <dt>You typed</dt>
                <dd className="font-semibold tabular-nums text-zinc-900">
                  {formatRealLength(checked, system)}
                </dd>
              </div>
            )}
            {differencePct !== null && (
              <div className="flex justify-between gap-4">
                <dt>Difference</dt>
                <dd className="font-semibold tabular-nums text-zinc-900">
                  {formatDifferencePct(differencePct)}{' '}
                  {Math.abs(differencePct) >= 0.05 &&
                    (differencePct > 0 ? '(plan reads long)' : '(plan reads short)')}
                </dd>
              </div>
            )}
          </dl>
          {verdict && differencePct !== null && (
            <Alert
              variant={verdict === 'match' ? 'brand' : verdict === 'close' ? 'info' : 'warning'}
              title={VERDICT_TITLES[verdict]}
              role="status"
            >
              {verdict === 'match' &&
                'Both dimensions agree, so lengths traced on this plan can be trusted to within the precision of your clicks.'}
              {verdict === 'close' &&
                `A difference under ${SCALE_CHECK_CLOSE_PCT}% usually comes from where the two clicks landed. It is fine for estimating; zoom in and re-calibrate from the longest dimension if you need it tighter.`}
              {verdict === 'mismatch' &&
                'Either a click missed the end of a dimension, a length was mistyped, or the plan is stretched (common with scans and photos). Check both, and do not rely on traced lengths until they agree.'}
            </Alert>
          )}
        </form>
      </Modal>
    )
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
        {field}
        <dl className="space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-3 text-sm text-zinc-700">
          <div className="flex justify-between gap-4">
            <dt>Reference line on the plan</dt>
            <dd className="font-semibold tabular-nums text-zinc-900">{Math.round(pixels)} px</dd>
          </div>
          {currentInches !== null && (
            <div className="flex justify-between gap-4">
              <dt>Reads at the current scale as</dt>
              <dd className="font-semibold tabular-nums text-zinc-900">
                {formatRealLength(currentInches, system)}
              </dd>
            </div>
          )}
        </dl>
        <p className="text-sm leading-relaxed text-zinc-600">
          Use the longest dimension you can find; a longer reference line makes every
          measurement more accurate.
          {tracedWallCount > 0 &&
            ` The ${tracedWallCount} wall${tracedWallCount === 1 ? '' : 's'} already traced will be re-measured at the new scale.`}
        </p>
      </form>
    </Modal>
  )
}

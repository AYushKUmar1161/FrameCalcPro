import { Check, Minus } from 'lucide-react'
import { ANCHOR_OFFSET, CARD, COLUMN, Eyebrow, GAP, H2, LEAD, PANEL, SCENE_CONTAINER } from './ui'

const DOES = [
  'Quantities for wall framing: studs, plates, headers, blocking, sheathing and fasteners, from the walls and openings you enter.',
  'A cost estimate from the unit prices you provide, with your waste allowance applied.',
  'A cut list and stock-board shopping list based on lengths, saw kerf and end trim.',
  'A 3D view of the framing, for checking a takeoff. It is not a construction drawing.',
  'A written list of the assumptions behind each calculation, shown beside the results.',
]

const DOES_NOT = [
  'It is not a structural design or engineering tool. It does not size members, check loads or verify spans.',
  'It does not check building-code compliance. Local code, your engineer and your inspector decide what is required.',
  'It does not read a plan automatically. You trace the walls yourself; accuracy depends on your calibration and tracing.',
  'It does not know your supplier. Prices are the figures you enter, and the cut-list optimizer ignores lumber defects, crown and grade.',
]

export function ScopeSection() {
  return (
    <section aria-labelledby="scope-heading" className={SCENE_CONTAINER}>
      <div id="scope" className={`${ANCHOR_OFFSET} ${GAP} ${COLUMN} ${PANEL}`}>
        <header className="max-w-3xl">
          <Eyebrow>Scope and limits</Eyebrow>
          <h2 id="scope-heading" className={`mt-3 ${H2}`}>
            An estimating aid. Treat the numbers as a starting point.
          </h2>
          <p className={`mt-4 ${LEAD}`}>
            FrameCalcPro is built to save time on counting and arithmetic. Verify quantities against your drawings and
            site conditions before you order.
          </p>
        </header>

        <div className="mt-8 grid grid-cols-1 gap-4">
          <div className={`${CARD} p-5`}>
            <h3 className="text-xl font-semibold text-white">What it does</h3>
            <ul className="mt-4 space-y-3">
              {DOES.map((item) => (
                <li key={item} className="flex gap-3 text-base leading-relaxed text-zinc-200">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className={`${CARD} p-5`}>
            <h3 className="text-xl font-semibold text-white">What it does not do</h3>
            <ul className="mt-4 space-y-3">
              {DOES_NOT.map((item) => (
                <li key={item} className="flex gap-3 text-base leading-relaxed text-zinc-200">
                  <Minus className="mt-1 h-4 w-4 shrink-0 text-marigold-400" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}

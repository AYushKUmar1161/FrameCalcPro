import { ANCHOR_OFFSET, CARD, COLUMN, Eyebrow, GAP, H2, LEAD, PANEL, SCENE_CONTAINER } from './ui'

const STEPS = [
  {
    title: 'Describe the walls',
    text: 'Trace them on an uploaded floor plan, or enter lengths and heights by hand. Add the doors and windows on each wall.',
  },
  {
    title: 'Set the framing and the prices',
    text: 'Choose stud spacing, plates, corners, blocking, sheathing and waste. Enter what you pay for each material.',
  },
  {
    title: 'Review, cut and export',
    text: 'Check the material list and the estimated cost, generate the cut list, and export to PDF or CSV.',
  },
]

export function HowItWorksSection() {
  return (
    <section
      aria-labelledby="how-heading"
      className={SCENE_CONTAINER}
    >
      <div id="how-it-works" className={`${ANCHOR_OFFSET} ${GAP} ${COLUMN} ${PANEL}`}>
        <header className="max-w-3xl">
          <Eyebrow>How it works</Eyebrow>
          <h2 id="how-heading" className={`mt-3 ${H2}`}>
            Three steps from dimensions to an order.
          </h2>
          <p className={`mt-4 ${LEAD}`}>
            A guided estimator walks you through it the first time. After that, every schedule is its own page and you
            can edit them in any order.
          </p>
        </header>

        <ol className="mt-8 grid grid-cols-1 gap-4">
          {STEPS.map((step, i) => (
            <li key={step.title} className={`${CARD} p-5`}>
              <p className="font-mono text-sm font-semibold tracking-[0.14em] text-marigold-400">
                <span className="sr-only">Step </span>
                {String(i + 1).padStart(2, '0')}
              </p>
              <h3 className="mt-3 text-xl font-semibold leading-snug text-white">{step.title}</h3>
              <p className="mt-2 text-base leading-relaxed text-zinc-100">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

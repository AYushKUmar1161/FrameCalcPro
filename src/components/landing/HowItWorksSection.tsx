import { ANCHOR_OFFSET, CARD, CONTAINER, Eyebrow, H2, LEAD, SECTION_Y } from './ui'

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
    text: 'Check the material list and the estimated cost, generate the cut list, look at the frame in 3D, and export to PDF or CSV.',
  },
]

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-heading"
      className={`${ANCHOR_OFFSET} ${SECTION_Y} border-y border-white/10 bg-[#0A0F18]`}
    >
      <div className={CONTAINER}>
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

        <ol className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3 sm:mt-12">
          {STEPS.map((step, i) => (
            <li key={step.title} className={`${CARD} p-6`}>
              <p className="font-mono text-sm font-semibold tracking-[0.14em] text-marigold-400">
                <span className="sr-only">Step </span>
                {String(i + 1).padStart(2, '0')}
              </p>
              <h3 className="mt-3 text-xl font-semibold leading-snug text-white">{step.title}</h3>
              <p className="mt-2 text-base leading-relaxed text-zinc-300">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

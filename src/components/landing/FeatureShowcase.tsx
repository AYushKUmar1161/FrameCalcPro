import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check } from 'lucide-react'
import { ANCHOR_OFFSET, CONTAINER, DEMO_PROJECT_PATH, Eyebrow, H2, H3, BODY, LEAD, SECTION_Y } from './ui'
import { CutListDepiction, FramingDepiction, PlanTakeoffDepiction, TakeoffDepiction } from './illustrations'
import { getDemoFigures } from './demoData'

interface Feature {
  id: string
  label: string
  title: string
  body: string
  points: string[]
  link: { to: string; text: string }
  depiction: ReactNode
}

function FeatureRow({ feature, index }: { feature: Feature; index: number }) {
  const flip = index % 2 === 1
  return (
    <article
      id={feature.id}
      aria-labelledby={`${feature.id}-title`}
      className={`${ANCHOR_OFFSET} grid min-w-0 grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12`}
    >
      <div className={`min-w-0 lg:col-span-5 lg:pt-2 ${flip ? 'lg:order-2' : ''}`}>
        <p className="font-mono text-sm font-semibold tracking-[0.14em] text-marigold-400">
          <span aria-hidden="true">{String(index + 1).padStart(2, '0')} / </span>
          {feature.label}
        </p>
        <h3 id={`${feature.id}-title`} className={`mt-3 ${H3}`}>
          {feature.title}
        </h3>
        <p className={`mt-4 ${BODY}`}>{feature.body}</p>
        <ul className="mt-5 space-y-3">
          {feature.points.map((point) => (
            <li key={point} className="flex gap-3 text-base leading-relaxed text-zinc-200">
              <Check className="mt-1 h-4 w-4 shrink-0 text-brand-400" aria-hidden="true" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
        <Link
          to={feature.link.to}
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg text-base font-semibold text-brand-400 underline-offset-4 hover:text-brand-300 hover:underline"
        >
          {feature.link.text}
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      </div>
      <div className={`min-w-0 lg:col-span-7 ${flip ? 'lg:order-1' : ''}`}>{feature.depiction}</div>
    </article>
  )
}

export function FeatureShowcase() {
  const figures = useMemo(() => getDemoFigures(), [])

  const features: Feature[] = [
    {
      id: 'plan-takeoff',
      label: 'Plan Takeoff',
      title: 'Trace the walls on your own floor plan.',
      body: 'Upload a floor plan as a PNG, JPG, WebP or PDF, tell the app the length of one known dimension, and draw over the walls. Lengths come out in real units and go straight into the project.',
      points: [
        'Calibrate the scale with two clicks on any dimension you know.',
        'Trace walls with snapping, then drop doors and windows onto them.',
        'Check distances with the measuring tape, undo and redo freely, and apply the result to the wall and opening schedules.',
      ],
      link: { to: `${DEMO_PROJECT_PATH}/plan-takeoff`, text: 'Try Plan Takeoff in the demo project' },
      depiction: <PlanTakeoffDepiction />,
    },
    {
      id: 'material-takeoff',
      label: 'Takeoff and pricing',
      title: 'A material list you can read, check and price.',
      body: 'From the wall and opening schedules the estimator counts studs, plates, headers, blocking, sheathing and fasteners, adds your waste allowance, and prices each line. The assumptions behind every count are listed next to the result.',
      points: [
        'Stud spacing, plate layout, corner framing, blocking and waste are settings you choose.',
        'Unit prices are yours to edit, and you can add custom lines.',
        'Imperial or metric, with export to PDF, CSV or print.',
      ],
      link: { to: `${DEMO_PROJECT_PATH}/estimate`, text: 'See the demo takeoff' },
      depiction: <TakeoffDepiction figures={figures} />,
    },
    {
      id: 'cut-list',
      label: 'Cut List',
      title: 'Know which boards to buy and where to cut them.',
      body: 'The cut list breaks the estimate into individual pieces and packs them onto the stock lengths your yard sells. You get a shopping list per lumber size and a cutting diagram for every board.',
      points: [
        'Set saw kerf, end trim and the stock lengths and prices available to you.',
        'Optimise for least waste or least cost.',
        'Per-wall cut tickets, plus PDF, CSV and print output for the saw station.',
      ],
      link: { to: `${DEMO_PROJECT_PATH}/cut-list`, text: 'Open the demo cut list' },
      depiction: <CutListDepiction figures={figures} />,
    },
    {
      id: 'model-3d',
      label: '3D view',
      title: 'See the framing before you order it.',
      body: 'Every wall in the project can be viewed as a 3D frame, with studs, plates, headers and openings drawn from the same numbers as the takeoff. A separate procedural 3D house model shows a complete building you can orbit and inspect.',
      points: [
        'Toggle layers such as studs, plates, headers and sheathing.',
        'Switch between view modes and camera presets.',
        'Runs in the browser with WebGL; nothing to install.',
      ],
      link: { to: `${DEMO_PROJECT_PATH}/house-model`, text: 'Open the 3D house model' },
      depiction: <FramingDepiction />,
    },
  ]

  return (
    <section id="features" aria-labelledby="features-heading" className={`${ANCHOR_OFFSET} ${SECTION_Y}`}>
      <div className={CONTAINER}>
        <header className="max-w-3xl">
          <Eyebrow>What it does</Eyebrow>
          <h2 id="features-heading" className={`mt-3 ${H2}`}>
            Four tools that work on one project.
          </h2>
          <p className={`mt-4 ${LEAD}`}>
            Measure from the plan, get a priced material list, turn it into a cut list, and look at the result in 3D.
            Each step reads the same walls and openings, so a change in one place carries through.
          </p>
        </header>

        <div className="mt-12 space-y-16 sm:mt-16 sm:space-y-20 lg:space-y-24">
          {features.map((feature, index) => (
            <FeatureRow key={feature.id} feature={feature} index={index} />
          ))}
        </div>
      </div>
    </section>
  )
}

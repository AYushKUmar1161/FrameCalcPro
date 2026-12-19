import { FileDown, HardDrive, Ruler } from 'lucide-react'
import { CtaPair, Eyebrow, SCENE_CONTAINER } from './ui'

const FACTS = [
  {
    icon: HardDrive,
    title: 'Runs in your browser',
    text: 'Projects are saved on your device. No account is needed to start.',
  },
  {
    icon: Ruler,
    title: 'Imperial or metric',
    text: 'Feet and inches or metres and millimetres, per project.',
  },
  {
    icon: FileDown,
    title: 'PDF, CSV and print',
    text: 'Export the estimate and the cut list when you are done.',
  },
]

/** Opening of the page, set directly on the empty clearing before anything is built. */
export function HeroSection() {
  return (
    <section
      id="top"
      aria-labelledby="hero-heading"
      className="flex min-h-svh w-full flex-col bg-linear-to-b from-[#05080D]/60 via-[#05080D]/50 via-70% to-transparent pt-16 lg:bg-none"
    >
      <div className={`${SCENE_CONTAINER} flex flex-1 flex-col justify-center pb-10 pt-10 sm:pt-14`}>
        <div className="max-w-2xl">
          <Eyebrow>Wood-framing takeoff and cost estimator</Eyebrow>
          <h1
            id="hero-heading"
            className="mt-4 text-balance text-[clamp(2.25rem,1.35rem+4.2vw,4.5rem)] font-extrabold leading-[1.04] tracking-tight text-white"
          >
            From floor plan to <span className="text-wm-gradient">lumber order.</span>
          </h1>
          <p className="mt-5 max-w-[50ch] text-[clamp(1rem,0.95rem+0.35vw,1.1875rem)] leading-relaxed text-zinc-100">
            Trace the walls on your plan or type in the dimensions. FrameCalcPro counts the studs, plates, headers and
            sheathing, prices them at your rates, and works out which stock boards to buy and how to cut them.
          </p>
          <CtaPair className="mt-8" />
        </div>

        <ul className="mt-12 grid max-w-5xl grid-cols-1 gap-x-8 gap-y-5 border-t border-white/20 pt-7 sm:grid-cols-3 lg:mt-16">
          {FACTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-400" aria-hidden="true" />
              <div>
                <p className="text-base font-semibold text-white">{title}</p>
                <p className="mt-1 text-sm leading-relaxed text-zinc-200">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

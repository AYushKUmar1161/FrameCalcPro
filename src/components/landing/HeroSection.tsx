import { useEffect, useState } from 'react'
import { FileDown, HardDrive, Ruler } from 'lucide-react'
import { FrameCalcBackground } from '../background'
import { CONTAINER, CtaPair, Eyebrow } from './ui'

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

function useDesktop(): boolean {
  const query = '(min-width: 1024px)'
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
  )
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(query)
    const onChange = (): void => setMatches(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return matches
}

export function HeroSection() {
  const desktop = useDesktop()
  return (
    <section
      aria-labelledby="hero-heading"
      className="relative isolate flex w-full flex-col overflow-hidden border-b border-white/10 bg-[#080C14] lg:min-h-[calc(100svh-4rem)]"
    >
      {/* Phones and tablets get a static blueprint grid; the animated wireframe is desktop only */}
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-60 [background-image:linear-gradient(rgba(255,255,255,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.045)_1px,transparent_1px)] [background-size:40px_40px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)] lg:hidden"
        aria-hidden="true"
      />
      {desktop && (
        <>
          {/* Decorative wireframe: paused when off screen, a still frame under reduced motion */}
          <div className="absolute inset-y-0 left-[48%] right-0 -z-10" aria-hidden="true">
            <FrameCalcBackground mode="hero" interactive scrollResponsive />
          </div>
          {/* Scrim keeps the copy readable where the wireframe passes behind it */}
          <div
            className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-[#080C14] from-35% via-[#080C14]/60 via-55% to-transparent"
            aria-hidden="true"
          />
        </>
      )}

      <div className={`${CONTAINER} flex flex-1 flex-col justify-center pb-10 pt-12 sm:pt-16 lg:pb-12 lg:pt-12`}>
        <div className="max-w-2xl animate-hero-enter">
          <Eyebrow>Wood-framing takeoff and cost estimator</Eyebrow>
          <h1
            id="hero-heading"
            className="mt-4 text-balance text-[clamp(2.25rem,1.35rem+4.2vw,4.5rem)] font-extrabold leading-[1.04] tracking-tight text-white"
          >
            From floor plan to <span className="text-wm-gradient">lumber order.</span>
          </h1>
          <p className="mt-5 max-w-[58ch] lg:max-w-[44ch] xl:max-w-[50ch] text-[clamp(1rem,0.95rem+0.35vw,1.1875rem)] leading-relaxed text-zinc-300">
            Trace the walls on your plan or type in the dimensions. FrameCalcPro counts the studs, plates, headers and
            sheathing, prices them at your rates, and works out which stock boards to buy and how to cut them.
          </p>
          <CtaPair className="mt-8" />
        </div>

        <ul className="mt-12 grid grid-cols-1 gap-x-8 gap-y-5 border-t border-white/10 pt-7 sm:grid-cols-3 lg:mt-16">
          {FACTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-400" aria-hidden="true" />
              <div>
                <p className="text-base font-semibold text-white">{title}</p>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

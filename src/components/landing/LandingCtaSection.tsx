import { CONTAINER, CtaPair, H2, SECTION_Y } from './ui'

export function LandingCtaSection() {
  return (
    <section aria-labelledby="cta-heading" className={`${SECTION_Y} border-t border-white/10 bg-[#0A0F18]`}>
      <div className={`${CONTAINER} flex flex-col items-start gap-6 md:items-center md:text-center`}>
        <h2 id="cta-heading" className={H2}>
          Start with your own walls, or look around the demo first.
        </h2>
        <p className="max-w-[60ch] text-base leading-relaxed text-zinc-300 sm:text-[1.0625rem]">
          The estimator opens straight away and keeps your project on this device. The demo project is a finished
          single-storey house with every page filled in.
        </p>
        <CtaPair className="w-full sm:w-auto" />
      </div>
    </section>
  )
}

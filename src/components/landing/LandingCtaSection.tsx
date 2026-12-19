import { ANCHOR_OFFSET, COLUMN, CtaPair, H2, SCENE_CONTAINER } from './ui'

/** Closing call to action, set directly on the finished house at dusk. */
export function LandingCtaSection() {
  return (
    <section
      id="get-started"
      aria-labelledby="cta-heading"
      className={`${ANCHOR_OFFSET} mt-[42svh] flex min-h-svh flex-col justify-end bg-linear-to-t from-[#05080D]/90 via-[#05080D]/45 via-45% to-transparent lg:mt-[58svh] lg:justify-center lg:bg-none`}
    >
      <div className={`${SCENE_CONTAINER} pb-16 pt-24`}>
        <div className={COLUMN}>
          <h2 id="cta-heading" className={H2}>
            Start with your own walls, or look around the demo first.
          </h2>
          <p className="mt-5 max-w-[50ch] text-base leading-relaxed text-zinc-100 sm:text-[1.0625rem]">
            The estimator opens straight away and keeps your project on this device. The demo project is a finished
            single-storey house with every page filled in.
          </p>
          <CtaPair className="mt-7" />
        </div>
      </div>
    </section>
  )
}

import { FeatureShowcase } from './FeatureShowcase'
import { HowItWorksSection } from './HowItWorksSection'
import { ScopeSection } from './ScopeSection'
import { LandingCtaSection } from './LandingCtaSection'

/** Everything below the hero; loaded as one lazy chunk. */
export default function LandingSections() {
  return (
    <>
      <FeatureShowcase />
      <HowItWorksSection />
      <ScopeSection />
      <LandingCtaSection />
    </>
  )
}

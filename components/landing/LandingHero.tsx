import "./landing.css";
import React from "react";
import { RevealSection } from "@/components/public/RevealSection";
import { ObjectionReel } from "./ObjectionReel";
import Link from "next/link";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicMotionProvider } from "@/components/public/PublicMotionProvider";
import { SubtleGridPattern } from "@/components/public/SubtleGridPattern";
import { PublicCtaLink } from "@/components/public/PublicCtaLink";
import { LearnMoreChevron } from "@/components/public/transitions";
import { InteractiveSimulatorStage } from "@/components/landing/InteractiveSimulatorStage";
import { RubricInspectorSection } from "@/components/landing/RubricInspectorSection";
import { CapabilitiesBentoSection } from "@/components/landing/CapabilitiesBentoSection";
import { PricingPreviewSection } from "@/components/landing/PricingPreviewSection";
import { LandingFaqSection } from "@/components/landing/LandingFaqSection";

function PracticeWaves() {
  return (
    <svg viewBox="0 0 1440 420" preserveAspectRatio="none" fill="none">
      {Array.from({ length: 32 }, (_, i) => (
        <path
          key={i}
          d={`M-10 ${60 + i * 7} C180 ${70 - i * 6} 165 ${420 + i * 3} 560 290 S1150 ${295 + i * 6} 1450 ${20 + i * 6}`}
        />
      ))}
    </svg>
  );
}

export function LandingHero() {
  return (
    <PublicMotionProvider>
      <div className="public-surface min-h-screen flex flex-col">
        <PublicHeader activePath="/" overlay />

        <main className="flex-1">
          <section className="landing-hero-wash relative overflow-hidden pt-16">
            <SubtleGridPattern />
            <div className="practice-waves" aria-hidden="true">
              <PracticeWaves />
            </div>
            <div className="practice-intro relative mx-auto px-4 text-center">
              <h1 className="public-heading font-semibold">
                Know what to say<br />
                when buyers <span className="relative inline-block">push back.
                  <svg aria-hidden="true" viewBox="0 0 330 20" preserveAspectRatio="none">
                    <path d="M1 15Q112 -5 254 4 Q324 7 329 13 Q330 16 318 15 Q172 1 6 19 Q-1 19 1 15Z" />
                  </svg>
                </span>
              </h1>
              <p className="mx-auto max-w-[49ch] text-balance text-[var(--ink-secondary)]">
                Practice real sales objections with AI buyers and get instant feedback on every reply.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 max-[374px]:[&_a]:w-full">
                <PublicCtaLink href="/login" variant="accent" size="lg">
                  Start practicing free
                </PublicCtaLink>
                <Link
                  href="/pricing"
                  className="t-cta-secondary inline-flex items-center justify-center h-11 px-6 rounded-full bg-[var(--surface-canvas)] surface-card-interactive text-[var(--ink-primary)] text-[14px] font-medium whitespace-nowrap public-focus"
                >
                  View pricing
                </Link>
              </div>
            </div>
            <InteractiveSimulatorStage />
          </section>

          <RubricInspectorSection />
          <CapabilitiesBentoSection />
          <ObjectionReel>
            <PracticeWaves />
          </ObjectionReel>
          <PricingPreviewSection />
          <LandingFaqSection />

          <section className="landing-closing-wash relative w-full overflow-hidden">
            <SubtleGridPattern />

            <RevealSection className="relative mx-auto max-w-[1200px] border-t border-[var(--border-subtle)] px-5 py-20 text-center sm:px-8 sm:py-28">
              <h2 className="public-heading mx-auto max-w-[19ch] text-[36px] font-semibold leading-[1.08] tracking-[-0.04em] sm:text-[56px]">
                Ready for your next sales call?
              </h2>
              <p className="mt-5 text-[var(--ink-secondary)]">Start with 10 free simulations a month. No card required.</p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-x-7 gap-y-4">
                <PublicCtaLink href="/login" variant="accent" size="lg">
                  Start practicing free
                </PublicCtaLink>
                <Link href="/docs" className="t-learn public-focus inline-flex items-center gap-1 text-sm font-medium underline decoration-[var(--border-default)] underline-offset-4 hover:decoration-current">
                  Read the playbook
                  <LearnMoreChevron />
                </Link>
              </div>
            </RevealSection>
          </section>
        </main>

        <PublicFooter landing />
      </div>
    </PublicMotionProvider>
  );
}

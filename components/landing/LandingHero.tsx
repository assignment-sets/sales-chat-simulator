import "./landing.css";
import React from "react";
import Link from "next/link";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicMotionProvider } from "@/components/public/PublicMotionProvider";
import { SubtleGridPattern } from "@/components/public/SubtleGridPattern";
import { PublicCtaLink } from "@/components/public/PublicCtaLink";
import { LearnMoreChevron } from "@/components/public/transitions";
import { HeroStaggerIntro } from "@/components/landing/HeroStaggerIntro";
import { InteractiveSimulatorStage } from "@/components/landing/InteractiveSimulatorStage";
import { RubricInspectorSection } from "@/components/landing/RubricInspectorSection";
import { CapabilitiesBentoSection } from "@/components/landing/CapabilitiesBentoSection";
import { PricingPreviewSection } from "@/components/landing/PricingPreviewSection";
import { LandingFaqSection } from "@/components/landing/LandingFaqSection";

export function LandingHero() {
  return (
    <PublicMotionProvider>
      <div className="public-surface min-h-screen flex flex-col">
        <PublicHeader activePath="/" overlay />

        <main className="flex-1">
          {/* 1. Asymmetric Stage Hero (Calibrated to frame 1280x800 & 1440x900 cleanly) */}
          <section className="landing-hero-wash relative overflow-hidden pt-16">
            <SubtleGridPattern />

            <div className="relative max-w-[1200px] mx-auto px-5 sm:px-8 py-14 sm:py-20 lg:py-24 min-h-[calc(100dvh-64px)] lg:min-h-[clamp(700px,calc(100dvh-64px),860px)] flex items-center">
              <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
                {/* Left Column (5 cols) */}
                <HeroStaggerIntro className="lg:col-span-5 space-y-6">
                  <h1 className="t-stagger-line t-stagger-line--1 public-heading text-[36px] sm:text-[48px] xl:text-[54px] font-semibold tracking-[-0.018em] leading-[1.12] text-[var(--ink-primary)] max-w-[16ch]">
                    Master sales objections before live calls.
                  </h1>

                  <p className="t-stagger-line t-stagger-line--2 public-prose text-[16px] sm:text-[17px] leading-[1.65] text-[var(--ink-secondary)] max-w-[38ch]">
                    Practice buyer objections in live chat. Get instant coaching.
                  </p>

                  <div className="t-stagger-line t-stagger-line--3 pt-3">
                    <div className="flex flex-wrap items-center gap-3.5 max-[374px]:[&_a]:w-full">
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
                </HeroStaggerIntro>

                {/* Right Column (7 cols): Interactive Live Simulator */}
                <div className="lg:col-span-7 min-w-0">
                  <InteractiveSimulatorStage />
                </div>
              </div>
            </div>
          </section>

          {/* 2. Interactive scoring rubric */}
          <RubricInspectorSection />

          {/* 3. Team practice examples */}
          <CapabilitiesBentoSection />

          {/* 4. Transparent Pricing Preview */}
          <PricingPreviewSection />

          {/* 5. Common Questions */}
          <LandingFaqSection />

          {/* 6. Open Full-Bleed Closing Horizon */}
          <section className="landing-closing-wash relative w-full overflow-hidden">
            <SubtleGridPattern />

            <div className="relative mx-auto max-w-[1200px] border-t border-[var(--border-subtle)] px-5 py-28 sm:px-8 sm:py-36 lg:py-44">
              <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end lg:gap-14">
                <h2 className="public-heading text-[34px] font-semibold leading-[1.12] tracking-[-0.018em] text-[var(--ink-primary)] sm:text-[46px] xl:text-[52px] lg:col-span-7 max-w-[15ch]">
                  Practice before your next sales call.
                </h2>

                <div className="space-y-6 lg:col-span-5">
                  <p className="public-prose text-[16px] leading-[1.65] text-[var(--ink-secondary)] sm:text-[17px]">
                    Start free on the Starter plan.
                  </p>

                  <div className="flex flex-wrap items-center gap-x-7 gap-y-3.5">
                    <PublicCtaLink href="/login" variant="accent" size="lg">
                      Start practicing free
                    </PublicCtaLink>
                    <Link
                      href="/docs"
                      className="t-learn public-focus inline-flex items-center gap-1 text-[14px] font-medium text-[var(--ink-primary)] underline decoration-[var(--border-default)] underline-offset-4 hover:decoration-current whitespace-nowrap"
                    >
                      <span>Read the playbook</span>
                      <LearnMoreChevron />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>

        <PublicFooter landing />
      </div>
    </PublicMotionProvider>
  );
}

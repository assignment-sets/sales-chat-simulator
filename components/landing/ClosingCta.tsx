"use client";

import { useRef } from "react";
import Link from "next/link";
import { useInView } from "motion/react";
import { PublicCtaLink } from "@/components/public/PublicCtaLink";
import { SubtleGridPattern } from "@/components/public/SubtleGridPattern";
import { LearnMoreChevron } from "@/components/public/transitions";

export function ClosingCta() {
  const section = useRef<HTMLElement>(null);
  const revealed = useInView(section, { once: true });

  return (
    <section
      ref={section}
      className="landing-closing-wash relative overflow-hidden"
      data-revealed={revealed}
      aria-labelledby="closing-heading"
    >
      <SubtleGridPattern />
      <div className="relative mx-auto grid max-w-[1200px] items-center gap-9 border-t border-[var(--border-subtle)] px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-12 lg:gap-12 lg:py-28">
        <h2
          id="closing-heading"
          className="public-heading text-[clamp(36px,9vw,40px)] font-semibold leading-[1.08] tracking-[-0.04em] sm:text-5xl lg:col-span-5 lg:text-[56px]"
        >
          Ready for your{" "}
          <span className="relative block w-fit">
            next sales call?
            <svg
              aria-hidden="true"
              className="absolute start-0 -bottom-[0.19em] h-[0.25em] w-full fill-[var(--accent-indicator)]"
              viewBox="0 0 360 16"
              preserveAspectRatio="none"
            >
              <path d="M2 12Q134 -7 316 6Q355 9 359 13Q360 16 349 15Q186 0 8 16Q-2 16 2 12Z" />
            </svg>
          </span>
        </h2>
        <div className="lg:col-span-7">
          <p className="max-w-[36ch] text-pretty text-lg text-[var(--ink-secondary)]">
            Start with 10 free simulations a month.{" "}
            <span className="inline-block">No card required.</span>
          </p>
          <div className="closing-actions mt-6 flex flex-col items-start gap-x-7 gap-y-3 sm:flex-row sm:flex-wrap sm:items-center">
            <PublicCtaLink href="/login" variant="accent" size="lg">
              Start practicing free
            </PublicCtaLink>
            <Link
              href="/docs"
              className="t-learn public-focus inline-flex min-h-11 items-center gap-1 text-sm font-medium underline decoration-[var(--border-default)] underline-offset-4 hover:decoration-current"
            >
              Read the playbook
              <LearnMoreChevron />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicMotionProvider } from "@/components/public/PublicMotionProvider";
import { PublicCtaLink } from "@/components/public/PublicCtaLink";
import { constructPublicMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-static";
export const revalidate = false;

export const metadata: Metadata = constructPublicMetadata({
  title: "About Us",
  description:
    "Learn why we built Chat2Sell: the interactive AI sales simulation platform designed to master objection handling without burning real pipeline.",
  path: "/about",
});

const HOW_IT_WORKS = [
  {
    title: "Adversarial prospect personas",
    description:
      "The AI lead simulates realistic objections, pushing back on budget constraints, enterprise security requirements, contract terms, and competing vendor loyalty.",
  },
  {
    title: "Human conversational pacing",
    description:
      "Real buyers do not reply with 400-word essays in 0.2 seconds. Chat2Sell emulates realistic typing cadence delays, debounced multi-message bursts, and typing indicators.",
  },
  {
    title: "Objective Jev scoring",
    description:
      "After every exchange, our decision engine rates your response on a 1–5 scale with actionable coaching critiques on tone, value framing, and next-step commitments.",
  },
  {
    title: "Team collaboration and benchmarks",
    description:
      "Sales managers and founders can review simulation transcripts, track team improvement over time, and standardize pitch playbooks across the organization.",
  },
] as const;

const PRIVACY_PILLARS = [
  {
    title: "Strict tenant isolation",
    description:
      "Every simulation is bound directly to your authenticated organization with PostgreSQL Row Level Security (RLS).",
  },
  {
    title: "No third-party model training",
    description:
      "Your chat transcripts and custom product descriptions are never used to train public LLMs or sold to data brokers.",
  },
  {
    title: "Full data ownership",
    description:
      "Export full conversation transcripts or delete your account and associated simulation data at any time from your settings.",
  },
] as const;

export default function AboutPage() {
  return (
    <PublicMotionProvider>
      <div className="public-surface min-h-screen flex flex-col">
        <PublicHeader activePath="/about" />

        <main className="flex-1">
          {/* Editorial Masthead */}
          <section className="max-w-[1040px] mx-auto px-5 sm:px-8 pt-14 sm:pt-20 pb-16 border-b border-[var(--border-subtle)]">
            <h1 className="public-heading text-[32px] sm:text-[48px] font-semibold tracking-[-0.03em] leading-[1.06] text-[var(--ink-primary)] max-w-[24ch]">
              Nobody should have to burn valuable pipeline leads just to get better at selling.
            </h1>

            <div className="mt-8 grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-4 text-[14px] text-[var(--ink-muted)]">
                About Chat2Sell
              </div>
              <p className="md:col-span-8 public-prose text-[17px] leading-[1.65] text-[var(--ink-secondary)] max-w-[58ch]">
                Chat2Sell was engineered to bridge the gap between static sales scripts and live high-pressure customer conversations. We give revenue teams, founders, and account executives an on-demand practice arena to hone objection handling, discovery questions, and closing strategies.
              </p>
            </div>
          </section>

          {/* The Problem */}
          <section className="max-w-[1040px] mx-auto px-5 sm:px-8 py-16 sm:py-20 border-b border-[var(--border-subtle)]">
            <h2 className="public-heading text-[24px] sm:text-[30px] font-semibold tracking-[-0.02em] leading-[1.18] text-[var(--ink-primary)] max-w-[28ch]">
              The problem with traditional sales practice
            </h2>
            <p className="mt-2.5 text-[16px] text-[var(--ink-secondary)]">
              For decades, sales onboarding has relied on two flawed approaches:
            </p>

            <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-0 border-t border-[var(--border-subtle)] pt-8">
              <div className="md:pr-10 space-y-2">
                <h3 className="text-[17px] font-semibold text-[var(--ink-primary)]">
                  Awkward colleague roleplay
                </h3>
                <p className="public-prose text-[15px] leading-[1.65] text-[var(--ink-secondary)] max-w-[44ch]">
                  Practicing with teammates feels artificial, lacks adversarial skepticism, and depends entirely on someone else having free time in their calendar.
                </p>
              </div>
              <div className="md:pl-10 md:border-l md:border-[var(--border-subtle)] space-y-2">
                <h3 className="text-[17px] font-semibold text-[var(--ink-primary)]">
                  Trial by fire on real inbound
                </h3>
                <p className="public-prose text-[15px] leading-[1.65] text-[var(--ink-secondary)] max-w-[44ch]">
                  When reps practice on real prospects, missteps burn five-figure deals, waste marketing spend, and hurt customer trust before objections can be mastered.
                </p>
              </div>
            </div>
          </section>

          {/* How Chat2Sell Works — Specification Ledger */}
          <section className="max-w-[1040px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
            <div className="max-w-[48ch] mb-10">
              <h2 className="public-heading text-[24px] sm:text-[30px] font-semibold tracking-[-0.02em] leading-[1.18] text-[var(--ink-primary)]">
                How Chat2Sell works
              </h2>
              <p className="public-prose mt-2.5 text-[16px] leading-[1.6] text-[var(--ink-secondary)]">
                We combine ultra-low-latency Groq LLM inference with behavioral simulation mechanics to create conversations that feel like chatting with a discerning B2B buyer.
              </p>
            </div>

            <dl className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
              {HOW_IT_WORKS.map((item) => (
                <div
                  key={item.title}
                  className="py-6 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-8"
                >
                  <dt className="md:col-span-4 text-[15px] font-semibold text-[var(--ink-primary)]">
                    {item.title}
                  </dt>
                  <dd className="md:col-span-8 text-[15px] leading-[1.65] text-[var(--ink-secondary)] max-w-[58ch]">
                    {item.description}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Privacy & Data Protection Band */}
          <section className="w-full bg-[var(--surface-subtle)] border-y border-[var(--border-subtle)] py-16 sm:py-20">
            <div className="max-w-[1040px] mx-auto px-5 sm:px-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
                <div className="max-w-[46ch]">
                  <h2 className="public-heading text-[24px] sm:text-[30px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                    Privacy and data protection first
                  </h2>
                  <p className="public-prose mt-2 text-[15px] text-[var(--ink-secondary)]">
                    Your sales pitches, internal positioning, and simulation transcripts are your organization&apos;s intellectual property.
                  </p>
                </div>
                <Link
                  href="/security"
                  className="text-[14px] font-medium text-[var(--ink-primary)] underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] whitespace-nowrap public-focus"
                >
                  Security overview
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-0 border-t border-[var(--border-subtle)] pt-8">
                {PRIVACY_PILLARS.map((pillar, index) => (
                  <div
                    key={pillar.title}
                    className={
                      index === 0
                        ? "md:pr-8 space-y-2"
                        : index === 1
                          ? "md:px-8 md:border-l md:border-[var(--border-subtle)] space-y-2"
                          : "md:pl-8 md:border-l md:border-[var(--border-subtle)] space-y-2"
                    }
                  >
                    <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                      {pillar.title}
                    </h3>
                    <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                      {pillar.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Closing Strip */}
          <section className="max-w-[1040px] mx-auto px-5 sm:px-8 py-14 sm:py-16 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-1">
              <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
                Have questions or want to partner?
              </h2>
              <p className="text-[14px] text-[var(--ink-secondary)]">
                Reach out to{" "}
                <a
                  href="mailto:support@chat2sell.in"
                  className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
                >
                  support@chat2sell.in
                </a>{" "}
                or review the documentation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/docs"
                className="t-cta-secondary inline-flex items-center justify-center h-10 px-5 rounded-full border border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--ink-primary)] text-[13px] font-medium public-focus"
              >
                Read playbook
              </Link>
              <PublicCtaLink href="/login" variant="ink" size="md">
                Start practicing
              </PublicCtaLink>
            </div>
          </section>
        </main>

        <PublicFooter />
      </div>
    </PublicMotionProvider>
  );
}

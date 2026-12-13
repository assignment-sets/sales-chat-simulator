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
  title: "Product Changelog",
  description:
    "Stay up to date with new features, improvements, and roadmap updates for Chat2Sell.",
  path: "/changelog",
});

const RELEASE_ITEMS = [
  {
    title: "Hyper-realistic live chat cadence",
    description:
      "AI prospect responses feature dynamic typing speed simulation, typing indicators, and debounced multi-message bursts so conversations mirror real human live-chat exchanges.",
  },
  {
    title: "Automated Jev evaluation engine",
    description:
      "Instant feedback after each message exchange. Every rep response is scored on a 1–5 scale evaluating clarity, objection handling competence, and closing momentum with tactical coaching suggestions.",
  },
  {
    title: "Ultra-fast Groq inference architecture",
    description:
      "Powered by Groq LPUs for low-latency buyer persona responses without lag or buffering.",
  },
  {
    title: "Multi-tenant workspaces and org quotas",
    description:
      "Full workspace isolation with organization management, invite tokens, role-based controls (Owner, Admin, Member), and monthly simulation tracking.",
  },
  {
    title: "Full session persistence and export",
    description:
      "Browse past simulations, review coaching histories, and export conversation transcripts for offline 1-on-1 coaching sessions.",
  },
] as const;

const ROADMAP_ITEMS = [
  {
    status: "In design",
    title: "Custom Persona Studio",
    description:
      "Define custom target personas with specific buyer titles, objection archetypes, and industry compliance rules.",
  },
  {
    status: "Planned",
    title: "Team Performance Analytics",
    description:
      "Manager dashboards showing team win rates, common objection failure points, and weekly practice streaks.",
  },
] as const;

export default function ChangelogPage() {
  return (
    <PublicMotionProvider>
      <div className="public-surface min-h-screen flex flex-col">
        <PublicHeader activePath="/changelog" />

        <main className="flex-1 max-w-[1040px] w-full mx-auto px-5 sm:px-8 pt-14 sm:pt-18 pb-24">
          {/* Masthead */}
          <header className="pb-10 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <div>
              <h1 className="public-heading text-[32px] sm:text-[44px] font-semibold tracking-[-0.025em] leading-[1.08] text-[var(--ink-primary)]">
                Product Changelog
              </h1>
              <p className="public-prose mt-3 text-[16px] sm:text-[17px] text-[var(--ink-secondary)] max-w-[48ch]">
                New releases, simulation tuning, and upcoming roadmap milestones for Chat2Sell.
              </p>
            </div>
            <Link
              href="/support"
              className="inline-flex items-center justify-center h-9 px-4 rounded-full border border-[var(--border-default)] bg-[var(--surface-canvas)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-auto public-focus"
            >
              Request a feature
            </Link>
          </header>

          {/* Release Entry: v0.1.0 */}
          <section className="py-14 grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-10 border-b border-[var(--border-subtle)]">
            <div className="md:col-span-3">
              <div className="md:sticky md:top-[88px] space-y-1">
                <div className="font-mono text-[14px] font-medium text-[var(--ink-primary)]">
                  v0.1.0
                </div>
                <div className="text-[13px] text-[var(--ink-muted)]">
                  November 2026
                </div>
              </div>
            </div>

            <div className="md:col-span-9 space-y-6">
              <div>
                <h2 className="public-heading text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                  Initial Beta Launch
                </h2>
                <p className="public-prose mt-2.5 text-[15px] leading-[1.65] text-[var(--ink-secondary)] max-w-[58ch]">
                  This release introduces our core AI-powered simulation engine, turn-by-turn objection scoring, and multi-tenant team workspaces.
                </p>
              </div>

              <dl className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                {RELEASE_ITEMS.map((item) => (
                  <div key={item.title} className="py-5 space-y-1.5">
                    <dt className="text-[15px] font-semibold text-[var(--ink-primary)]">
                      {item.title}
                    </dt>
                    <dd className="text-[14px] leading-[1.65] text-[var(--ink-secondary)] max-w-[60ch]">
                      {item.description}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          {/* Roadmap Section */}
          <section className="py-14 border-b border-[var(--border-subtle)]">
            <div className="max-w-[46ch] mb-10">
              <h2 className="public-heading text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                What&apos;s next on the roadmap
              </h2>
              <p className="public-prose mt-2 text-[15px] text-[var(--ink-secondary)]">
                Capabilities our engineering team is actively building for upcoming releases.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-0 border-t border-[var(--border-subtle)] pt-8">
              {ROADMAP_ITEMS.map((item, idx) => (
                <div
                  key={item.title}
                  className={
                    idx === 0
                      ? "md:pr-10 space-y-2"
                      : "md:pl-10 md:border-l md:border-[var(--border-subtle)] space-y-2"
                  }
                >
                  <div className="text-[13px] font-medium text-[var(--ink-muted)]">
                    {item.status}
                  </div>
                  <h3 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                    {item.title}
                  </h3>
                  <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Bottom Strip */}
          <section className="pt-12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-[15px] font-medium text-[var(--ink-primary)]">
              Jump right into your first simulated conversation.
            </p>
            <PublicCtaLink
              href="/login"
              variant="ink"
              size="md"
              className="shrink-0 self-start sm:self-auto"
            >
              Start free practice
            </PublicCtaLink>
          </section>
        </main>

        <PublicFooter />
      </div>
    </PublicMotionProvider>
  );
}

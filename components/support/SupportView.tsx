import React from "react";
import Link from "next/link";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicMotionProvider } from "@/components/public/PublicMotionProvider";
import { CopyEmailButton } from "@/components/support/CopyEmailButton";
import {
  EditorialAccordion,
  type AccordionEntry,
} from "@/components/public/EditorialAccordion";

const SUPPORT_EMAIL = "support@chat2sell.in";

const HELP_CHANNELS = [
  {
    title: "Simulation coaching",
    description:
      "Questions regarding scenario configuration, objection-handling prompts, or automated scoring rubrics.",
  },
  {
    title: "Workspace and teams",
    description:
      "Assistance with member invitations, seat limits, organization switching, or role permissions.",
  },
  {
    title: "Plans and upgrades",
    description:
      "Inquiries about custom seat bundles, higher monthly simulation quotas, or team invoicing.",
  },
] as const;

const SUPPORT_FAQS: AccordionEntry[] = [
  {
    id: "how-simulations-work",
    question: "How do sales roleplay simulations work?",
    answer:
      "Start a new simulation with any product name and value proposition. Our AI simulates a realistic, challenging customer persona that tests your objection handling and value discovery skills.",
  },
  {
    id: "scoring-rubric",
    question: "How is my sales performance scored?",
    answer:
      "Evaluations are computed automatically using TypeSafe AI's Jev decision engine. Conversations are evaluated on a 1–5 performance scale and classified as won once a concrete next step (such as booking a calendar slot or agreeing to a quote) is reached.",
  },
  {
    id: "invite-colleagues",
    question: "How do I invite colleagues to my organization?",
    answer:
      "If your organization is on a Team or Scale plan, workspace owners and admins can invite members by email from the organization settings. Invitees receive a secure token link to join your workspace.",
  },
  {
    id: "upgrade-plan",
    question: "How do I upgrade my organization's plan?",
    answer: (
      <>
        Visit the{" "}
        <Link
          href="/pricing"
          className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
        >
          Pricing page
        </Link>{" "}
        while signed in to compare simulation pools and upgrade directly via checkout or your billing portal. For custom seat pools or procurement invoicing, reach out to{" "}
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
        >
          {SUPPORT_EMAIL}
        </a>
        .
      </>
    ),
  },
];

export interface SupportViewProps {
  title: string;
}

export function SupportView({ title }: SupportViewProps) {
  return (
    <PublicMotionProvider>
      <div className="public-surface min-h-screen flex flex-col">
        <PublicHeader activePath="/support" />

        <main className="flex-1">
          {/* Top Contact Split */}
          <section className="max-w-[1040px] mx-auto px-5 sm:px-8 pt-14 sm:pt-18 pb-16 border-b border-[var(--border-subtle)] grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-7 space-y-5">
              <h1 className="public-heading text-[32px] sm:text-[44px] font-semibold tracking-[-0.025em] leading-[1.08] text-[var(--ink-primary)]">
                {title}
              </h1>
              <p className="public-prose text-[16px] sm:text-[17px] leading-[1.6] text-[var(--ink-secondary)] max-w-[46ch]">
                Have questions about simulations, team workspaces, or billing? Reach our team directly by email.
              </p>

              <div className="pt-2 space-y-4">
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="inline-block text-[20px] sm:text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)] hover:underline underline-offset-4 decoration-[var(--border-default)] public-focus"
                >
                  {SUPPORT_EMAIL}
                </a>

                <div className="flex flex-wrap items-center gap-3">
                  <CopyEmailButton email={SUPPORT_EMAIL} />
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="inline-flex items-center justify-center h-9 px-4 rounded-full bg-[var(--surface-ink)] text-[var(--surface-canvas)] text-[13px] font-medium hover:opacity-90 transition-opacity duration-150 whitespace-nowrap public-focus"
                  >
                    Send email
                  </a>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[var(--surface-subtle)] rounded-2xl p-6 space-y-5">
              <div className="space-y-1.5">
                <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  Response expectation
                </h2>
                <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                  We respond to all inquiries within 24 business hours, Monday through Friday.
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2">
                <div className="text-[13px] font-medium text-[var(--ink-muted)]">
                  Self-serve references
                </div>
                <ul className="space-y-1.5 text-[14px]">
                  <li>
                    <Link
                      href="/docs"
                      className="text-[var(--ink-primary)] hover:underline underline-offset-4 decoration-[var(--border-default)] public-focus"
                    >
                      User Playbook &amp; Documentation
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/pricing"
                      className="text-[var(--ink-primary)] hover:underline underline-offset-4 decoration-[var(--border-default)] public-focus"
                    >
                      Plans &amp; Billing FAQ
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/security"
                      className="text-[var(--ink-primary)] hover:underline underline-offset-4 decoration-[var(--border-default)] public-focus"
                    >
                      Security &amp; AI Data Disclosure
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* How We Can Help */}
          <section className="max-w-[1040px] mx-auto px-5 sm:px-8 py-14 sm:py-16 border-b border-[var(--border-subtle)]">
            <h2 className="public-heading text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)] mb-8">
              How we can help
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-0 border-t border-[var(--border-subtle)] pt-8">
              {HELP_CHANNELS.map((channel, index) => (
                <div
                  key={channel.title}
                  className={
                    index === 0
                      ? "md:pr-8 space-y-2"
                      : index === 1
                        ? "md:px-8 md:border-l md:border-[var(--border-subtle)] space-y-2"
                        : "md:pl-8 md:border-l md:border-[var(--border-subtle)] space-y-2"
                  }
                >
                  <h3 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                    {channel.title}
                  </h3>
                  <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                    {channel.description}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Frequently Asked Questions */}
          <section className="max-w-[1040px] mx-auto px-5 sm:px-8 py-14 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
            <div className="lg:col-span-4 space-y-2">
              <h2 className="public-heading text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                Frequently asked questions
              </h2>
              <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                Common answers on simulations, scoring, and team seats.
              </p>
            </div>

            <div className="lg:col-span-8">
              <EditorialAccordion
                items={SUPPORT_FAQS}
                defaultOpenId="how-simulations-work"
              />
            </div>
          </section>

          {/* Calm Light Bottom Band */}
          <section className="w-full bg-[var(--surface-subtle)] border-t border-[var(--border-subtle)] py-14">
            <div className="max-w-[1040px] mx-auto px-5 sm:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="space-y-1">
                <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">
                  Ready to explore team plans?
                </h2>
                <p className="text-[14px] text-[var(--ink-secondary)]">
                  Compare monthly simulation quotas, team dashboards, and rep performance benchmarks.
                </p>
              </div>
              <Link
                href="/pricing"
                className="inline-flex items-center justify-center h-10 px-5 rounded-full bg-[var(--surface-ink)] text-[var(--surface-canvas)] text-[13px] font-medium hover:opacity-90 transition-opacity duration-150 whitespace-nowrap shrink-0 self-start sm:self-auto public-focus"
              >
                View pricing plans
              </Link>
            </div>
          </section>
        </main>

        <PublicFooter />
      </div>
    </PublicMotionProvider>
  );
}

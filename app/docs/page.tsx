import type { Metadata } from "next";
import Link from "next/link";
import { StickyDocShell } from "@/components/public/StickyDocShell";
import type { DocSectionAnchor } from "@/components/public/DocTocNav";
import { constructPublicMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-static";
export const revalidate = false;

export const metadata: Metadata = constructPublicMetadata({
  title: "Documentation & User Playbook",
  description:
    "Learn how to craft high-impact sales simulations, master objection handling drills, and interpret Jev coaching scores in Chat2Sell.",
  path: "/docs",
});

const DOC_SECTIONS: DocSectionAnchor[] = [
  { id: "quickstart", label: "1. Quickstart" },
  { id: "pitches", label: "2. Crafting pitches" },
  { id: "objections", label: "3. Buyer objections" },
  { id: "scoring", label: "4. Jev scoring rubric" },
  { id: "workspaces", label: "5. Team workspaces" },
];

const OBJECTION_PILLARS = [
  {
    title: "Budget and priority pushback",
    quote:
      "“We don't have budget allocated for this quarter,” or “Our executive team froze non-essential software spend.”",
  },
  {
    title: "Security and technical compliance",
    quote:
      "“Our infosec policy requires on-premise deployment or strict SOC2 Type II compliance with isolated tenant databases.”",
  },
  {
    title: "Competitor and status quo loyalty",
    quote:
      "“We already use an established incumbent solution and switching costs are too high for our team.”",
  },
] as const;

const SCORING_RUBRIC = [
  {
    score: 1,
    label: "Offensive / Fatal Misstep",
    criteria:
      "Completely dodges the prospect's concern, presents false facts, or becomes defensive.",
  },
  {
    score: 2,
    label: "Weak / Passive",
    criteria:
      "Acknowledges the question but lacks conviction, value justification, or persuasive framing.",
  },
  {
    score: 3,
    label: "Neutral / Informational",
    criteria:
      "Answers accurately like a documentation bot, but fails to steer the conversation or probe for discovery.",
  },
  {
    score: 4,
    label: "Strong Reframing",
    criteria:
      "Directly resolves the concern, links solution to ROI, and asks an engaging qualifying question.",
  },
  {
    score: 5,
    label: "Deal Advance / Win",
    criteria:
      "Flawlessly overcomes resistance, creates urgency, and secures commitment to the next milestone (demo, security review, or technical pilot).",
  },
] as const;

const WORKSPACE_ROLES = [
  {
    role: "Owner & Admin",
    permissions:
      "Manage workspace billing, set monthly simulation quotas, review team-wide conversation transcripts, and invite members.",
  },
  {
    role: "Member",
    permissions:
      "Run personal practice sessions within their assigned tier quota and review historical feedback.",
  },
  {
    role: "Session Export",
    permissions:
      "All completed simulations can be exported as structured transcripts for manager review during 1-on-1s.",
  },
] as const;

export default function DocsPage() {
  return (
    <StickyDocShell
      title="User Playbook & Documentation"
      subtitle="Master sales simulations, objection handling drills, and coaching analytics."
      lastUpdated="November 2026"
      sections={DOC_SECTIONS}
      currentPath="/docs"
    >
      {/* Editorial Overview */}
      <p className="text-[16px] leading-[1.7] text-[var(--ink-secondary)]">
        Chat2Sell is designed for reps, founders, and sales leaders who want to build muscle memory before stepping into live buyer meetings. This guide walks you through setting up drills, structuring product pitches, and interpreting live coaching feedback.
      </p>

      {/* 1. Quickstart */}
      <section id="quickstart" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          1. Quickstart: Launching Your First Simulation
        </h2>
        <p>
          Starting an interactive practice session takes less than 30 seconds:
        </p>
        <ol className="space-y-3 pl-5 list-decimal marker:font-medium marker:text-[var(--ink-muted)]">
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Navigate to Chats:</strong>{" "}
            In your dashboard or sidebar, click <strong className="font-semibold text-[var(--ink-primary)]">“New Practice Chat”</strong>.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Set Your Product Name:</strong>{" "}
            Enter your product or service name (e.g. <em>“Chat2Sell Enterprise”</em> or <em>“CloudFlow Observability”</em>).
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Provide the Value Proposition:</strong>{" "}
            Detail your core value hook, pricing model, key differentiators, and target customer persona (up to 2,000 characters).
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Engage the AI Buyer:</strong>{" "}
            The AI prospect enters the chat room and initiates a realistic opening challenge or qualification inquiry.
          </li>
        </ol>
      </section>

      {/* 2. Crafting Pitches */}
      <section id="pitches" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-5">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          2. Crafting High-Impact Product Pitches
        </h2>
        <p>
          The more specific your product description, the more nuanced and realistic the AI prospect&apos;s objections will be.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-0 border-y border-[var(--border-subtle)] py-6">
          <div className="md:pr-7 space-y-3">
            <h3 className="text-[14px] font-semibold text-[var(--ink-muted)]">
              Weak brief (too vague)
            </h3>
            <p className="text-[13.5px] leading-[1.6] text-[var(--ink-primary)] bg-[var(--surface-subtle)] p-4 rounded-lg">
              “We sell an AI tool for marketing teams to make content faster and cheaper.”
            </p>
            <p className="text-[13px] leading-[1.55] text-[var(--ink-muted)]">
              The AI lead defaults to generic surface-level pricing questions without deep domain objections.
            </p>
          </div>

          <div className="md:pl-7 md:border-l md:border-[var(--border-subtle)] space-y-3">
            <h3 className="text-[14px] font-semibold text-[var(--ink-primary)]">
              Strong brief (concrete parameters)
            </h3>
            <p className="text-[13.5px] leading-[1.6] text-[var(--ink-primary)] bg-[var(--surface-subtle)] p-4 rounded-lg">
              “B2B SaaS churn prediction platform for Series B+ companies. Starts at $18k/yr. Integrates with Stripe &amp; HubSpot. Main objection is long implementation timelines.”
            </p>
            <p className="text-[13px] leading-[1.55] text-[var(--ink-secondary)]">
              Concrete details let the AI prospect test budget ceilings, technical security, and ROI payback periods.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Buyer Objections */}
      <section id="objections" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-5">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          3. AI Buyer Behavior &amp; Objection Types
        </h2>
        <p>
          The simulation engine emulates realistic buyer hesitations across three primary pillars:
        </p>

        <dl className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {OBJECTION_PILLARS.map((pillar) => (
            <div
              key={pillar.title}
              className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6"
            >
              <dt className="sm:col-span-5 text-[14px] font-semibold text-[var(--ink-primary)]">
                {pillar.title}
              </dt>
              <dd className="sm:col-span-7 text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                {pillar.quote}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* 4. Scoring Engine */}
      <section id="scoring" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-5">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          4. The Jev Decision Engine &amp; Scoring Rubric
        </h2>
        <p>
          Every response you submit is reviewed against sales best practices. The engine assigns a score from 1 to 5:
        </p>

        <div className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {SCORING_RUBRIC.map((tier) => (
            <div
              key={tier.score}
              className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-5 items-baseline"
            >
              <div className="sm:col-span-3 flex items-center gap-3">
                <div className="inline-flex items-center gap-0.5" aria-hidden="true">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <span
                      key={i}
                      className={
                        i < tier.score
                          ? "w-1 h-3 rounded-[1px] bg-[var(--ink-primary)]"
                          : "w-1 h-3 rounded-[1px] bg-[var(--border-subtle)]"
                      }
                    />
                  ))}
                </div>
                <span className="font-mono tabular-nums text-[13px] font-medium text-[var(--ink-primary)]">
                  {tier.score} / 5
                </span>
              </div>

              <div className="sm:col-span-9 text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                <strong className="font-semibold text-[var(--ink-primary)]">
                  {tier.label}:
                </strong>{" "}
                {tier.criteria}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Team Workspaces */}
      <section id="workspaces" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-5">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          5. Team Workspaces &amp; Roles
        </h2>
        <p>Chat2Sell provides tenant-scoped collaboration:</p>

        <dl className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {WORKSPACE_ROLES.map((item) => (
            <div
              key={item.role}
              className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6"
            >
              <dt className="sm:col-span-4 text-[14px] font-semibold text-[var(--ink-primary)]">
                {item.role}
              </dt>
              <dd className="sm:col-span-8 text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                {item.permissions}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Help Strip */}
      <section className="pt-8 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
            Need personal assistance?
          </h3>
          <p className="text-[14px] text-[var(--ink-secondary)]">
            Our support team helps with custom workspace setups and onboarding drills.
          </p>
        </div>
        <Link
          href="/support"
          className="inline-flex items-center justify-center h-9 px-4 rounded-full border border-[var(--border-default)] bg-[var(--surface-canvas)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 whitespace-nowrap shrink-0 public-focus"
        >
          Contact support
        </Link>
      </section>
    </StickyDocShell>
  );
}

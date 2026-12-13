import React from "react";
import Link from "next/link";
import {
  EditorialAccordion,
  type AccordionEntry,
} from "@/components/public/EditorialAccordion";
import { LearnMoreChevron } from "@/components/public/transitions";

const LANDING_FAQS: AccordionEntry[] = [
  {
    id: "model-training",
    question: "Are our playbooks or transcripts used to train AI models?",
    answer:
      "No. We don’t use your playbooks or practice conversations to train AI models.",
  },
  {
    id: "buyer-realism",
    question: "How is Chat2Sell different from a generic chatbot?",
    answer:
      "Chat2Sell buyers sustain skepticism in natural chat bursts while Jev grades every turn from 1 to 5.",
  },
  {
    id: "billing-tiers",
    question: "Can I start free and pay in USD or INR?",
    answer:
      "Yes. Starter includes 10 free monthly simulations with no card required; paid plans support USD and INR.",
  },
  {
    id: "team-setup",
    question: "How fast can a sales team get started?",
    answer:
      "Paste your product summary and objections to start immediately, then invite reps on Team or Scale.",
  },
];

export function LandingFaqSection() {
  return (
    <section className="max-w-[1200px] mx-auto px-5 sm:px-8 py-24 sm:py-32 lg:py-40 border-t border-[var(--border-subtle)]">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 lg:gap-14 items-start">
        <div className="lg:col-span-4 space-y-4">
          <h2 className="public-heading text-[28px] sm:text-[36px] xl:text-[40px] font-semibold tracking-[-0.018em] leading-[1.18] text-[var(--ink-primary)]">
            Common questions
          </h2>
          <p className="public-prose text-[16px] leading-[1.65] text-[var(--ink-secondary)] max-w-[30ch]">
            Privacy, realism, and billing.
          </p>
          <div className="pt-2">
            <Link
              href="/docs"
              className="t-learn inline-flex items-center gap-1 text-[14px] font-medium text-[var(--ink-primary)] underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
            >
              <span>Read full playbook</span>
              <LearnMoreChevron />
            </Link>
          </div>
        </div>

        <div className="lg:col-span-8">
          <EditorialAccordion
            items={LANDING_FAQS}
            defaultOpenId="model-training"
            className="[--acc-expand:220ms] [--acc-collapse:180ms] [&_.t-acc-head]:gap-4 [&_.t-acc-head]:py-5 sm:[&_.t-acc-head]:py-6 [&_.t-acc-head>span:first-child]:text-pretty [&_.public-prose]:text-pretty [&_.public-prose]:pb-6"
          />
        </div>
      </div>
    </section>
  );
}

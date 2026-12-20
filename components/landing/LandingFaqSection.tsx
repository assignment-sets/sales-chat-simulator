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
      "AI buyers push back on your pitch in short chat messages. Jev scores each of your replies from 1 to 5.",
  },
  {
    id: "billing-tiers",
    question: "Can I start free and pay in USD or INR?",
    answer:
      "Yes. Starter includes 10 free simulations a month without a credit card. Paid plans support USD and INR.",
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
    <section className="mx-auto max-w-[1200px] border-t border-[var(--border-subtle)] px-5 py-16 sm:px-8 sm:py-20 lg:py-24">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 lg:gap-14 items-start">
        <div className="lg:col-span-4 space-y-4">
          <h2 className="public-heading text-[30px] font-semibold leading-[1.12] tracking-[-0.035em] sm:text-[38px] xl:text-[44px]">
            Common questions
          </h2>
          <p className="public-prose text-[16px] leading-[1.65] text-[var(--ink-secondary)] max-w-[30ch]">
            Learn how practice sessions work, what stays private, and how to get started.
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
            className="[&_.t-acc-head]:gap-4 [&_.t-acc-head>span:first-child]:text-pretty sm:[&_.t-acc-head>span:first-child]:text-lg [&_.t-acc[data-open=true]_.t-acc-chevron]:text-[var(--accent-text)]"
          />
        </div>
      </div>
    </section>
  );
}

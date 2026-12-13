"use client";

import React, { useState } from "react";
import { MagneticSlider } from "@/components/public/transitions";
import { SampleScore } from "./SampleScore";

interface RubricTier {
  score: number;
  title: string;
  summary: string;
  exampleRepLine: string;
  coachingNote: string;
}

const RUBRIC_TIERS: RubricTier[] = [
  {
    score: 1,
    title: "Fatal misstep",
    summary: "Dodges the concern or turns defensive.",
    exampleRepLine: "“Nobody else asks for that at your size.”",
    coachingNote: "Dismissing buyer requirements breaks trust.",
  },
  {
    score: 2,
    title: "Passive answer",
    summary: "Acknowledges the stall without reframing value.",
    exampleRepLine: "“Understood. Reach back out next quarter.”",
    coachingNote: "Polite, but surrenders deal momentum.",
  },
  {
    score: 3,
    title: "Informational",
    summary: "Answers accurately, but fails to steer discovery.",
    exampleRepLine: "“Yes, we offer a pilot for one team.”",
    coachingNote: "Ask which team would try it first.",
  },
  {
    score: 4,
    title: "Strong reframe",
    summary: "Resolves the concern and asks a focused question.",
    exampleRepLine: "“We can start with one team. Who needs to approve the pilot?”",
    coachingNote: "You made the pilot smaller and asked who decides.",
  },
  {
    score: 5,
    title: "Deal advance",
    summary: "Neutralizes resistance and locks a next step.",
    exampleRepLine:
      "“I’ll send the pilot plan today. Let’s review it with your lead on Friday.”",
    coachingNote: "You gave the buyer a plan and set a time to review it.",
  },
];

const SLIDER_STOPS = RUBRIC_TIERS.map((t) => ({
  value: t.score,
  label: t.title,
}));

export function RubricInspectorSection() {
  const [selectedScore, setSelectedScore] = useState(4);

  return (
    <section
      data-score={selectedScore}
      style={{ "--rubric-index": selectedScore - 1 } as React.CSSProperties}
      className="rubric-stage mx-auto max-w-[1200px] border-t border-[var(--border-subtle)] px-5 py-24 sm:px-8 sm:py-32 lg:py-40"
    >
      <div>
        <div className="mb-12 grid grid-cols-1 gap-5 sm:mb-16 lg:grid-cols-12 lg:items-end lg:gap-10">
          <h2 className="public-heading text-[28px] font-semibold leading-[1.18] tracking-[-0.018em] text-[var(--ink-primary)] sm:text-[36px] xl:text-[40px] lg:col-span-6">
            What makes a strong reply?
          </h2>
          <p className="public-prose text-[16px] leading-[1.65] text-[var(--ink-secondary)] max-w-[44ch] lg:col-span-6 lg:col-start-7">
            Drag or choose a score to compare replies and see Jev’s feedback.
          </p>
        </div>

        <div>
          <MagneticSlider
            value={selectedScore}
            stops={SLIDER_STOPS}
            onChange={setSelectedScore}
            ariaLabel="Select Jev rubric score from 1 to 5"
            liveUpdate
            className="rubric-slider"
          />

          <div className="relative mt-3 grid grid-cols-5 border-b border-[var(--border-subtle)] pb-6">
            <span aria-hidden="true" className="rubric-stop-indicator" />
            {RUBRIC_TIERS.map((tier) => (
              <button
                key={tier.score}
                type="button"
                aria-pressed={tier.score === selectedScore}
                aria-label={`${tier.score} of 5, ${tier.title}`}
                onClick={() => setSelectedScore(tier.score)}
                className="rubric-stop-btn public-focus relative z-1 min-h-11 min-w-0 cursor-pointer rounded-lg px-1 py-2 text-center text-sm font-medium tabular-nums text-[var(--ink-muted)] transition-colors duration-(--duration-quick) hover:text-[var(--ink-primary)] aria-pressed:font-semibold aria-pressed:text-[var(--ink-primary)]"
              >
                <span className="rubric-stop-num transition-colors duration-(--duration-quick)">
                  {tier.score}
                </span>
                <span className="mt-1 hidden text-[0.8125rem] sm:block">
                  {tier.title}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div
          role="status"
          className="grid grid-cols-1 items-start gap-10 pt-10 sm:pt-14 lg:grid-cols-12 lg:gap-10"
        >
          <div className="flex items-center gap-5 lg:col-span-5">
            <div className="rubric-score-halo relative shrink-0">
              <SampleScore score={selectedScore} ringClassName="rubric-ring" />
            </div>
            <div className="sample-slides rubric-slides min-w-0 items-center">
              {RUBRIC_TIERS.map((tier) => (
                <div key={tier.score} inert={tier.score !== selectedScore}>
                  <h3 className="text-xl font-semibold tracking-[-0.015em] leading-[1.3] text-[var(--ink-primary)]">
                    {tier.title}
                  </h3>
                  <p className="mt-2 text-[15px] leading-[1.6] text-[var(--ink-secondary)]">
                    {tier.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="sample-slides rubric-slides items-start lg:col-span-6 lg:col-start-7">
            {RUBRIC_TIERS.map((tier) => (
              <div key={tier.score} inert={tier.score !== selectedScore}>
                <blockquote className="rubric-quote text-xl font-medium leading-[1.45] tracking-[-0.01em] text-[var(--ink-primary)] sm:text-[22px]">
                  {tier.exampleRepLine}
                </blockquote>
                <p className="mt-5 ps-5 text-[15px] leading-[1.65] text-[var(--ink-secondary)]">
                  <span className="font-semibold text-[var(--ink-primary)]">Jev’s feedback</span>
                  <span className="mt-1 block">{tier.coachingNote}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

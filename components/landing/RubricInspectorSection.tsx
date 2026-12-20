"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { SubtleGridPattern } from "@/components/public/SubtleGridPattern";
import { ScoreRing, SubtleNumber } from "@/components/public/transitions";

const replies = [
  {
    letter: "A",
    text: "Absolutely. We support single-team pilots.",
    reaction: "Great. How would we get started?",
    score: 3,
    evaluation: "Clear answer, no plan yet",
    feedback: "You answered the question. Ask which team they’d like to start with.",
  },
  {
    letter: "B",
    text: "Let’s start with one team. Could we review a pilot plan together on Friday?",
    reaction: "Friday works. I’ll bring our team lead.",
    score: 5,
    evaluation: "Pilot review booked",
    feedback: "You reduced the risk and gave the buyer a specific next step they could agree to.",
  },
  {
    letter: "C",
    text: "Of course. Let me know whenever you’re ready to proceed.",
    reaction: "Okay, I’ll get back to you.",
    score: 2,
    evaluation: "Timing left open",
    feedback: "You left the planning to the buyer. Offer to map out a one-team pilot together.",
  },
] as const;

type Reply = (typeof replies)[number];

function ChallengeIntro() {
  return (
    <div className="relative flex flex-col items-center justify-center gap-3 bg-[radial-gradient(ellipse_at_50%_32%,var(--accent-surface-wash),var(--accent-surface-subtle)_56%,var(--surface-subtle))] px-6 py-8">
      <SubtleGridPattern />
      <svg aria-hidden="true" viewBox="0 0 300 150" className="relative w-full max-w-[300px]" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 103C53 160 123 108 85 89C51 72 59 165 143 101" stroke="var(--accent-solid)" strokeDasharray="5 7" strokeWidth="2.5" />
        <g stroke="var(--surface-ink)" strokeWidth="2.8">
          <path d="M107 58 228 19 190 125 165 99 138 116 137 76Z" fill="var(--surface-ink)" transform="translate(1 5)" />
          <path d="M107 58 228 19 190 125 165 99 138 116 137 76Z" fill="var(--accent-text-on-ink)" />
          <path d="M107 58 228 19 137 76Z" fill="var(--surface-canvas)" />
          <path d="M138 116 148 83 228 19 137 76Z" fill="var(--accent-indicator)" />
          <path d="M138 116 148 83 165 99Z" fill="var(--surface-ink)" />
        </g>
        <path d="m242 37 16-4m-21 16 24 5m-31 5 11 9" stroke="var(--accent-indicator)" strokeWidth="4" />
      </svg>
      <h3 className="relative text-2xl font-semibold tracking-tight sm:text-[28px]">Can you score 5/5?</h3>
      <p className="relative max-w-[32ch] text-balance text-[15px] leading-relaxed text-[var(--ink-secondary)]">
        Pick a reply to see how the buyer responds and how Jev scores it.
      </p>
    </div>
  );
}

function CoachingPanel({ choice }: { choice: Reply | null }) {
  return (
    <div className="sample-slides overflow-clip rounded-3xl bg-[var(--surface-subtle)] text-center">
      <div inert={!!choice} className="grid">
        <ChallengeIntro />
      </div>
      <div inert={!choice} className="flex flex-col items-center justify-center gap-6 p-6 sm:p-8">
        <div aria-hidden="true" className="flex">
          <ScoreRing
            score={choice?.score ?? 0}
            size={128}
            strokeWidth={7}
            className="text-[var(--accent-indicator)] motion-reduce:[&_circle]:transition-none!"
            trackClassName="text-[var(--ink-muted)]"
          >
            <span dir="ltr" className="flex items-baseline gap-1 text-[var(--ink-muted)]">
              {choice && <SubtleNumber value={choice.score} className="text-5xl font-semibold text-[var(--ink-primary)]" />}
              <span className="text-xl">/5</span>
            </span>
          </ScoreRing>
        </div>

        <div className="sample-slides w-full max-w-sm items-center text-balance">
          {replies.map((reply) => (
            <div key={reply.letter} inert={choice !== reply}>
              <p className="mb-1 text-sm text-[var(--ink-muted)]">Jev’s coaching</p>
              <h3 className="text-[22px] font-semibold leading-tight tracking-tight">{reply.evaluation}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[var(--ink-secondary)]">{reply.feedback}</p>
              <blockquote className="mt-5 border-t border-[var(--border-default)] pt-5 text-base font-medium">
                <span className="mb-1 block text-sm font-normal text-[var(--ink-muted)]">Buyer’s reply</span>
                “{reply.reaction}”
              </blockquote>
            </div>
          ))}
        </div>
      </div>
      <span role="status" className="sr-only">
        {choice && `Jev’s score is ${choice.score} out of 5. ${choice.evaluation}. ${choice.feedback} The buyer replied, “${choice.reaction}”`}
      </span>
    </div>
  );
}

export function RubricInspectorSection() {
  const [choice, setChoice] = useState<Reply | null>(null);

  return (
    <section
      aria-labelledby="challenge-heading"
      className="mx-auto grid max-w-[1200px] grid-cols-1 gap-6 border-t border-[var(--border-subtle)] px-5 py-16 sm:px-8 sm:py-20 md:grid-cols-[1.25fr_1fr] md:gap-10 lg:grid-cols-[7fr_5fr] lg:gap-16 lg:py-24"
    >
      <div className="self-center">
        <h2 id="challenge-heading" className="public-heading text-[30px] font-semibold leading-[1.12] tracking-[-0.035em] sm:text-[38px] xl:text-[44px]">
          What would you say?
        </h2>
        <blockquote id="challenge-objection" className="my-6 text-pretty text-lg leading-snug text-[var(--ink-secondary)] sm:my-8 sm:text-[21px]">
          <span className="sr-only">The buyer asks </span>
          “Rolling this out to our entire company feels risky. Can we start with just one team?”
        </blockquote>
        <div role="group" aria-labelledby="challenge-heading" aria-describedby="challenge-objection" className="grid gap-3">
          {replies.map((reply) => (
            <button
              key={reply.letter}
              type="button"
              aria-pressed={choice === reply}
              onClick={() => setChoice(reply)}
              className="group public-focus surface-card-interactive flex cursor-pointer items-center gap-3 rounded-2xl bg-white p-4 text-start text-[15px] leading-normal aria-pressed:border-[var(--accent-indicator)]! motion-reduce:transition-none! sm:gap-4 sm:text-base"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--surface-subtle)] text-sm font-semibold text-[var(--ink-secondary)] group-aria-pressed:bg-[var(--accent-solid)] group-aria-pressed:text-[var(--accent-on-solid)]">
                {reply.letter}
              </span>
              <span className="flex-1">{reply.text}</span>
              <Check aria-hidden size={20} strokeWidth={2.5} className="shrink-0 text-[var(--accent-text)] opacity-0 group-aria-pressed:opacity-100" />
            </button>
          ))}
        </div>
      </div>
      <CoachingPanel choice={choice} />
    </section>
  );
}

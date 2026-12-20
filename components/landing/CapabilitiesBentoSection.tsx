"use client";

import { useRef, useState } from "react";
import { useInView } from "motion/react";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { SegmentedControl } from "@/components/public/SegmentedControl";
import {
  AvatarHoverGroup,
  LearnMoreChevron,
} from "@/components/public/transitions";
import { SampleScore } from "./SampleScore";
import "./team-examples.css";

const EXAMPLES = [
  {
    value: "rollout",
    label: "Rollout",
    objection: "We go live in June. Can you get us ready by then?",
    reply: "Yes, if we start in May. What needs to be ready on day one?",
    score: 4,
    feedback: "You confirmed the deadline. Ask who owns the rollout.",
  },
  {
    value: "budget",
    label: "Budget",
    objection: "Our budget is frozen. Can we pick this up next quarter?",
    reply: "Of course. Just let me know when you’re ready.",
    score: 2,
    feedback: "You agreed to wait. Set a date to reconnect.",
  },
] as const;

const TEAM_REPS = [
  { initials: "AM", name: "Ananya Mehta", focus: "Security review", scores: [2, 3, 2, 4, 3, 4, 5] },
  { initials: "KR", name: "Kieran Ross", focus: "Pricing pushback", scores: [3, 2, 3, 4, 3, 5, 4] },
  { initials: "JL", name: "Jordan Lin", focus: "Budget freeze", scores: [2, 1, 3, 2, 4, 3, 4] },
  { initials: "SR", name: "Sofia Reyes", focus: "Switching vendors", scores: [2, 3, 4, 3, 4, 4, 5] },
  { initials: "TD", name: "Theo Daniels", focus: "First call", scores: [1, 2, 3, 2, 3, 4, 3] },
];

function PracticeExample() {
  const exchangeRef = useRef<HTMLDivElement>(null);
  const revealed = useInView(exchangeRef, { once: true });
  const [topic, setTopic] = useState<(typeof EXAMPLES)[number]["value"]>("rollout");
  const example = EXAMPLES.find((item) => item.value === topic) ?? EXAMPLES[0];

  return (
    <div data-pitch-revealed={revealed} className="surface-card flex min-w-0 flex-col rounded-3xl bg-white p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-semibold tracking-[-0.02em]">Practice your pitch</h3>
        <SegmentedControl
          options={EXAMPLES}
          value={topic}
          onChange={setTopic}
          ariaLabel="Sample buyer objection"
          className="practice-topics"
        />
      </div>
      <p className="public-prose mt-2 text-[15px] leading-relaxed text-[var(--ink-secondary)]">
        Turn your pricing and product details into buyer questions.
      </p>

      <div ref={exchangeRef} className="sample-slides my-6 flex-1 items-center text-[15px] leading-[1.5]">
        {EXAMPLES.map((item) => (
          <div key={item.value} inert={item.value !== topic} className="flex flex-col gap-3">
            <p className="max-w-[90%] self-start rounded-2xl rounded-ss-sm bg-[var(--surface-subtle)] px-4 py-3">
              <span className="sr-only">Buyer </span>{item.objection}
            </p>
            <p className="max-w-[90%] self-end rounded-2xl rounded-se-sm bg-[var(--surface-ink)] px-4 py-3 text-[var(--surface-canvas)]">
              <span className="sr-only">Your reply </span>{item.reply}
            </p>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-4 border-t border-[var(--border-subtle)] pt-5" role="status">
        <div className="shrink-0">
          <SampleScore score={example.score} compact />
        </div>
        <div className="min-w-0">
          <h4 className="font-semibold">Jev’s feedback</h4>
          <div className="sample-slides mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {EXAMPLES.map((item) => (
              <p key={item.value} inert={item.value !== topic}>{item.feedback}</p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function TeamExample() {
  const chartRef = useRef<HTMLElement>(null);
  const revealed = useInView(chartRef, { once: true });
  const [selectedRep, setSelectedRep] = useState(0);

  return (
    <div className="surface-card flex min-w-0 flex-col rounded-3xl bg-[var(--surface-subtle)] p-5 sm:p-8">
      <h3 className="text-xl font-semibold tracking-[-0.02em] sm:leading-10">Coach your team</h3>
      <p className="public-prose mt-2 text-[15px] leading-relaxed text-[var(--ink-secondary)]">
        Follow each rep’s practice and export transcripts for review.
      </p>

      <div className="surface-card mt-6 flex flex-1 flex-col rounded-2xl bg-white p-4 sm:p-6">
        <AvatarHoverGroup
          className="[&_.t-avatar]:size-10"
          items={TEAM_REPS.map((rep, index) => ({
            id: rep.initials,
            initials: rep.initials,
            label: rep.name,
            active: index === selectedRep,
            onSelect: () => setSelectedRep(index),
          }))}
        />
        <div className="sample-slides mt-4 flex-1" role="status">
          {TEAM_REPS.map((rep, index) => (
            <div key={rep.initials} inert={index !== selectedRep} className="flex flex-col">
              <p className="text-lg font-semibold tracking-[-0.015em]">{rep.name}</p>
              <p className="mt-0.5 text-sm text-[var(--ink-muted)]">{rep.focus}</p>
              <figure ref={index === 0 ? chartRef : undefined} data-chart-revealed={index === 0 && revealed} className="mt-5 flex flex-1 flex-col">
                <div
                  role="img"
                  aria-label={`Seven replies scored ${rep.scores.join(", ")} out of five`}
                  className="grid min-h-20 flex-1 grid-cols-7 grid-rows-5 gap-x-2 border-b border-[var(--border-default)] px-1 sm:gap-x-4"
                >
                  {rep.scores.map((score, turn) => (
                    <span
                      key={turn}
                      style={{
                        gridColumn: turn + 1,
                        gridRow: `span ${score} / -1`,
                        animationDelay: `calc(var(--duration-micro) * ${turn})`,
                      }}
                      className="rounded-t-md bg-[var(--surface-muted)] last:bg-[var(--accent-indicator)]"
                    />
                  ))}
                </div>
                <figcaption className="mt-3 text-[13px] text-[var(--ink-muted)]">
                  Sample scores for the last 7 replies
                </figcaption>
              </figure>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CapabilitiesBentoSection() {
  return (
    <section className="mx-auto max-w-[1200px] border-t border-[var(--border-subtle)] px-5 py-16 sm:px-8 sm:py-20 lg:py-24">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-5 sm:mb-10">
        <h2 className="public-heading text-[30px] font-semibold leading-[1.12] tracking-[-0.035em] sm:text-[38px] xl:text-[44px]">
          One place to practice as a team.
        </h2>
        <div className="space-y-1 text-sm text-[var(--ink-secondary)]">
          <p className="flex items-center gap-2">
            <LockKeyhole size={15} className="shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
            Your playbooks stay private.
          </p>
          <Link
            href="/security"
            className="t-learn public-focus inline-flex items-center gap-1 font-medium text-[var(--ink-primary)] underline decoration-[var(--border-default)] underline-offset-4 hover:decoration-current"
          >
            <span>How we protect your data</span>
            <LearnMoreChevron />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[7fr_5fr]">
        <PracticeExample />
        <TeamExample />
      </div>
    </section>
  );
}

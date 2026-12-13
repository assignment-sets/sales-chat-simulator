"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { SegmentedControl } from "@/components/public/SegmentedControl";
import {
  AvatarHoverGroup,
  LearnMoreChevron,
} from "@/components/public/transitions";
import { SampleScore } from "./SampleScore";

const EXAMPLES = [
  {
    value: "rollout",
    label: "Rollout",
    objection: "“We go live in June. Can you get us ready by then?”",
    score: 4,
    feedback: "You confirmed the deadline. Ask who owns the rollout.",
  },
  {
    value: "budget",
    label: "Budget",
    objection: "“Our budget is frozen. Can we pick this up next quarter?”",
    score: 2,
    feedback: "You agreed to wait. Set a date to reconnect.",
  },
] as const;

const TEAM_REPS = [
  { initials: "AM", name: "Ananya Mehta", focus: "Security review" },
  { initials: "KR", name: "Kieran Ross", focus: "Pricing pushback" },
  { initials: "JL", name: "Jordan Lin", focus: "Budget freeze" },
  { initials: "SR", name: "Sofia Reyes", focus: "Switching vendors" },
  { initials: "TD", name: "Theo Daniels", focus: "First call" },
];

function PracticeRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 items-start gap-6 border-b border-[var(--border-subtle)] py-8 sm:grid-cols-12 sm:gap-10 sm:py-10">
      <div className="sm:col-span-5">
        <h3 className="text-lg font-semibold leading-[1.3] tracking-[-0.012em] text-[var(--ink-primary)]">
          {title}
        </h3>
        <p className="mt-2 text-[15px] leading-[1.65] text-[var(--ink-secondary)]">
          {description}
        </p>
      </div>
      <div className="min-w-0 sm:col-span-7">{children}</div>
    </div>
  );
}

export function CapabilitiesBentoSection() {
  const [topic, setTopic] = useState<(typeof EXAMPLES)[number]["value"]>("rollout");
  const [selectedRep, setSelectedRep] = useState(0);
  const example = EXAMPLES.find((item) => item.value === topic) ?? EXAMPLES[0];

  return (
    <section className="mx-auto max-w-[1200px] border-t border-[var(--border-subtle)] px-5 py-24 sm:px-8 sm:py-32 lg:py-40">
      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-14">
        <div className="space-y-6 lg:sticky lg:top-28 lg:col-span-4">
          <h2 className="public-heading text-[28px] font-semibold leading-[1.18] tracking-[-0.018em] text-[var(--ink-primary)] sm:text-[36px] xl:text-[40px]">
            One place to practice as a team.
          </h2>

          <div className="space-y-2.5 text-sm leading-[1.6] text-[var(--ink-secondary)]">
            <p className="flex items-center gap-2">
              <LockKeyhole size={15} className="shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
              <span>Your playbooks stay private.</span>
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

        <div className="border-t border-[var(--border-subtle)] lg:col-span-8">
          <PracticeRow
            title="Practice your pitch"
            description="Turn your pricing and product details into buyer questions."
          >
            <div className="flex flex-col items-start gap-4">
              <SegmentedControl
                options={EXAMPLES}
                value={topic}
                onChange={setTopic}
                ariaLabel="Sample buyer objection"
                size="sm"
                className="practice-topics"
              />
              <div className="sample-slides w-full">
                {EXAMPLES.map((item) => (
                  <blockquote
                    key={item.value}
                    inert={item.value !== topic}
                    className="practice-quote text-base font-medium leading-[1.5] text-[var(--ink-primary)]"
                  >
                    {item.objection}
                  </blockquote>
                ))}
              </div>
            </div>
          </PracticeRow>

          <PracticeRow
            title="Get feedback on each reply"
            description="See how Jev scored your answer and what to ask next."
          >
            <div className="flex w-full items-center gap-4 sm:gap-5">
              <div className="shrink-0">
                <SampleScore score={example.score} compact />
              </div>
              <div className="sample-slides min-w-0 flex-1" role="status">
                {EXAMPLES.map((item) => (
                  <p
                    key={item.value}
                    inert={item.value !== topic}
                    className="text-base leading-[1.55] text-[var(--ink-primary)]"
                  >
                    {item.feedback}
                  </p>
                ))}
              </div>
            </div>
          </PracticeRow>

          <PracticeRow
            title="Coach your team"
            description="Follow each rep’s practice and export transcripts for review."
          >
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-5">
              <AvatarHoverGroup
                items={TEAM_REPS.map((rep, index) => ({
                  id: rep.initials,
                  initials: rep.initials,
                  label: rep.name,
                  active: index === selectedRep,
                  onSelect: () => setSelectedRep(index),
                }))}
              />
              <div className="sample-slides min-w-0 flex-1" role="status">
                {TEAM_REPS.map((rep, index) => (
                  <div key={rep.initials} inert={index !== selectedRep}>
                    <p className="text-base font-semibold text-[var(--ink-primary)]">
                      {rep.name}
                    </p>
                    <p className="mt-0.5 text-sm text-[var(--ink-muted)]">{rep.focus}</p>
                  </div>
                ))}
              </div>
            </div>
          </PracticeRow>
        </div>
      </div>
    </section>
  );
}

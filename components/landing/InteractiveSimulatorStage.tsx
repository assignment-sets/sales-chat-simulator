"use client";

import { useState } from "react";
import { SegmentedControl } from "@/components/public/SegmentedControl";
import { TiltCard } from "@/components/public/transitions";
import { BriefcaseBusiness, ShieldCheck, Wallet } from "lucide-react";
import { SampleScore } from "./SampleScore";

const SCENARIO_OPTIONS = [
  {
    value: "security",
    label: "Security review",
    shortLabel: "Security",
    icon: <ShieldCheck size={16} aria-hidden="true" />,
  },
  {
    value: "budget",
    label: "Budget freeze",
    shortLabel: "Budget",
    icon: <Wallet size={16} aria-hidden="true" />,
  },
  {
    value: "incumbent",
    label: "Incumbent vendor",
    shortLabel: "Vendor",
    icon: <BriefcaseBusiness size={16} aria-hidden="true" />,
  },
] as const;

type ScenarioId = (typeof SCENARIO_OPTIONS)[number]["value"];

const SCENARIOS = {
  security: {
    buyer: "Marcus Vance",
    initials: "MV",
    role: "VP of Engineering",
    objection: "Our security team needs to sign off before we can start a trial.",
    reply: "I’ll send our security brief today. Can we review it with your security lead on Friday?",
    followUp: "Friday works. I’ll bring her along.",
    score: 5,
    outcome: "Security review booked",
    note: "You brought the decision-maker in and agreed on a date.",
  },
  budget: {
    buyer: "Elena Rostova",
    initials: "ER",
    role: "Head of Revenue Operations",
    objection: "Finance froze our software budget. We can’t buy anything until next quarter.",
    reply: "I understand. I’ll send you our pricing sheet. Feel free to reach out when the budget opens up again.",
    followUp: "Thanks. I’ll keep it on file.",
    score: 2,
    outcome: "Deal stalled",
    note: "Ask when finance meets and book a check-in before then.",
  },
  incumbent: {
    buyer: "David Chen",
    initials: "DC",
    role: "Director of Sales Enablement",
    objection: "We already have a coaching platform. I can’t ask the team to switch again.",
    reply: "Keep your current tool. Which objections do your reps wish they could practice more?",
    followUp: "Price increases. Renewals have been tough this year.",
    score: 4,
    outcome: "New opportunity uncovered",
    note: "Offer to run a practice session on renewal pricing.",
  },
};

type Scenario = (typeof SCENARIOS)[ScenarioId];

function Exchange({ scenario }: { scenario: Scenario }) {
  return (
    <div className="flex h-full flex-col justify-between gap-4 text-sm leading-[1.5] sm:text-[0.9375rem]">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--surface-muted)] text-xs font-semibold"
        >
          {scenario.initials}
        </span>
        <div>
          <p className="font-semibold">{scenario.buyer}</p>
          <p className="text-[0.8125rem] text-[var(--ink-muted)]">{scenario.role}</p>
        </div>
      </div>
      <p className="max-w-[86%] self-start rounded-2xl rounded-ss-sm bg-[var(--surface-subtle)] px-4 py-3">
        {scenario.objection}
      </p>
      <p className="max-w-[86%] self-end rounded-2xl rounded-se-sm bg-[var(--surface-ink)] px-4 py-3 text-[var(--surface-canvas)]">
        <span className="sr-only">You said </span>
        {scenario.reply}
      </p>
      <p className="max-w-[86%] self-start rounded-2xl rounded-ss-sm bg-[var(--surface-subtle)] px-4 py-3">
        <span className="sr-only">{scenario.buyer} replied </span>
        {scenario.followUp}
      </p>
    </div>
  );
}

export function InteractiveSimulatorStage() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>("security");
  const { score } = SCENARIOS[scenarioId];

  return (
    <TiltCard
      maxTilt={7}
      className="hero-stage-card"
      cardClassName="hero-stage-surface rounded-3xl bg-[var(--surface-canvas)] text-[var(--ink-primary)]"
    >
      <div className="px-3 pt-3 sm:px-5 sm:pt-5">
        <SegmentedControl
          options={SCENARIO_OPTIONS}
          value={scenarioId}
          onChange={setScenarioId}
          ariaLabel="Sample conversations"
          className="sample-tabs"
          fullWidth
        />
      </div>

      <div className="sample-slides p-4 sm:p-6">
        {SCENARIO_OPTIONS.map(({ value }) => (
          <div key={value} inert={value !== scenarioId}>
            <Exchange scenario={SCENARIOS[value]} />
          </div>
        ))}
      </div>

      <div
        role="status"
        className="flex items-center gap-4 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 sm:gap-5 sm:px-6 sm:py-5"
      >
        <SampleScore score={score} />
        <div className="sample-slides min-w-0 items-center">
          {SCENARIO_OPTIONS.map(({ value }) => (
            <div key={value} inert={value !== scenarioId}>
              <p className="font-semibold">{SCENARIOS[value].outcome}</p>
              <p className="mt-1 text-sm leading-[1.5] text-[var(--ink-secondary)]">
                <span className="sr-only">Jev’s feedback. </span>
                {SCENARIOS[value].note}
              </p>
            </div>
          ))}
        </div>
      </div>
    </TiltCard>
  );
}

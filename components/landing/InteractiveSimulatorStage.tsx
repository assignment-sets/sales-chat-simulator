"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useInView } from "motion/react";
import { BriefcaseBusiness, Pause, Play, RefreshCw, ShieldCheck, Undo2, Wallet } from "lucide-react";
import { SegmentedControl } from "@/components/public/SegmentedControl";
import { Loader } from "@/components/ui/Loader";
import { SampleScore } from "./SampleScore";
import "./scenario.css";

const ROTATION_MS = 15000;
const TYPING = 2000;
const REPLY = 3000;
const FOLLOW_UP = 4100;
const SCORE = 5000;
const REWRITE = 7500;
const NEW_FOLLOW_UP = 9000;
const NEW_SCORE = 10200;
const STEPS = [TYPING, REPLY, FOLLOW_UP, SCORE, REWRITE, NEW_FOLLOW_UP, NEW_SCORE];

const SCENARIO_OPTIONS = [
  { value: "budget", label: "Budget freeze", shortLabel: "Budget", icon: <Wallet size={16} aria-hidden /> },
  { value: "security", label: "Security review", shortLabel: "Security", icon: <ShieldCheck size={16} aria-hidden /> },
  { value: "incumbent", label: "Incumbent vendor", shortLabel: "Vendor", icon: <BriefcaseBusiness size={16} aria-hidden /> },
] as const;

type ScenarioId = (typeof SCENARIO_OPTIONS)[number]["value"];

const SCENARIOS = {
  budget: {
    goal: "Can you agree on a date to reconnect before the budget meeting?",
    buyer: "Elena Rostova",
    role: "Head of Revenue Operations",
    objection: "Our budget is frozen. Can we revisit this next quarter?",
    original: {
      reply: "Of course. I’ll send over our pricing and check back next quarter.",
      followUp: "Thanks, I’ll keep an eye out.",
      score: 2,
      outcome: "Missed opportunity",
      phrase: "check back next quarter",
      note: "You left the timing open. Ask when finance meets and agree on a date to reconnect.",
    },
    stronger: {
      reply: "When does finance meet? Could we review the numbers together next Tuesday?",
      followUp: "Tuesday works. Finance meets on Thursday.",
      score: 5,
      outcome: "Next step booked",
      phrase: "together next Tuesday",
      note: "You set a date to help your buyer prepare for the budget meeting.",
    },
  },
  security: {
    goal: "Can you bring the security lead into the conversation?",
    buyer: "Marcus Vance",
    role: "VP of Engineering",
    objection: "Our security team needs to sign off before we start a trial.",
    original: {
      reply: "I’ll send our security brief today. Let me know if they have questions.",
      followUp: "Sure, I’ll pass it along.",
      score: 3,
      outcome: "Review still pending",
      phrase: "Let me know",
      note: "You offered useful material. Invite the security lead to review it with you.",
    },
    stronger: {
      reply: "I’ll send our security brief today. Can we review it with your security lead on Friday?",
      followUp: "Friday works. I’ll bring her along.",
      score: 5,
      outcome: "Review booked",
      phrase: "with your security lead",
      note: "You brought the decision-maker into the conversation and agreed on a date.",
    },
  },
  incumbent: {
    goal: "Can you uncover what the current platform is missing?",
    buyer: "David Chen",
    role: "Director of Sales Enablement",
    objection: "We already have a coaching platform. I can’t ask the team to switch again.",
    original: {
      reply: "We have more features. Could I show you a demo?",
      followUp: "We’re happy with what we have.",
      score: 2,
      outcome: "Buyer unconvinced",
      phrase: "more features",
      note: "You pitched before you knew what mattered. Ask where the current tool falls short.",
    },
    stronger: {
      reply: "Keep your current tool. Which objections do your reps wish they could practice more?",
      followUp: "Price increases. Renewals have been tough.",
      score: 4,
      outcome: "New need uncovered",
      phrase: "Which objections",
      note: "You uncovered a real gap. Offer a practice session on renewal pricing.",
    },
  },
};

// Original illustrations for the three fictional buyers.
function BuyerPortrait({ id }: { id: ScenarioId }) {
  const longHair = id === "budget";
  const glasses = id === "incumbent";
  const skin = id === "security" ? "#ad6849" : "#efb495";
  return (
    <svg width="42" height="42" viewBox="0 0 48 48" aria-hidden className="shrink-0 rounded-full bg-[var(--accent-surface-wash)]">
      <g fill="#28201e">
        {longHair && <path d="M7 39Q11 34 9 20C7-2 40-2 39 20Q39 34 42 39Z" />}
        <path d="M3 50Q5 36 24 35Q43 36 45 50" />
        <path fill={skin} d="M19 29H29V36L24 43L19 36Z" />
        <path fill="#753c29" opacity=".4" d="M19 29H29V33L19 36Z" />
        <path fill={skin} d="M13 18C8 16 10 24 14 24Q16 33 24 33T34 24C39 23 39 16 35 18V11H13Z" />
        <path d={longHair ? "M12 20Q19 18 22 10Q29 18 36 18V9L23 5L12 10Z" : "M12 20Q6 3 20 5Q33 0 36 11L35 20L31 12Q21 16 16 13Z"} />
        <circle cx="19" cy="21" r="1.15" /><circle cx="29" cy="21" r="1.15" />
        {glasses && <path stroke="currentColor" fill="none" d="M15 19h8q0 7-4 6t-4-6M25 19h8q0 7-4 6t-4-6M23 20h2" />}
        <path d="M21 27Q24 30 27 27" fill="none" stroke="#743724" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function InteractiveSimulatorStage() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>("budget");
  const [step, setStep] = useState(0);
  const elapsed = useRef(0);
  const stronger = step >= REWRITE;
  const frameRef = useRef<HTMLDivElement>(null);
  const inView = useInView(frameRef);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [reduced, setReduced] = useState(false);
  const scored = step >= (stronger ? NEW_SCORE : SCORE);
  // A pointer resting on the demo should never strand an unfinished exchange.
  const running = playing && inView && visible && !(hovered && scored);
  const complete = !playing || reduced;
  const showScore = complete || scored;
  const showFollowUp = complete || step >= (stronger ? NEW_FOLLOW_UP : FOLLOW_UP);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const respectMotion = () => {
      setReduced(motion.matches);
      if (motion.matches) setPlaying(false);
    };
    const syncVisibility = () => setVisible(!document.hidden);
    respectMotion();
    syncVisibility();
    motion.addEventListener("change", respectMotion);
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      motion.removeEventListener("change", respectMotion);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const start = performance.now() - elapsed.current;
    const timers = STEPS.filter((at) => at > elapsed.current).map((at) =>
      window.setTimeout(() => setStep(at), at - elapsed.current)
    );
    let finished = false;
    timers.push(window.setTimeout(() => {
      finished = true;
      const index = SCENARIO_OPTIONS.findIndex(({ value }) => value === scenarioId);
      setScenarioId(SCENARIO_OPTIONS[(index + 1) % SCENARIO_OPTIONS.length].value);
      setStep(0);
    }, ROTATION_MS - elapsed.current));
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      elapsed.current = finished ? 0 : performance.now() - start;
    };
  }, [running, scenarioId]);

  const current = SCENARIOS[scenarioId];
  const answer = stronger ? current.stronger : current.original;

  // Keep every example in the same grid cell so the tallest sets the frame.
  const examples = SCENARIO_OPTIONS.flatMap(({ value }) => {
    const scenario = SCENARIOS[value];
    return [scenario.original, scenario.stronger].map((reply) => ({
      value, scenario, reply, active: reply === answer,
    }));
  });

  return (
    <div
      ref={frameRef}
      className="practice-frame relative mx-auto"
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={(event) => {
        if (event.target.matches(":focus-visible")) setPlaying(false);
      }}
    >
      <div className="practice-demo">
        <div
          className="flex items-center justify-center gap-2 border-b border-[var(--border-subtle)] p-3 sm:gap-3"
          data-rotating={playing}
          data-running={running}
          style={{ "--scenario-duration": `${ROTATION_MS}ms` } as CSSProperties}
        >
          <SegmentedControl
            options={SCENARIO_OPTIONS}
            value={scenarioId}
            onChange={(id) => {
              setPlaying(false);
              if (id !== scenarioId) {
                setScenarioId(id);
                setStep(0);
              }
            }}
            ariaLabel="Sample conversations"
            className="sample-tabs"
          />
          <button
            type="button"
            aria-label={playing ? "Pause scenario rotation" : "Play scenarios"}
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-[var(--ink-muted)] transition-colors duration-(--duration-quick) hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] motion-reduce:transition-none"
            onClick={() => {
              setPlaying(!playing);
              // Explicit play starts immediately, even with the pointer on this control.
              if (!playing) {
                elapsed.current = 0;
                setStep(0);
                setHovered(false);
              }
            }}
          >
            {playing ? <Pause size={16} fill="currentColor" aria-hidden /> : <Play size={16} fill="currentColor" aria-hidden />}
          </button>
        </div>
        <div className="grid md:grid-cols-[1.6fr_1fr]">
          <div className="sample-slides practice-exchange">
            {examples.map(({ value, scenario, reply, active }) => (
              <div key={reply.reply} inert={!active} className="flex flex-col items-start gap-3">
                <div className="mb-1 flex items-center gap-3">
                  <BuyerPortrait id={value} />
                  <div>
                    <p className="text-base font-semibold">{scenario.buyer}</p>
                    <p className="text-[13px] text-[var(--ink-muted)]">{scenario.role}</p>
                  </div>
                </div>
                <p>{scenario.objection}</p>
                <div className="practice-reply relative" data-pending={!complete && step < REPLY}>
                  {active && running && !complete && step === TYPING && (
                    <div className="scenario-typing absolute end-0 top-0 flex items-center gap-2 rounded-2xl bg-[var(--surface-subtle)] px-4 py-2 text-sm text-[var(--ink-secondary)]" aria-hidden>
                      <Loader size="sm" decorative /> Typing
                    </div>
                  )}
                  <span className="sr-only">You said </span>{reply.reply}
                </div>
                <p data-pending={!showFollowUp}><span className="sr-only">{scenario.buyer} replied </span>{reply.followUp}</p>
              </div>
            ))}
          </div>
          <div className="practice-coach flex flex-col justify-center gap-5">
            <div className="flex items-center gap-4" data-scoring={!showScore}>
              <SampleScore score={showScore || !visible ? answer.score : stronger ? current.original.score : 0} />
              <div>
                <p className="text-sm text-[var(--ink-muted)]">Jev’s coaching</p>
                <div className="sample-slides text-xl font-semibold tracking-tight">
                  <p className="scenario-preview" inert={showScore}>{stronger ? "Stronger reply" : "First reply"}</p>
                  {examples.map(({ reply, active }) => (
                    <h2 key={reply.outcome} data-pending={!showScore} inert={!active}>{reply.outcome}</h2>
                  ))}
                </div>
              </div>
            </div>
            <div className="sample-slides">
              <p className="scenario-preview text-[var(--ink-secondary)]" inert={showScore}>{current.goal}</p>
              {examples.map(({ reply, active }) => (
                <div key={reply.phrase} data-pending={!showScore} inert={!active}>
                  <blockquote className="mb-2 font-semibold"><mark>“{reply.phrase}”</mark></blockquote>
                  <p className="text-[var(--ink-secondary)]">{reply.note}</p>
                </div>
              ))}
            </div>
            <button type="button" className="surface-card-interactive flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--surface-canvas)] text-sm font-semibold" onClick={() => {
              setPlaying(false);
              setStep(stronger ? SCORE : NEW_SCORE);
            }}>
              {stronger ? <Undo2 size={16} aria-hidden /> : <RefreshCw size={15} aria-hidden />}
              {stronger ? "Show original reply" : "Try a stronger reply"}
            </button>
            <span role="status" aria-live={playing ? "off" : "polite"} className="sr-only">{answer.reply} {current.buyer} replied {answer.followUp} Score {answer.score} of 5. {answer.note}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

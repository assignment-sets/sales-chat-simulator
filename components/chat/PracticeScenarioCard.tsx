"use client";

import React, { useState } from "react";
import { LearnMoreChevron, TextSwap } from "@/components/public/transitions";

export interface PracticeScenarioCardProps {
  index: string;
  shortcutKey: string;
  category: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{
    size?: number;
    strokeWidth?: number;
    absoluteStrokeWidth?: boolean;
    className?: string;
  }>;
  onSelect: () => void;
}

/**
 * Curated practice scenario launch card with planar hover lift, warm ambient
 * shadow, solid Brand Ember icon activation, `transitions.dev` in-place
 * `TextSwap` (`04-text-states-swap`), and spreading `LearnMoreChevron`
 * (`24-learn-more-hover`). Strictly 2D with zero layout shift.
 */
export function PracticeScenarioCard({
  index,
  shortcutKey,
  category,
  title,
  subtitle,
  icon: Icon,
  onSelect,
}: PracticeScenarioCardProps) {
  const [engaged, setEngaged] = useState(false);

  const restingLabel = "Launch scenario";
  const activeLabel = `Start drill · Press ${shortcutKey}`;

  return (
    <button
      type="button"
      onClick={onSelect}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setEngaged(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setEngaged(false);
      }}
      onFocus={() => setEngaged(true)}
      onBlur={() => setEngaged(false)}
      className="group t-learn w-full h-full flex flex-col justify-between gap-6 text-start min-w-0 p-5 sm:p-6 rounded-2xl bg-[var(--surface-canvas)] border border-transparent shadow-[var(--shadow-surface)] hover:-translate-y-[3px] hover:shadow-[0_0_0_1px_oklch(55.5%_0.158_44/0.22),0_14px_28px_-10px_oklch(15.5%_0.004_260/0.12),0_18px_32px_-18px_oklch(55.5%_0.158_44/0.18)] active:translate-y-0 active:scale-[0.985] transition-[transform,box-shadow,opacity] duration-(--duration-fast) ease-(--ease-smooth-out) motion-reduce:transition-none motion-reduce:hover:translate-y-0 cursor-pointer tap-highlight-none app-focus"
    >
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-[12px] tabular-nums text-[var(--ink-muted)] group-hover:text-[var(--accent-text)] transition-colors duration-(--duration-quick) ease-(--ease-out) shrink-0">
              {index}
            </span>
            <span className="text-[12px] font-medium text-[var(--ink-muted)] truncate">
              {category}
            </span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[var(--surface-subtle)] text-[var(--ink-secondary)] group-hover:bg-[var(--accent-solid)] group-hover:text-[var(--accent-on-solid)] group-hover:scale-105 transition-[background-color,color,transform] duration-(--duration-fast) ease-(--ease-smooth-out) motion-reduce:transition-none motion-reduce:group-hover:scale-100 flex items-center justify-center shrink-0">
            <Icon size={16} strokeWidth={1.75} absoluteStrokeWidth aria-hidden="true" />
          </div>
        </div>

        <h2 className="text-[15px] font-semibold leading-[1.3] tracking-[-0.01em] text-[var(--ink-primary)] text-balance">
          {title}
        </h2>
        <p className="mt-1.5 text-[13px] leading-[1.55] text-[var(--ink-secondary)] text-pretty">
          {subtitle}
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--ink-primary)]">
        <span className="inline-grid text-start">
          <span className="col-start-1 row-start-1 invisible" aria-hidden="true">
            {activeLabel}
          </span>
          <TextSwap
            text={engaged ? activeLabel : restingLabel}
            className="col-start-1 row-start-1 group-hover:text-[var(--accent-text)] transition-colors duration-(--duration-quick) ease-(--ease-out)"
          />
        </span>
        <LearnMoreChevron className="text-[var(--ink-muted)] group-hover:text-[var(--accent-text)] transition-colors duration-(--duration-quick) ease-(--ease-out)" />
      </div>
    </button>
  );
}

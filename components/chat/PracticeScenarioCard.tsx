import React from "react";
import { LearnMoreChevron } from "@/components/public/transitions";

export interface PracticeScenarioCardProps {
  index: string;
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
 * Curated practice scenario launch card with layered surface elevation,
 * optical icon stroke weight, and hover chevron animation.
 */
export function PracticeScenarioCard({
  index,
  category,
  title,
  subtitle,
  icon: Icon,
  onSelect,
}: PracticeScenarioCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="group t-learn w-full h-full flex flex-col justify-between gap-6 text-start min-w-0 p-5 sm:p-6 rounded-2xl bg-[var(--surface-canvas)] surface-card-interactive cursor-pointer [-webkit-tap-highlight-color:transparent] active:scale-[0.99] transition-[box-shadow,background-color,transform] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
    >
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-[12px] tabular-nums text-[var(--ink-muted)] shrink-0">
              {index}
            </span>
            <span className="text-[12px] font-medium text-[var(--ink-muted)] truncate">
              {category}
            </span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[var(--surface-subtle)] text-[var(--ink-secondary)] group-hover:bg-[var(--accent-surface-subtle)] group-hover:text-[var(--accent-text)] transition-colors duration-150 flex items-center justify-center shrink-0">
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
        <span>Launch scenario</span>
        <LearnMoreChevron className="text-[var(--ink-muted)] group-hover:text-[var(--accent-text)] transition-colors duration-150" />
      </div>
    </button>
  );
}

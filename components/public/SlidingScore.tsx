"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { NumberPopIn } from "@/components/public/transitions/NumberPopIn";
import { TextSwap } from "@/components/public/transitions/TextSwap";
import { SuccessCheckMark } from "@/components/public/transitions/SuccessCheckMark";
import { ScoreRing } from "@/components/public/transitions/ScoreRing";

export interface SlidingScoreProps {
  score: number;
  max?: number;
  label?: string;
  showSuccessCheck?: boolean;
  className?: string;
}

/**
 * Monochrome tabular score readout paired with a circular radial gauge (`ScoreRing`),
 * 3D digit pop-in, and optional completion check at top score.
 */
export function SlidingScore({
  score,
  max = 5,
  label,
  showSuccessCheck = false,
  className,
}: SlidingScoreProps) {
  const clamped = Math.max(0, Math.min(max, score));
  const isTopScore = clamped === max;

  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <ScoreRing score={clamped} max={max} size={22} strokeWidth={2.5} accentOnMax />

      <div className="inline-flex items-baseline gap-1 font-mono tabular-nums text-[13px] font-medium text-[var(--ink-primary)]">
        <NumberPopIn value={String(clamped)} />
        <span className="text-[var(--ink-muted)] font-normal">/ {max}</span>
      </div>

      {label && (
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-secondary)]">
          <TextSwap text={label} />
          {showSuccessCheck && isTopScore && (
            <SuccessCheckMark
              active={isTopScore}
              size={14}
              className="text-[var(--accent-text)]"
            />
          )}
        </span>
      )}
    </div>
  );
}

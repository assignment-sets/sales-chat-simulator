"use client";

import React, { useState } from "react";
import { DetailedFeedbackModal } from "@/components/chat/DetailedFeedbackModal";
import {
  LearnMoreChevron,
  ScoreRing,
  SubtleNumber,
} from "@/components/public/transitions";
import { hasFeature, PlanTier } from "@/lib/plans";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

export interface SimulationConclusionCardProps {
  chatId?: string;
  outcome: "deal_won" | "deal_lost" | string;
  score?: number | null;
  productName?: string;
  initialFeedback?: string | null;
  planTier?: PlanTier;
}

export function SimulationConclusionCard({
  chatId,
  outcome,
  score,
  productName,
  initialFeedback,
  planTier = "starter",
}: SimulationConclusionCardProps) {
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const isWon = outcome === "deal_won" || outcome === "WON";
  const displayScore = score ? Math.min(Math.max(score, 1), 5) : isWon ? 4 : 2;
  const canViewFeedback = hasFeature(planTier, "detailed_ai_feedback");

  const handleFeedbackButtonClick = () => {
    if (!canViewFeedback) {
      notify.info(
        "Detailed Coaching Breakdown is a Pro feature. View Plans & Pricing in the workspace menu."
      );
      return;
    }
    setIsFeedbackOpen(true);
  };

  return (
    <>
      <div className="w-full my-6 t-fade-in">
        <div className="max-w-xl mx-auto rounded-2xl bg-[var(--surface-canvas)] surface-elevated overflow-hidden">
          {/* Top Body: Precision Score Ring & Outcome Summary */}
          <div className="p-5 flex items-center gap-4">
            <ScoreRing
              score={displayScore}
              max={5}
              size={56}
              strokeWidth={3.5}
              accentOnMax={false}
              className={cn(
                "motion-reduce:[&_circle]:transition-none!",
                isWon
                  ? "text-[var(--accent-indicator)]"
                  : "text-[var(--ink-primary)]"
              )}
              trackClassName="text-[var(--ink-muted)]"
            >
              <span
                dir="ltr"
                className="text-sm font-semibold tabular-nums text-[var(--ink-primary)]"
              >
                <span className="sr-only">Evaluation score </span>
                <SubtleNumber value={displayScore} />
                <span className="text-[11px] font-normal text-[var(--ink-muted)]">
                  /5
                </span>
              </span>
            </ScoreRing>

            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold leading-[1.25] tracking-[-0.01em] text-[var(--ink-primary)] text-balance">
                {isWon ? "Deal Closed" : "Lead Lost"}
              </h3>
              <p className="text-[0.8125rem] leading-[1.5] text-[var(--ink-secondary)] mt-0.5 text-pretty">
                {isWon
                  ? "Prospect agreed to move forward with the purchase or pilot."
                  : "Prospect declined to proceed further with this offering."}
              </p>
            </div>
          </div>

          {/* Bottom Split Strip: Quiet Score Metadata & Primary Action */}
          <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-mono tabular-nums text-[var(--ink-muted)]">
              Evaluation Score{" "}
              <span aria-hidden="true" className="text-[var(--border-default)]">
                ·
              </span>{" "}
              <strong className="font-semibold text-[var(--ink-primary)]">
                {displayScore}
              </strong>
              /5
            </span>

            {chatId && (
              <button
                type="button"
                onClick={handleFeedbackButtonClick}
                className="t-learn h-8 ps-3.5 pe-3 rounded-full bg-[var(--surface-ink)] text-[var(--surface-canvas)] hover:opacity-90 active:scale-[0.98] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-[opacity,transform] shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <span>Review Coaching Notes</span>
                {!canViewFeedback && (
                  <span className="text-[10px] font-mono uppercase tracking-[0.05em] opacity-75">
                    Pro
                  </span>
                )}
                <LearnMoreChevron className="opacity-80" />
              </button>
            )}
          </div>
        </div>
      </div>

      {chatId && canViewFeedback && (
        <DetailedFeedbackModal
          isOpen={isFeedbackOpen}
          onClose={() => setIsFeedbackOpen(false)}
          chatId={chatId}
          initialFeedback={initialFeedback}
          productName={productName}
        />
      )}
    </>
  );
}

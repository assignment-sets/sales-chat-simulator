import React from "react";
import { MessageSquareText } from "lucide-react";

export interface EmptyChatStateProps {
  productName: string;
  onSelectStarter?: (prompt: string) => void;
}

export function EmptyChatState({ productName, onSelectStarter }: EmptyChatStateProps) {
  const sampleStarters = [
    `Hi! I saw you're exploring ${productName}. What's your current solution for this?`,
    `Welcome! What is the primary bottleneck your team is trying to solve with ${productName}?`,
    `Happy to help! Are you looking for security details, feature capabilities, or pricing?`,
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto my-auto">
      <div className="w-10 h-10 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] flex items-center justify-center mb-3 shrink-0">
        <MessageSquareText className="w-5 h-5" strokeWidth={1.75} absoluteStrokeWidth />
      </div>

      <h2 className="text-sm font-semibold leading-[1.25] text-[var(--ink-primary)] mb-1 text-balance">
        Start the simulation
      </h2>
      <p className="text-xs leading-[1.5] text-[var(--ink-secondary)] mb-5 text-pretty">
        The prospect is reviewing{" "}
        <span className="font-medium text-[var(--ink-primary)]">
          <bdi>{productName}</bdi>
        </span>
        . Choose an opener or write your own.
      </p>

      <div className="w-full space-y-2 text-start">
        <span className="text-[11px] font-mono font-medium text-[var(--ink-muted)] block px-1">
          Opening angles:
        </span>
        {sampleStarters.map((starter, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onSelectStarter?.(starter)}
            className="w-full p-3 rounded-xl bg-[var(--surface-canvas)] surface-card-interactive text-xs leading-[1.5] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] text-start cursor-pointer block"
          >
            &ldquo;{starter}&rdquo;
          </button>
        ))}
      </div>
    </div>
  );
}

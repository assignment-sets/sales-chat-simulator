import React from "react";
import { cn } from "@/lib/utils";

export interface LearnMoreChevronProps {
  className?: string;
}

/**
 * Trailing chevron whose arms spread into an arrow on parent `.t-learn:hover`.
 */
export function LearnMoreChevron({ className }: LearnMoreChevronProps) {
  return (
    <span className={cn("t-learn-chevron rtl:-scale-x-100 shrink-0", className)} aria-hidden="true">
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path className="t-learn-arm t-learn-arm-top" d="M6 4L10 8" />
        <path className="t-learn-arm t-learn-arm-bot" d="M10 8L6 12" />
      </svg>
    </span>
  );
}

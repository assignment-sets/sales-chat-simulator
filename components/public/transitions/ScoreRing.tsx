import React from "react";
import { cn } from "@/lib/utils";

export interface ScoreRingProps {
  score: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  accentOnMax?: boolean;
  className?: string;
  trackClassName?: string;
  children?: React.ReactNode;
}

/**
 * Precision circular SVG gauge replacing vertical bar meters.
 */
export function ScoreRing({
  score,
  max = 5,
  size = 24,
  strokeWidth = 2.5,
  accentOnMax = true,
  className,
  trackClassName,
  children,
}: ScoreRingProps) {
  const clamped = Math.max(0, Math.min(max, score));
  const ratio = max > 0 ? clamped / max : 0;
  const isMax = clamped === max;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  return (
    <span
      className={cn(
        "relative inline-flex items-center justify-center shrink-0",
        accentOnMax && isMax
          ? "text-[var(--accent-indicator)]"
          : "text-[var(--ink-primary)]",
        className
      )}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        fill="none"
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className={cn("opacity-15", trackClassName)}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          style={{
            transition:
              "stroke-dashoffset var(--duration-medium) var(--ease-smooth-out), color var(--duration-fast) var(--ease-out)",
          }}
        />
      </svg>
      {children && (
        <span className="absolute inset-0 flex items-center justify-center">
          {children}
        </span>
      )}
    </span>
  );
}

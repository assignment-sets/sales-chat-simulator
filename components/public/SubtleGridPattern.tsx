import React, { useId } from "react";
import { cn } from "@/lib/utils";

export interface SubtleGridPatternProps {
  className?: string;
}

/**
 * Architectural 3.5%-ink hairline grid with radial edge fade.
 */
export function SubtleGridPattern({ className }: SubtleGridPatternProps) {
  const patternId = useId();

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden select-none",
        className
      )}
    >
      <svg
        className="h-full w-full stroke-[var(--ink-primary)] opacity-[0.045] archival-grid-mask"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id={patternId}
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path d="M 48 0 L 0 0 0 48" fill="none" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
}

import React from "react";
import {
  MatrixLoader,
  type MatrixSize,
  type MatrixTone,
  type MatrixVariant,
} from "@/components/public/transitions/MatrixLoader";
import { cn } from "@/lib/utils";

export interface LoaderProps {
  size?: MatrixSize;
  variant?: MatrixVariant;
  rounded?: boolean;
  tone?: MatrixTone;
  overlay?: boolean;
  label?: string;
  shimmer?: boolean;
  decorative?: boolean;
  srLabel?: string;
  className?: string;
}

const labelGapMap: Record<MatrixSize, string> = {
  sm: "mt-2",
  md: "mt-3",
  lg: "mt-3.5",
};

/**
 * Shared accessible Matrix Dot Loader built on transitions.dev (`31-matrix-loader`).
 */
export function Loader({
  size = "md",
  variant = "orbit",
  rounded,
  tone = "accent",
  overlay = false,
  label,
  shimmer = true,
  decorative = false,
  srLabel = "Loading",
  className,
}: LoaderProps) {
  const isRounded = rounded ?? variant === "orbit";
  const isInline = !label && !overlay;

  const content = (
    <div
      role={decorative ? undefined : "status"}
      aria-live={decorative ? undefined : "polite"}
      aria-busy={decorative ? undefined : true}
      aria-hidden={decorative ? true : undefined}
      className={cn(
        isInline
          ? "inline-flex items-center justify-center"
          : "flex flex-col items-center justify-center",
        className
      )}
    >
      <MatrixLoader
        size={size}
        variant={variant}
        rounded={isRounded}
        tone={tone}
      />

      {label ? (
        <span
          className={cn(
            labelGapMap[size],
            "text-xs font-medium text-[var(--ink-muted)] select-none text-center",
            shimmer && "t-shimmer"
          )}
          data-text={shimmer ? label : undefined}
        >
          {label}
        </span>
      ) : !decorative ? (
        <span className="sr-only">{srLabel}</span>
      ) : null}
    </div>
  );

  if (overlay) {
    return (
      <div className="t-loader-overlay fixed inset-0 z-[60] flex items-center justify-center bg-[var(--surface-canvas)]/80 backdrop-blur-[2px]">
        {content}
      </div>
    );
  }

  return content;
}

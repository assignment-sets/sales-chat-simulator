import React from "react";
import { cn } from "@/lib/utils";

export type MatrixVariant = "scan" | "twinkle" | "orbit" | "pulse";
export type MatrixSize = "sm" | "md" | "lg";
export type MatrixTone = "accent" | "ink" | "current" | "on-ink";

export interface MatrixLoaderProps {
  variant?: MatrixVariant;
  rounded?: boolean;
  size?: MatrixSize;
  tone?: MatrixTone;
  className?: string;
}

const CORNERS = new Set([0, 3, 12, 15]);
const RING = [1, 2, 7, 11, 14, 13, 8, 4];
const INNER = new Set([5, 6, 9, 10]);
const TWINKLE = [7, 2, 11, 5, 14, 9, 0, 12, 3, 15, 6, 10, 13, 1, 8, 4];
const DEFAULT_CYCLE = 1200;

/**
 * 4x4 monochrome dot matrix loader (`31-matrix-loader`).
 */
export function MatrixLoader({
  variant = "scan",
  rounded = false,
  size = "sm",
  tone = "accent",
  className,
}: MatrixLoaderProps) {
  return (
    <div
      className={cn(
        "t-matrix shrink-0",
        `t-matrix--${size}`,
        `t-matrix--${tone}`,
        className
      )}
      data-variant={variant}
      data-rounded={rounded ? "true" : undefined}
      aria-hidden="true"
    >
      {Array.from({ length: 16 }).map((_, idx) => {
        const col = idx % 4;
        if (rounded && CORNERS.has(idx)) {
          return <i key={idx} className="is-gap" />;
        }

        let delay: number | undefined;
        let staticCenter = false;

        if (variant === "scan") {
          delay = Math.round(col * (DEFAULT_CYCLE / 10));
        } else if (variant === "twinkle") {
          delay = Math.round(TWINKLE[idx] * (DEFAULT_CYCLE / 16));
        } else if (variant === "orbit") {
          const k = RING.indexOf(idx);
          if (k !== -1) {
            delay = Math.round(k * (DEFAULT_CYCLE / 8));
          } else {
            staticCenter = true;
          }
        } else if (variant === "pulse") {
          const ring = INNER.has(idx) ? 0 : 1;
          delay = Math.round(ring * (DEFAULT_CYCLE * 0.16));
        }

        return (
          <i
            key={idx}
            data-static-active={INNER.has(idx) ? "true" : undefined}
            style={
              staticCenter
                ? { animation: "none" }
                : delay !== undefined
                  ? ({ "--d": String(delay) } as React.CSSProperties)
                  : undefined
            }
          />
        );
      })}
    </div>
  );
}

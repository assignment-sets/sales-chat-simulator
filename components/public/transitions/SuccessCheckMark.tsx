"use client";

import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export interface SuccessCheckMarkProps {
  active: boolean;
  size?: number;
  className?: string;
}

/**
 * Animated SVG check stroke-draw with Y-bob (`10-success-check`).
 * Calibrates exact `path.getTotalLength()` on mount.
 */
export function SuccessCheckMark({
  active,
  size = 16,
  className,
}: SuccessCheckMarkProps) {
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    const path = pathRef.current;
    if (!path) return;
    const len = Math.ceil(path.getTotalLength()) + 1;
    path.style.strokeDasharray = String(len);
    if (!active) {
      path.style.strokeDashoffset = String(len);
    } else {
      path.style.strokeDashoffset = "0";
    }
  }, []); // calibrate path length once on mount

  useEffect(() => {
    const el = wrapperRef.current;
    const path = pathRef.current;
    if (!el || !path) return;

    const len = Math.ceil(path.getTotalLength()) + 1;
    path.style.strokeDasharray = String(len);

    if (!active) {
      el.setAttribute("data-state", "out");
      path.style.strokeDashoffset = String(len);
      mountedRef.current = true;
      return;
    }

    if (!mountedRef.current) {
      mountedRef.current = true;
      el.setAttribute("data-state", "in");
      return;
    }

    el.setAttribute("data-state", "out");
    path.style.strokeDashoffset = String(len);
    void el.offsetWidth;
    el.setAttribute("data-state", "in");
  }, [active]);

  return (
    <span
      ref={wrapperRef}
      className={cn("t-success-check shrink-0", className)}
      data-state={active ? "in" : "out"}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 20 20"
        fill="none"
      >
        <path
          ref={pathRef}
          d="M4.5 10.5L8.2 14.2L15.5 6.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

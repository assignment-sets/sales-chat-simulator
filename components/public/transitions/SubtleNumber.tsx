"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface SubtleNumberProps {
  value: number;
  format?: (n: number) => string;
  className?: string;
}

/**
 * Quiet directional cross-fade for live stats & metrics (`36-number-subtle-change`).
 */
export function SubtleNumber({
  value,
  format = (n) => n.toLocaleString("en-US"),
  className,
}: SubtleNumberProps) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const prevValueRef = useRef<number>(value);
  const [state, setState] = useState<{
    current: string;
    previous: string | null;
    dir: 1 | -1;
    animate: boolean;
  }>({
    current: format(value),
    previous: null,
    dir: 1,
    animate: false,
  });

  useLayoutEffect(() => {
    if (value === prevValueRef.current) return;
    const prevStr = format(prevValueRef.current);
    const nextStr = format(value);
    const dir: 1 | -1 = value >= prevValueRef.current ? 1 : -1;
    prevValueRef.current = value;

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce) {
      setState({ current: nextStr, previous: null, dir, animate: false });
      return;
    }

    setState({ current: nextStr, previous: prevStr, dir, animate: true });
  }, [value, format]);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || !state.animate) return;
    el.classList.remove("is-animating");
    void el.offsetHeight;
    el.classList.add("is-animating");
  }, [state]);

  const { current, previous, dir, animate } = state;
  const sameLength = previous !== null && previous.length === current.length;

  return (
    <span
      ref={rootRef}
      className={cn("t-subtle-number", className)}
      style={{ "--subtle-dir": dir } as React.CSSProperties}
      aria-label={current}
    >
      {!animate || previous === null
        ? current
        : [...current].map((ch, i) => {
            if (sameLength && previous[i] === ch) {
              return (
                <React.Fragment key={`same-${i}-${ch}`}>{ch}</React.Fragment>
              );
            }
            return (
              <span key={`slot-${i}-${ch}-${previous}`} className="t-subtle-slot">
                {sameLength && (
                  <span className="t-subtle-old" aria-hidden="true">
                    {previous[i]}
                  </span>
                )}
                <span className="t-subtle-new">{ch}</span>
              </span>
            );
          })}
    </span>
  );
}

"use client";

import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { parseCssMs, parseCssNumber } from "./utils";

export interface ReasoningStreamProps {
  lines: readonly string[];
  className?: string;
  heightClassName?: string;
}

/**
 * Seamless 2-line stepping transcript loop with soft top/bottom mask (`29-reasoning-stream`).
 */
export function ReasoningStream({
  lines,
  className,
  heightClassName = "h-[164px]",
}: ReasoningStreamProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroll = scrollRef.current;
    const text = textRef.current;
    if (!scroll || !text) return;

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;

    let cancelled = false;
    let offset = 0;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let wrapTimer: ReturnType<typeof setTimeout> | null = null;

    const step = () => {
      if (cancelled) return;
      holdTimer = setTimeout(() => {
        if (cancelled) return;
        const firstLine = text.querySelector<HTMLElement>("[data-reason-line]");
        const lineH = firstLine
          ? firstLine.getBoundingClientRect().height
          : parseFloat(getComputedStyle(text).lineHeight) || 22;
        const stepPx = lineH * parseCssNumber("--reason-lines", 2);
        const dur = parseCssMs("--reason-step", 500);
        const ease =
          getComputedStyle(document.documentElement)
            .getPropertyValue("--reason-ease")
            .trim() || "cubic-bezier(0.22, 1, 0.36, 1)";

        offset += stepPx;
        scroll.style.transition = `transform ${dur}ms ${ease}`;
        scroll.style.transform = `translateY(${-offset}px)`;

        wrapTimer = setTimeout(() => {
          if (cancelled) return;
          const copyH = text.offsetHeight;
          if (copyH > 0 && offset >= copyH) {
            offset -= copyH;
            scroll.style.transition = "none";
            scroll.style.transform = `translateY(${-offset}px)`;
            void scroll.offsetWidth;
          }
          step();
        }, dur + 30);
      }, parseCssMs("--reason-hold", 1300));
    };

    step();

    return () => {
      cancelled = true;
      if (holdTimer) clearTimeout(holdTimer);
      if (wrapTimer) clearTimeout(wrapTimer);
      scroll.style.transition = "none";
      scroll.style.transform = "translateY(0)";
    };
  }, [lines]);

  return (
    <div className={cn("t-reason w-full", heightClassName, className)}>
      <div className="t-reason-viewport">
        <div ref={scrollRef} className="t-reason-scroll">
          <div ref={textRef} className="t-reason-text px-4 py-3">
            {lines.map((line, i) => (
              <p
                key={`a-${i}`}
                data-reason-line=""
                className="text-[13px] leading-[1.6] text-[var(--ink-secondary)] py-1 font-mono"
              >
                {line}
              </p>
            ))}
          </div>
          <div className="t-reason-text px-4 py-3" aria-hidden="true">
            {lines.map((line, i) => (
              <p
                key={`b-${i}`}
                className="text-[13px] leading-[1.6] text-[var(--ink-secondary)] py-1 font-mono"
              >
                {line}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";
import { parseCssMs } from "./utils";

export interface ThinkingStatusProps {
  states: readonly string[];
  align?: "left" | "center";
  className?: string;
}

/**
 * Shimmering status line that cycles states without layout jump (`28-thinking-states`).
 */
export function ThinkingStatus({
  states,
  align = "left",
  className,
}: ThinkingStatusProps) {
  const boxRef = useRef<HTMLSpanElement>(null);

  const longest = useMemo(
    () =>
      states.reduce((acc, item) => (item.length > acc.length ? item : acc), ""),
    [states]
  );

  useEffect(() => {
    const box = boxRef.current;
    if (!box || states.length <= 1) return;

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;

    let cancelled = false;
    let idx = 0;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let releaseTimer: ReturnType<typeof setTimeout> | null = null;
    let cleanupTimer: ReturnType<typeof setTimeout> | null = null;

    const cycle = () => {
      if (cancelled) return;
      holdTimer = setTimeout(() => {
        if (cancelled) return;
        const swap = parseCssMs("--think-swap", 150);
        const gap = parseCssMs("--think-gap", 50);
        const leaving = box.querySelector<HTMLSpanElement>(".t-think-text:not(.is-exit)");
        if (!leaving) return;

        idx = (idx + 1) % states.length;
        const nextLabel = states[idx];

        leaving.classList.add("is-exit");

        const next = document.createElement("span");
        next.className = "t-think-text is-enter-start";
        next.textContent = nextLabel;
        next.setAttribute("data-text", nextLabel);
        box.appendChild(next);

        const release = () => {
          if (cancelled) return;
          void next.offsetWidth;
          next.classList.remove("is-enter-start");
        };

        if (gap > 0) {
          releaseTimer = setTimeout(release, gap);
        } else {
          release();
        }

        cleanupTimer = setTimeout(() => {
          leaving.remove();
          cycle();
        }, swap + gap);
      }, parseCssMs("--think-hold", 2400));
    };

    cycle();

    return () => {
      cancelled = true;
      if (holdTimer) clearTimeout(holdTimer);
      if (releaseTimer) clearTimeout(releaseTimer);
      if (cleanupTimer) clearTimeout(cleanupTimer);
      // Reset back to initial single node cleanly
      const all = box.querySelectorAll(".t-think-text");
      all.forEach((node, n) => {
        if (n > 0) node.remove();
        else {
          node.className = "t-think-text";
          node.textContent = states[0] ?? "";
          node.setAttribute("data-text", states[0] ?? "");
        }
      });
    };
  }, [states]);

  const initial = states[0] ?? "";

  return (
    <span
      ref={boxRef}
      role="status"
      className={cn(
        "t-think",
        align === "left" ? "text-start" : "text-center",
        className
      )}
    >
      <span className="t-think-sizer" aria-hidden="true">
        {longest}
      </span>
      <span className="t-think-text" data-text={initial}>
        {initial}
      </span>
    </span>
  );
}

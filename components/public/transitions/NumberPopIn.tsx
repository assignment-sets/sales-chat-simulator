"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface NumberPopInProps {
  value: string;
  className?: string;
}

interface DigitPart {
  key: string;
  char: string;
  oldChar?: string;
  same: boolean;
  stagger?: "1" | "2";
}

/**
 * 3D drum digit pop-in (`02-number-pop-in`). Leading shared digits stay still;
 * changed digits swap upward with spring overshoot and trailing 2-digit stagger.
 */
export function NumberPopIn({ value, className }: NumberPopInProps) {
  const groupRef = useRef<HTMLSpanElement>(null);
  const prevRef = useRef<string>(value);
  const [renderState, setRenderState] = useState<{
    current: string;
    previous: string | null;
    animate: boolean;
  }>({ current: value, previous: null, animate: false });

  useLayoutEffect(() => {
    if (value === prevRef.current) return;

    const prev = prevRef.current;
    prevRef.current = value;

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce) {
      setRenderState({ current: value, previous: null, animate: false });
      return;
    }

    const el = groupRef.current;
    if (el) {
      el.classList.remove("is-animating");
      void el.offsetHeight;
    }

    setRenderState({ current: value, previous: prev, animate: true });
  }, [value]);

  useLayoutEffect(() => {
    const el = groupRef.current;
    if (!el || !renderState.animate) return;
    el.classList.remove("is-animating");
    void el.offsetHeight;
    el.classList.add("is-animating");
  }, [renderState]);

  const { current, previous, animate } = renderState;
  const parts: DigitPart[] = [];

  if (!animate || previous === null) {
    for (let i = 0; i < current.length; i++) {
      parts.push({ key: `${i}-${current[i]}`, char: current[i], same: true });
    }
  } else {
    let samePrefix = 0;
    while (
      samePrefix < previous.length &&
      samePrefix < current.length &&
      previous[samePrefix] === current[samePrefix]
    ) {
      samePrefix++;
    }

    for (let i = 0; i < current.length; i++) {
      const ch = current[i];
      if (i < samePrefix || !/\d/.test(ch)) {
        parts.push({ key: `same-${i}-${ch}`, char: ch, same: true });
        continue;
      }
      const fromEnd = current.length - 1 - i;
      const stagger = fromEnd === 1 ? "1" : fromEnd === 0 ? "2" : undefined;
      const oldCh = previous[previous.length - (current.length - i)];
      parts.push({
        key: `slot-${i}-${ch}-${previous}`,
        char: ch,
        oldChar: oldCh && /\d/.test(oldCh) ? oldCh : undefined,
        same: false,
        stagger,
      });
    }
  }

  return (
    <span
      ref={groupRef}
      className={cn("t-digit-group tabular-nums", className)}
      aria-label={current}
    >
      {parts.map((part) =>
        part.same ? (
          <span key={part.key} className="t-digit" data-same="" aria-hidden="true">
            {part.char}
          </span>
        ) : (
          <span
            key={part.key}
            className="t-digit-slot"
            data-stagger={part.stagger}
            aria-hidden="true"
          >
            {part.oldChar && (
              <span className="t-digit-old" aria-hidden="true">
                {part.oldChar}
              </span>
            )}
            <span className="t-digit">{part.char}</span>
          </span>
        )
      )}
    </span>
  );
}

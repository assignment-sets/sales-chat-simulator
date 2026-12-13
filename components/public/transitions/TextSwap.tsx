"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { parseCssMs } from "./utils";

export interface TextSwapProps {
  text: string;
  className?: string;
  as?: "span" | "p" | "div";
}

/**
 * Blurred up-and-down in-place text swap (`04-text-states-swap`).
 */
export function TextSwap({ text, className, as = "span" }: TextSwapProps) {
  const elRef = useRef<HTMLElement>(null);
  const [displayed, setDisplayed] = useState(text);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      setDisplayed(text);
      return;
    }

    if (text === displayed) return;

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const el = elRef.current;
    if (!el || reduce) {
      setDisplayed(text);
      return;
    }

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const dur = parseCssMs("--text-swap-dur", 150);

    el.classList.remove("is-enter-start");
    el.classList.add("is-exit");

    timerRef.current = setTimeout(() => {
      setDisplayed(text);
      el.classList.remove("is-exit");
      el.classList.add("is-enter-start");
      void el.offsetHeight;
      el.classList.remove("is-enter-start");
      timerRef.current = null;
    }, dur);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [text, displayed]);

  const Component = as;

  return (
    <Component
      ref={elRef as React.RefObject<never>}
      className={cn("t-text-swap", className)}
    >
      {displayed}
    </Component>
  );
}

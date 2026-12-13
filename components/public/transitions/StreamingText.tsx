"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";
import { parseCssMs } from "./utils";

export interface StreamingTextProps {
  text: string;
  replayKey: string | number;
  className?: string;
}

/**
 * Word-by-word cross-blur resolution (`30-streaming-text`).
 * Renders visible immediately on initial SSR/mount; replays cleanly when `replayKey` changes.
 */
export function StreamingText({ text, replayKey, className }: StreamingTextProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const prevKeyRef = useRef<string | number>(replayKey);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const words = useMemo(() => text.trim().split(/\s+/), [text]);

  useEffect(() => {
    if (prevKeyRef.current === replayKey) return;
    prevKeyRef.current = replayKey;

    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];

    const block = containerRef.current;
    if (!block) return;

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const spans = Array.from(block.querySelectorAll<HTMLElement>(".t-stream-w"));
    if (reduce) {
      spans.forEach((s) => {
        s.style.transition = "";
        s.classList.add("is-in");
      });
      return;
    }

    const gap = parseCssMs("--stream-gap", 35);

    spans.forEach((s) => {
      s.style.transition = "none";
      s.classList.remove("is-in");
    });
    void block.offsetWidth;
    spans.forEach((s) => {
      s.style.transition = "";
    });

    spans.forEach((s, idx) => {
      const t = setTimeout(() => {
        s.classList.add("is-in");
      }, idx * gap);
      timersRef.current.push(t);
    });

    return () => {
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
    };
  }, [replayKey, text]);

  return (
    <div ref={containerRef} className={cn("t-stream", className)}>
      {words.map((word, index) => (
        <React.Fragment key={`${replayKey}-${index}`}>
          <span className="t-stream-w is-in">{word}</span>
          {index < words.length - 1 ? " " : null}
        </React.Fragment>
      ))}
    </div>
  );
}

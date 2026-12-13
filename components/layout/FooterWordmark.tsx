"use client";

import React, { useCallback, useRef } from "react";

/**
 * Monumental architectural wordmark along the footer baseline with
 * mouse-tracked warm Brand Ember sheen on desktop hover.
 */
export function FooterWordmark() {
  const wrapRef = useRef<HTMLDivElement>(null);

  const reset = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    el.classList.remove("is-hover");
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== "mouse") return;
      if (
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        return;
      }

      const el = wrapRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));

      el.classList.add("is-hover");
      el.style.setProperty("--fw-gx", `${(px * 100).toFixed(1)}%`);
      el.style.setProperty("--fw-gy", `${(py * 100).toFixed(1)}%`);
    },
    []
  );

  const handlePointerLeave = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "mouse") reset();
    },
    [reset]
  );

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={reset}
      className="public-footer-wordmark-wrap grid place-items-center pt-10 sm:pt-14 pb-2 sm:pb-3 select-none overflow-hidden w-full text-center"
    >
      <span className="public-footer-wordmark col-start-1 row-start-1 whitespace-nowrap">
        Chat2Sell
      </span>
      <span className="public-footer-wordmark public-footer-wordmark-glow col-start-1 row-start-1 whitespace-nowrap">
        Chat2Sell
      </span>
    </div>
  );
}

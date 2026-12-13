"use client";

import React, { useCallback, useRef } from "react";
import { cn } from "@/lib/utils";

export interface TiltCardProps {
  children: React.ReactNode;
  maxTilt?: number;
  className?: string;
  cardClassName?: string;
}

/**
 * 3D hover tilt tracked on the flat outer `.t-tilt` wrapper (`19-card-tilt`).
 * Mouse-only so mobile touch scrolling stays completely unobstructed.
 */
export function TiltCard({
  children,
  maxTilt = 5,
  className,
  cardClassName,
}: TiltCardProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const reset = useCallback(() => {
    const outer = outerRef.current;
    const card = cardRef.current;
    if (!outer || !card) return;
    outer.classList.remove("is-hover");
    card.classList.remove("is-tilting");
    card.style.setProperty("--tilt-rx", "0deg");
    card.style.setProperty("--tilt-ry", "0deg");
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

      const outer = outerRef.current;
      const card = cardRef.current;
      if (!outer || !card) return;

      const r = outer.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;

      const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));

      outer.classList.add("is-hover");
      card.classList.add("is-tilting");
      card.style.setProperty("--tilt-ry", ((px - 0.5) * maxTilt).toFixed(2) + "deg");
      card.style.setProperty("--tilt-rx", ((0.5 - py) * maxTilt).toFixed(2) + "deg");
      card.style.setProperty("--tilt-gx", (px * 100).toFixed(1) + "%");
      card.style.setProperty("--tilt-gy", (py * 100).toFixed(1) + "%");
    },
    [maxTilt]
  );

  const handlePointerLeave = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "mouse") reset();
    },
    [reset]
  );

  return (
    <div
      ref={outerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={reset}
      className={cn("t-tilt", className)}
    >
      <div ref={cardRef} className={cn("t-tilt-card h-full", cardClassName)}>
        {children}
        <div className="t-tilt-glare" aria-hidden="true" />
      </div>
    </div>
  );
}

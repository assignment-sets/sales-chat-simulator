"use client";

import React, { useRef } from "react";
import { cn } from "@/lib/utils";

export interface AvatarHoverItem {
  id: string;
  label: string;
  initials: string;
  active?: boolean;
  onSelect?: () => void;
}

export interface AvatarHoverGroupProps {
  items: readonly AvatarHoverItem[];
  className?: string;
}

/**
 * Horizontal avatar/chip stack with distance-falloff lift and bouncy return (`11-avatar-group-hover`).
 */
export function AvatarHoverGroup({ items, className }: AvatarHoverGroupProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  const setShifts = (activeIdx: number | null, phase: "in" | "out") => {
    if (!rootRef.current) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const cs = getComputedStyle(document.documentElement);
    const num = (name: string, fb: number) => {
      const v = parseFloat(cs.getPropertyValue(name));
      return Number.isFinite(v) ? v : fb;
    };
    const ease = (name: string, fb: string) =>
      cs.getPropertyValue(name).trim() || fb;

    const lift = num("--avatar-lift", -4);
    const falloff = num("--avatar-falloff", 0.45);
    const scale = num("--avatar-scale", 1.05);
    const tf =
      phase === "out"
        ? ease("--avatar-ease-out", "cubic-bezier(0.34, 3.85, 0.64, 1)")
        : ease("--avatar-ease-in", "cubic-bezier(0.22, 1, 0.36, 1)");

    rootRef.current.querySelectorAll<HTMLElement>(".t-avatar").forEach((el, i) => {
      el.style.transitionTimingFunction = tf;
      if (activeIdx === null) {
        el.style.setProperty("--shift", "0px");
        el.style.setProperty("--scale-active", "1");
        return;
      }
      const d = Math.abs(i - activeIdx);
      el.style.setProperty("--shift", (lift * Math.pow(falloff, d)).toFixed(3) + "px");
      el.style.setProperty("--scale-active", i === activeIdx ? String(scale) : "1");
    });
  };

  return (
    <div
      ref={rootRef}
      onMouseLeave={() => setShifts(null, "out")}
      className={cn("t-avatar-group inline-flex items-center -space-x-2", className)}
    >
      {items.map((item, i) => (
        <button
          key={item.id}
          type="button"
          aria-label={item.label}
          aria-pressed={item.active}
          onMouseEnter={() => {
            setShifts(i, "in");
            item.onSelect?.();
          }}
          onFocus={() => item.onSelect?.()}
          onClick={() => item.onSelect?.()}
          className={cn(
            "t-avatar relative w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-semibold tracking-[-0.01em] shrink-0 cursor-pointer border-2 border-[var(--surface-canvas)] transition-colors duration-150 public-focus",
            item.active
              ? "bg-[var(--surface-ink)] text-[var(--surface-canvas)] z-10"
              : "bg-[var(--surface-muted)] text-[var(--ink-primary)] hover:bg-[var(--ink-secondary)] hover:text-[var(--surface-canvas)]"
          )}
        >
          {item.initials}
        </button>
      ))}
    </div>
  );
}

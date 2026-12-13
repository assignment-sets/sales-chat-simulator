"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { parseCssMs, parseCssNumber } from "./utils";

export interface MagneticSliderStop {
  value: number;
  label: string;
}

export interface MagneticSliderProps {
  value: number;
  stops: readonly MagneticSliderStop[];
  onChange: (value: number) => void;
  ariaLabel: string;
  liveUpdate?: boolean;
  className?: string;
}

/**
 * Named-stop magnetic slider (`38-magnetic-slider`).
 * Pointer drag tracks 1:1 without lag; release or stop click snaps with spring overshoot.
 */
export function MagneticSlider({
  value,
  stops,
  onChange,
  ariaLabel,
  liveUpdate = false,
  className,
}: MagneticSliderProps) {
  const sliderRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const lastEmittedRef = useRef<number>(value);
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedRatio = useRef<number | null>(null);
  const last = Math.max(1, stops.length - 1);

  const activeIndex = Math.max(
    0,
    stops.findIndex((s) => s.value === value)
  );
  const activeStop = stops[activeIndex] ?? stops[0];
  const isPeak = activeIndex === stops.length - 1;

  const getMetrics = useCallback(() => {
    const el = sliderRef.current;
    if (!el) return { w: 0, thumb: 28, inset: 0, travel: 1 };
    // Transforms use local CSS pixels, even when a parent is zoomed.
    const w = parseFloat(getComputedStyle(el).width);
    const thumb = parseCssNumber("--mslider-thumb", 28, el);
    const inset = parseCssNumber("--mslider-inset", 0, el);
    const travel = Math.max(1, w - thumb - inset * 2);
    return { w, thumb, inset, travel };
  }, []);

  const paint = useCallback(
    (ratio: number) => {
      const el = sliderRef.current;
      if (!el) return;
      const { w, thumb, inset, travel } = getMetrics();
      if (!w) return;
      const clamped = Math.max(0, Math.min(1, ratio));
      const x = travel * clamped;
      const centre = inset + x + thumb / 2;
      el.style.setProperty("--x", `${x.toFixed(2)}px`);
      el.style.setProperty("--cut", `${(100 - (centre / w) * 100).toFixed(2)}%`);
      el.classList.toggle("is-min", clamped <= 0.0005);
    },
    [getMetrics]
  );

  const triggerSnap = useCallback(
    (ratio: number) => {
      const el = sliderRef.current;
      if (!el) return;
      const reduce =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }
      if (!reduce) {
        el.classList.add("is-snapping");
      }
      paint(ratio);
      if (!reduce) {
        const dur = parseCssMs("--mslider-snap", 380);
        snapTimerRef.current = setTimeout(() => {
          el.classList.remove("is-snapping");
          snapTimerRef.current = null;
        }, dur + 40);
      }
    },
    [paint]
  );

  useLayoutEffect(() => {
    const ratio = activeIndex / last;
    const initial = selectedRatio.current === null;
    selectedRatio.current = ratio;
    if (initial) {
      paint(ratio);
      return;
    }
    if (!draggingRef.current) {
      triggerSnap(ratio);
    }
  }, [activeIndex, last, paint, triggerSnap]);

  useEffect(() => {
    const el = sliderRef.current;
    if (!el) return;
    const handleResize = () => {
      if (!draggingRef.current) {
        el.classList.remove("is-snapping");
        paint(selectedRatio.current ?? 0);
      }
    };
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(handleResize)
        : null;
    observer?.observe(el);
    window.addEventListener("resize", handleResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", handleResize);
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
      }
    };
  }, [paint]);

  const ratioFromPointer = (clientX: number) => {
    const el = sliderRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    const { w, thumb, inset, travel } = getMetrics();
    const distance = getComputedStyle(el).direction === "rtl" ? r.right - clientX : clientX - r.left;
    const x = distance * (w / r.width) - inset - thumb / 2;
    return Math.max(0, Math.min(1, x / travel));
  };

  const emitStopAtRatio = (ratio: number) => {
    const nextIdx = Math.max(0, Math.min(last, Math.round(ratio * last)));
    const targetStop = stops[nextIdx];
    if (targetStop && targetStop.value !== lastEmittedRef.current) {
      lastEmittedRef.current = targetStop.value;
      onChange(targetStop.value);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = sliderRef.current;
    if (!el) return;
    draggingRef.current = true;
    lastEmittedRef.current = value;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
    el.classList.remove("is-snapping");
    el.classList.add("is-grabbed");
    const ratio = ratioFromPointer(e.clientX);
    paint(ratio);
    if (liveUpdate) {
      emitStopAtRatio(ratio);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const ratio = ratioFromPointer(e.clientX);
    paint(ratio);
    if (liveUpdate) {
      emitStopAtRatio(ratio);
    }
  };

  const finishDrag = (clientX: number) => {
    const el = sliderRef.current;
    if (!el || !draggingRef.current) return;
    draggingRef.current = false;
    el.classList.remove("is-grabbed");
    const nextIdx = Math.round(ratioFromPointer(clientX) * last);
    const clampedIdx = Math.max(0, Math.min(last, nextIdx));
    const targetStop = stops[clampedIdx];
    if (targetStop && targetStop.value !== value) {
      lastEmittedRef.current = targetStop.value;
      onChange(targetStop.value);
    } else {
      lastEmittedRef.current = value;
      triggerSnap(clampedIdx / last);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const positions: Record<string, number> = {
      Home: 0,
      End: last,
      ArrowRight: activeIndex + (rtl ? -1 : 1),
      ArrowLeft: activeIndex + (rtl ? 1 : -1),
      ArrowUp: activeIndex + 1,
      ArrowDown: activeIndex - 1,
    };
    if (!Object.hasOwn(positions, e.key)) return;
    e.preventDefault();
    const nextIdx = Math.max(0, Math.min(last, positions[e.key]));
    const nextStop = stops[nextIdx];
    if (nextStop && nextStop.value !== value) {
      onChange(nextStop.value);
    }
  };

  return (
    <div
      ref={sliderRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={stops[0]?.value ?? 1}
      aria-valuemax={stops[stops.length - 1]?.value ?? 5}
      aria-valuenow={value}
      aria-valuetext={activeStop && `${value} of ${stops[stops.length - 1].value}, ${activeStop.label}`}
      data-peak={isPeak ? "true" : "false"}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishDrag(e.clientX)}
      onPointerCancel={() => {
        draggingRef.current = false;
        sliderRef.current?.classList.remove("is-grabbed");
        triggerSnap(activeIndex / last);
      }}
      onKeyDown={handleKeyDown}
      className={cn("t-mslider select-none public-focus rounded-full rtl:-scale-x-100", className)}
    >
      <div dir="ltr" className="t-mslider-track border border-[var(--border-subtle)]">
        {/* Track stop markers */}
        <span
          className="t-mslider-dots absolute inset-y-0 left-[14px] right-[14px] flex items-center justify-between pointer-events-none"
          aria-hidden="true"
        >
          {stops.map((s) => (
            <span
              key={`off-${s.value}`}
              className="w-1 h-1 rounded-full bg-[var(--ink-muted)]/45"
            />
          ))}
        </span>

        <span className="t-mslider-fill" aria-hidden="true" />

        <span
          className="t-mslider-dots t-mslider-dots--on absolute inset-y-0 left-[14px] right-[14px] flex items-center justify-between pointer-events-none"
          aria-hidden="true"
        >
          {stops.map((s) => (
            <span
              key={`on-${s.value}`}
              className="w-1 h-1 rounded-full bg-[var(--surface-canvas)]/55"
            />
          ))}
        </span>
      </div>
      <span
        className="t-mslider-thumb border border-[var(--border-subtle)] flex items-center justify-center"
        aria-hidden="true"
      >
        <span className="t-mslider-thumb-dot" />
      </span>
    </div>
  );
}

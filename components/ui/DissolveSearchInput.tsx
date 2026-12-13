"use client";

import React, { useCallback, useEffect, useRef } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DissolveSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

function readRootNumber(name: string, fallback: number): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
  const parsed = parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function sampleBezier(str: string): (t: number) => number {
  const m = String(str).match(
    /cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/
  );
  if (!m) return (t) => t;
  const [x1, y1, x2, y2] = m.slice(1).map(parseFloat);
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let s = t;
    for (let i = 0; i < 8; i++) {
      const dx = ((ax * s + bx) * s + cx) * s - t;
      const d = (3 * ax * s + 2 * bx) * s + cx;
      if (Math.abs(dx) < 1e-6 || d === 0) break;
      s -= dx / d;
    }
    return ((ay * s + by) * s + cy) * s;
  };
}

/**
 * Search input powered by `transitions-dev` (`13-input-clear-dissolve`).
 * Keeps native input editing active while typing and triggers the per-word
 * dissolve + placeholder settle animation strictly during clear.
 */
export function DissolveSearchInput({
  value,
  onChange,
  placeholder = "Search simulations…",
  ariaLabel = "Search simulations",
  className,
}: DissolveSearchInputProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const pholdRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const clearingRef = useRef(false);

  const resetDissolveState = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    clearingRef.current = false;
    const wrap = wrapRef.current;
    const mirror = mirrorRef.current;
    const phold = pholdRef.current;
    const glow = glowRef.current;

    wrap?.classList.remove("is-clearing");
    if (mirror) {
      mirror.style.cssText = "";
      mirror.textContent = "";
    }
    if (phold) {
      phold.style.cssText = "";
    }
    if (glow) {
      glow.style.opacity = "0";
      glow.style.background = "";
    }
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const buildGlow = useCallback(
    (text: string, wrap: HTMLElement, input: HTMLInputElement) => {
      const ctx = document.createElement("canvas").getContext("2d");
      if (!ctx) return "";
      const cs = getComputedStyle(input);
      ctx.font = cs.font;
      const w = wrap.clientWidth || 260;
      const padStart = parseFloat(cs.paddingInlineStart || cs.paddingLeft) || 36;
      const spread = readRootNumber("--glow-spread", 1.5);
      const layers: string[] = [];
      let x = 0;

      text.split(/(\s+)/).forEach((seg) => {
        const segW = ctx.measureText(seg).width;
        if (seg.trim()) {
          const cx = padStart + x + segW / 2;
          const hw = Math.max(segW * 0.45, 8) * spread;
          [
            [0, 0.8, 7, 0.22],
            [hw * 0.45, 0.55, 8, 0.18],
            [-hw * 0.4, 0.65, 6, 0.16],
            [hw * 0.15, 0.9, 5, 0.14],
          ].forEach(([dx, rwm, rh, a]) => {
            const lx = (((cx + dx) / w) * 100).toFixed(2);
            layers.push(
              `radial-gradient(ellipse ${Math.max(hw * rwm, 2).toFixed(1)}px ${rh}px at ${lx}% 100%, rgba(24,24,27,${a}), transparent)`
            );
          });
        }
        x += segW;
      });

      return layers.join(", ");
    },
    []
  );

  const triggerClear = useCallback(() => {
    const wrap = wrapRef.current;
    const input = inputRef.current;
    const mirror = mirrorRef.current;
    const phold = pholdRef.current;
    const glow = glowRef.current;

    if (!value) return;

    const keepFocus = document.activeElement === input;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const capturedText = value;
    onChange("");

    if (reduceMotion || !wrap || !input || !mirror || !phold || !glow) {
      if (keepFocus) input?.focus({ preventScroll: true });
      return;
    }

    resetDissolveState();
    clearingRef.current = true;
    mirror.textContent = capturedText.replace(/ /g, "\u00a0");

    const total = readRootNumber("--clear-dur", 1000);
    const outDur = readRootNumber("--clear-out-dur", 400);
    const inDur = readRootNumber("--clear-in-dur", 400);
    const outFly = readRootNumber("--clear-out-fly", 12);
    const inFly = readRootNumber("--clear-in-fly", 12);
    const blur = readRootNumber("--clear-blur", 2);
    const delay = readRootNumber("--glow-delay", 50);
    const peakAt = readRootNumber("--glow-peak-at", 0.15);
    const gOp = readRootNumber("--glow-opacity", 0.42);
    const rootStyle = getComputedStyle(document.documentElement);
    const easeOut = sampleBezier(rootStyle.getPropertyValue("--clear-out-ease"));
    const easeIn = sampleBezier(rootStyle.getPropertyValue("--clear-in-ease"));

    wrap.classList.add("is-clearing");
    glow.style.background = buildGlow(mirror.textContent, wrap, input);
    glow.style.opacity = "0";
    phold.style.transform = `translateY(-${inFly}px)`;
    phold.style.opacity = "0.9";
    phold.style.filter = `blur(${blur}px)`;

    const t0 = performance.now();
    const tick = (now: number) => {
      if (!clearingRef.current) return;
      const elapsed = now - t0;
      const eo = easeOut(Math.min(1, elapsed / outDur));
      mirror.style.transform = `translateY(${(eo * outFly).toFixed(1)}px)`;
      mirror.style.opacity = (1 - eo).toFixed(3);
      mirror.style.filter = `blur(${(eo * blur).toFixed(1)}px)`;

      const ei = easeIn(Math.min(1, elapsed / inDur));
      phold.style.transform = `translateY(${(-inFly + ei * inFly).toFixed(1)}px)`;
      phold.style.opacity = (0.9 + ei * 0.1).toFixed(3);
      phold.style.filter = `blur(${(blur - ei * blur).toFixed(1)}px)`;

      let g = 0;
      if (elapsed > delay) {
        const gp = Math.min(1, (elapsed - delay) / Math.max(1, total - delay));
        g = gp < peakAt ? gp / peakAt : 1 - (gp - peakAt) / (1 - peakAt);
      }
      glow.style.opacity = (g * gOp).toFixed(3);

      if (elapsed < total) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        resetDissolveState();
        if (keepFocus) {
          requestAnimationFrame(() => input.focus({ preventScroll: true }));
        }
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [value, onChange, buildGlow, resetDissolveState]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (clearingRef.current) {
      resetDissolveState();
    }
    onChange(e.target.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && value.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      triggerClear();
    }
  };

  const trailingPadding = value.length > 0 ? "pe-8" : "pe-3";

  return (
    <div
      ref={wrapRef}
      className={cn(
        "t-clear relative flex items-center h-10 lg:h-9 rounded-xl bg-[var(--surface-canvas)] border border-[var(--border-default)] focus-within:border-[var(--border-strong)] transition-colors duration-150",
        className
      )}
    >
      <Search
        size={15}
        strokeWidth={1.75}
        absoluteStrokeWidth
        aria-hidden="true"
        className="pointer-events-none absolute start-3 text-[var(--ink-muted)] z-10"
      />

      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        spellCheck={false}
        autoComplete="off"
        className={cn(
          "w-full h-full bg-transparent ps-9 text-base lg:text-[0.8125rem] leading-normal text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none",
          trailingPadding
        )}
      />

      <div
        ref={mirrorRef}
        aria-hidden="true"
        className={cn(
          "t-clear-mirror ps-9 text-base lg:text-[0.8125rem] leading-normal text-[var(--ink-primary)]",
          trailingPadding
        )}
      />
      <div
        ref={pholdRef}
        aria-hidden="true"
        className="t-clear-placeholder ps-9 pe-3 text-base lg:text-[0.8125rem] leading-normal text-[var(--ink-muted)]"
      >
        {placeholder}
      </div>
      <div ref={glowRef} aria-hidden="true" className="t-clear-glow" />

      {value.length > 0 && (
        <button
          type="button"
          onPointerDown={(e) => {
            if (document.activeElement === inputRef.current) {
              e.preventDefault();
            }
          }}
          onMouseDown={(e) => {
            if (document.activeElement === inputRef.current) {
              e.preventDefault();
            }
          }}
          onClick={triggerClear}
          aria-label="Clear search"
          className="absolute end-1.5 z-10 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] transition-colors duration-150 cursor-pointer [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
        >
          <X size={14} strokeWidth={1.75} absoluteStrokeWidth aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

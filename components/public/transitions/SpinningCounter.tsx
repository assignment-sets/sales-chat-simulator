"use client";

import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { parseCssMs, parseCssNumber } from "./utils";

export interface SpinningCounterProps {
  value: number;
  className?: string;
}

const STEP = (50 * Math.PI) / 180;
const ENTER_MS = 120;
const FADE_END = 1.8;
const LAND_AT = 0.6;
const ARRIVE_AT = 0.29;
const CLEAR_MS = 200;

function bezier([x1, y1, x2, y2]: number[]) {
  const at = (a: number, b: number, t: number) =>
    3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 20; i++) {
      if (at(x1, x2, t) < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return at(y1, y2, t);
  };
}

function smooth(x: number) {
  const clamped = Math.max(0, Math.min(1, x));
  return clamped * clamped * (3 - 2 * clamped);
}

function wave(s: number) {
  return s >= 1 ? 0 : Math.exp(-3 * s) * Math.cos(3 * Math.PI * s) * (1 - s);
}

const WAVE_TROUGH = (() => {
  let low = 0;
  for (let i = 1; i < 400; i++) low = Math.min(low, wave(i / 400));
  return -low;
})();

function measureLength(el: HTMLElement, name: string, fallbackEm: number) {
  const probe = document.createElement("span");
  probe.style.cssText = `position:absolute;visibility:hidden;width:var(${name})`;
  el.appendChild(probe);
  const px = probe.getBoundingClientRect().width;
  probe.remove();
  return px || fallbackEm * (parseFloat(getComputedStyle(el).fontSize) || 24);
}

interface ReelColumn {
  cells: HTMLSpanElement[];
  digit: number;
  from: number;
  done?: boolean;
  landAt?: number;
  landFrom?: { angle: number; scale: number; back: number };
}

function buildColumns(el: HTMLElement, str: string): ReelColumn[] {
  el.replaceChildren();
  const cols: ReelColumn[] = [];
  for (const ch of str) {
    if (ch < "0" || ch > "9") {
      const sep = document.createElement("span");
      sep.className = "t-reel-sep";
      sep.textContent = ch;
      el.appendChild(sep);
      continue;
    }
    const col = document.createElement("span");
    col.className = "t-reel-col";
    const sizer = document.createElement("span");
    sizer.className = "t-reel-sizer";
    sizer.textContent = "0";
    col.appendChild(sizer);
    const cells: HTMLSpanElement[] = [];
    for (let d = 0; d < 10; d++) {
      const cell = document.createElement("span");
      cell.className = "t-reel-digit";
      cell.textContent = String(d);
      col.appendChild(cell);
      cells.push(cell);
    }
    el.appendChild(col);
    cols.push({ cells, digit: +ch, from: +ch });
  }
  return cols;
}

function restColumn(col: ReelColumn, digit: number) {
  col.cells.forEach((cell, d) => {
    cell.style.transform = "none";
    cell.style.filter = "none";
    cell.style.zIndex = "";
    cell.style.opacity = d === digit ? "1" : "0";
  });
}

/**
 * 3D drum spinning counter (`26-spinning-counter`).
 * Renders clean text on SSR/initial mount, then rolls digits smoothly on value updates.
 */
export function SpinningCounter({ value, className }: SpinningCounterProps) {
  const elRef = useRef<HTMLDivElement>(null);
  const prevValueRef = useRef<number>(value);
  const mountedRef = useRef(false);
  const cancelRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    const str = value.toLocaleString("en-US");
    el.setAttribute("aria-label", str);

    if (!mountedRef.current) {
      mountedRef.current = true;
      prevValueRef.current = value;
      buildColumns(el, str).forEach((c) => restColumn(c, c.digit));
      return;
    }

    if (prevValueRef.current === value) return;
    const from = prevValueRef.current;
    prevValueRef.current = value;

    cancelRef.current?.();
    cancelRef.current = null;

    const cols = buildColumns(el, str);
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce) {
      cols.forEach((c) => restColumn(c, c.digit));
      return;
    }

    const css = getComputedStyle(document.documentElement);
    const m = css.getPropertyValue("--reel-ease").match(/cubic-bezier\(([^)]+)\)/);
    const o = {
      stepDur: parseCssMs("--reel-step-dur", 130),
      stagger: parseCssMs("--reel-stagger", 90),
      ease: bezier(m ? m[1].split(",").map(parseFloat) : [0.35, -0.02, 0.43, 1]),
      offset: measureLength(el, "--reel-side-offset", 0.52),
      sideScale: parseCssNumber("--reel-side-scale", 0.7),
      sideBlur: measureLength(el, "--reel-side-blur", 0.083),
      sideOpacity: parseCssNumber("--reel-side-opacity", 0.17),
      centerScale: parseCssNumber("--reel-center-scale", 0.9),
      centerBlur: measureLength(el, "--reel-center-blur", 0.042),
      anticDur: parseCssMs("--reel-antic-dur", 100),
      anticScale: parseCssNumber("--reel-antic-scale", 0.94),
      anticLift: measureLength(el, "--reel-antic-lift", 0.125),
      landDur: parseCssMs("--reel-land-dur", 740),
      landPeak: parseCssNumber("--reel-land-peak", 1.03),
    };

    const look = (dist: number, middle: number) => {
      const angle = Math.min(dist * STEP, Math.PI / 2);
      const face = (Math.cos(angle) - Math.cos(STEP)) / (1 - Math.cos(STEP));
      return {
        angle,
        scale: o.sideScale + (middle - o.sideScale) * face,
        back:
          dist <= 1
            ? 1 + (o.sideOpacity - 1) * dist
            : o.sideOpacity * (1 - (dist - 1) / (FADE_END - 1)),
      };
    };

    const place = (
      col: ReelColumn,
      pos: number,
      spread: number,
      middle: number,
      land: { scale: number; lift: number; opacity: number; arrive: number } | null
    ) => {
      const radius = o.offset / Math.sin(STEP);
      col.cells.forEach((cell, d) => {
        let p = (((d - pos) % 10) + 10) % 10;
        if (p > 5) p -= 10;
        const dist = Math.abs(p);
        if (dist >= FADE_END) {
          cell.style.opacity = "0";
          return;
        }
        const l = look(dist, middle);
        let y = (p < 0 ? 1 : -1) * radius * Math.sin(l.angle);
        const blur =
          (o.centerBlur + (o.sideBlur - o.centerBlur) * Math.min(dist, 1)) * spread;
        const away = Math.max(0, Math.min(1, (dist - 0.3) / 0.5));
        let opacity = l.back * (1 - (1 - spread) * away);
        let scale = l.scale;
        let z = 100 - Math.round(dist * 10);
        if (land && d === col.digit) {
          y = y * land.arrive + land.lift;
          scale = land.scale;
          opacity = land.opacity;
          z = 200;
        }
        cell.style.transform = `translateY(${y.toFixed(2)}px) scale(${scale.toFixed(4)})`;
        cell.style.filter = blur > 0.01 ? `blur(${blur.toFixed(2)}px)` : "none";
        cell.style.opacity = opacity.toFixed(3);
        cell.style.zIndex = String(z);
      });
    };

    const fromDigits = String(from).padStart(cols.length, "0").slice(-cols.length);
    cols.forEach((c, i) => {
      c.from = +fromDigits[i];
      restColumn(c, c.from);
      if (c.from === c.digit) c.done = true;
    });

    const t0 = performance.now();
    let raf = 0;

    const tick = () => {
      const t = performance.now() - t0;
      let running = false;
      cols.forEach((c, i) => {
        if (c.done) return;
        const local = t - i * o.stagger;
        if (local <= 0) {
          running = true;
          return;
        }
        const rawDelta = (c.digit - c.from + 10) % 10;
        const total = rawDelta === 0 ? 10 : rawDelta;
        const pos = c.from + total * o.ease(local / (total * o.stepDur));
        const enter = Math.min(1, local / ENTER_MS);
        if (c.landAt === undefined && c.from + total - pos < LAND_AT) {
          c.landAt = t;
        }
        const since = c.landAt === undefined ? -1 : t - c.landAt;
        if (since >= o.anticDur + o.landDur) {
          restColumn(c, c.digit);
          c.done = true;
          return;
        }
        running = true;
        const middle = 1 + (o.centerScale - 1) * enter;
        let spread = enter;
        let land: { scale: number; lift: number; opacity: number; arrive: number } | null = null;
        if (since >= 0) {
          if (!c.landFrom) c.landFrom = look(c.from + total - pos, middle);
          const arrive = 1 - smooth(since / (o.anticDur + o.landDur * ARRIVE_AT));
          if (since < o.anticDur) {
            const a = smooth(since / o.anticDur);
            land = {
              scale: c.landFrom.scale + (o.anticScale - c.landFrom.scale) * a,
              lift: -o.anticLift * a,
              opacity: c.landFrom.back + (1 - c.landFrom.back) * a,
              arrive,
            };
          } else {
            const sp = since - o.anticDur;
            const sn = sp / o.landDur;
            const w = wave(sn);
            land = {
              scale:
                sn < 1 / 6
                  ? 1 + (o.anticScale - 1) * w
                  : 1 - ((o.landPeak - 1) * w) / WAVE_TROUGH,
              lift: -o.anticLift * w,
              opacity: 1,
              arrive,
            };
            spread = 1 - Math.min(1, sp / CLEAR_MS);
          }
        }
        place(c, pos, spread, middle, land);
      });
      if (running) {
        raf = requestAnimationFrame(tick);
      }
    };

    tick();
    cancelRef.current = () => cancelAnimationFrame(raf);

    return () => {
      cancelRef.current?.();
      cancelRef.current = null;
    };
  }, [value]);

  return (
    <div
      ref={elRef}
      className={cn("t-reel", className)}
      aria-label={value.toLocaleString("en-US")}
    >
      {value.toLocaleString("en-US")}
    </div>
  );
}

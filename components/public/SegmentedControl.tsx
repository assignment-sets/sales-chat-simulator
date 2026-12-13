"use client";

import React, { useCallback, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  shortLabel?: React.ReactNode;
  icon?: React.ReactNode;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutId?: string;
  ariaLabel: string;
  size?: "sm" | "md";
  fullWidth?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Stadium-pill segmented control powered by `transitions-dev` (`16-tabs-sliding`).
 * Snaps pill position without animation on first paint and resize; glides on selection change.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  fullWidth = false,
  className,
  style,
}: SegmentedControlProps<T>) {
  const barRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const activeValue = useRef(value);
  const hasMountedRef = useRef(false);

  const moveTo = useCallback((targetValue: T, animate: boolean) => {
    const pill = pillRef.current;
    const tab = tabRefs.current[targetValue];
    if (!pill || !tab) return;

    const applyGeometry = () => {
      pill.style.transform = `translateX(${tab.offsetLeft}px)`;
      pill.style.width = `${tab.offsetWidth}px`;
      pill.style.height = `${tab.offsetHeight}px`;
      pill.style.top = `${tab.offsetTop}px`;
    };

    if (!animate) {
      const prev = pill.style.transition;
      pill.style.transition = "none";
      applyGeometry();
      void pill.offsetWidth;
      pill.style.transition = prev;
    } else {
      applyGeometry();
    }
  }, []);

  useLayoutEffect(() => {
    activeValue.current = value;
    const animate = hasMountedRef.current;
    hasMountedRef.current = true;
    moveTo(value, animate);
  }, [value, moveTo, options.length]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    // Re-observing on selection would cancel the slide on the first resize callback.
    const handleResize = () => moveTo(activeValue.current, false);
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(handleResize)
        : null;

    observer?.observe(bar);
    window.addEventListener("resize", handleResize);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, [moveTo]);

  return (
    <div
      ref={barRef}
      role="tablist"
      aria-label={ariaLabel}
      style={style}
      className={cn(
        "t-tabs border border-[var(--border-subtle)]",
        fullWidth ? "flex w-full" : "inline-flex",
        className
      )}
    >
      <span
        ref={pillRef}
        className="t-tabs-pill border border-transparent shadow-[var(--shadow-pill)]"
        aria-hidden="true"
      />
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              tabRefs.current[option.value] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
              let next: number;
              switch (event.key) {
                case "ArrowLeft":
                  next = index + (rtl ? 1 : -1);
                  break;
                case "ArrowRight":
                  next = index + (rtl ? -1 : 1);
                  break;
                case "Home":
                  next = 0;
                  break;
                case "End":
                  next = options.length - 1;
                  break;
                default:
                  return;
              }
              event.preventDefault();
              const target = options[(next + options.length) % options.length].value;
              tabRefs.current[target]?.focus();
              onChange(target);
            }}
            className={cn(
              "t-tab tap-highlight-none inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] public-focus [&_svg]:shrink-0",
              fullWidth && "flex-1 min-w-0 text-center",
              size === "sm"
                ? "h-[28px] px-2.5 sm:px-3.5 text-[12px]"
                : "h-[32px] px-3.5 sm:px-4 text-[13px]"
            )}
          >
            {option.icon}
            {option.shortLabel ? (
              <>
                <span className="sm:hidden">{option.shortLabel}</span>
                <span className="hidden sm:inline">{option.label}</span>
              </>
            ) : (
              option.label
            )}
          </button>
        );
      })}
    </div>
  );
}

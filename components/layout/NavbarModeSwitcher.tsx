"use client";

import React, { useCallback, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { LayoutDashboard, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";

export type NavbarMode = "practice" | "dashboard";

export interface NavbarModeSwitcherProps {
  activeMode: NavbarMode | null;
  onModeSelect: (e: React.MouseEvent, target: "/chats" | "/dashboard") => void;
  variant?: "inline" | "dock";
  className?: string;
}

const MODE_OPTIONS = [
  {
    value: "practice" as const,
    href: "/chats" as const,
    label: "Practice",
    Icon: MessageSquare,
  },
  {
    value: "dashboard" as const,
    href: "/dashboard" as const,
    label: "Dashboard",
    Icon: LayoutDashboard,
  },
] as const;

/**
 * Responsive segmented control for Practice <-> Dashboard switching.
 * Supports `"inline"` (top bar on sm+) and `"dock"` (floating mobile bottom dock).
 * Powered by `transitions-dev` `16-tabs-sliding`.
 */
export function NavbarModeSwitcher({
  activeMode,
  onModeSelect,
  variant = "inline",
  className,
}: NavbarModeSwitcherProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<Record<NavbarMode, HTMLAnchorElement | null>>({
    practice: null,
    dashboard: null,
  });
  const activeModeRef = useRef<NavbarMode | null>(activeMode);
  const prevRenderedModeRef = useRef<NavbarMode | null>(activeMode);

  const isDock = variant === "dock";

  const movePillTo = useCallback((mode: NavbarMode | null, animate: boolean) => {
    const pill = pillRef.current;
    if (!pill) return;

    if (!mode) {
      pill.style.opacity = "0";
      return;
    }

    const tab = tabRefs.current[mode];
    if (!tab) return;

    const applyGeometry = () => {
      pill.style.opacity = "1";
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
    const hadPreviousMode = prevRenderedModeRef.current !== null;
    prevRenderedModeRef.current = activeMode;
    activeModeRef.current = activeMode;
    movePillTo(activeMode, hadPreviousMode && activeMode !== null);
  }, [activeMode, movePillTo]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    const handleResize = () => movePillTo(activeModeRef.current, false);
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
  }, [movePillTo]);

  return (
    <div
      ref={barRef}
      role="tablist"
      aria-label="Workspace mode"
      className={cn(
        "t-tabs",
        isDock
          ? "t-tabs--dock border-0"
          : "border border-[var(--border-subtle)]",
        className
      )}
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        className={cn(
          "t-tabs-pill",
          isDock
            ? "border-0"
            : "border border-[var(--border-subtle)] shadow-[var(--shadow-pill)]",
          activeMode === null && "opacity-0"
        )}
      />

      {MODE_OPTIONS.map(({ value, href, label, Icon }, index) => {
        const isActive = activeMode === value;
        const isTabStop = isActive || (activeMode === null && index === 0);

        return (
          <Link
            key={value}
            ref={(el) => {
              tabRefs.current[value] = el;
            }}
            href={href}
            role="tab"
            aria-selected={isActive}
            aria-label={label}
            title={label}
            tabIndex={isTabStop ? 0 : -1}
            onClick={(e) => onModeSelect(e, href)}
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
                  next = MODE_OPTIONS.length - 1;
                  break;
                default:
                  return;
              }
              event.preventDefault();
              const target =
                MODE_OPTIONS[(next + MODE_OPTIONS.length) % MODE_OPTIONS.length];
              const nextEl = tabRefs.current[target.value];
              nextEl?.focus();
              nextEl?.click();
            }}
            className={cn(
              "t-tab tap-highlight-none app-focus inline-flex items-center justify-center",
              "font-medium leading-none whitespace-nowrap select-none",
              isDock ? "gap-0" : "gap-1.5 text-[0.8125rem]"
            )}
          >
            <Icon
              size={isDock ? 20 : 15}
              strokeWidth={isDock ? (isActive ? 2 : 1.75) : 1.75}
              absoluteStrokeWidth
              fill={isDock && isActive ? "currentColor" : "none"}
              fillOpacity={isDock && isActive ? 0.16 : 0}
              aria-hidden="true"
              className={cn(
                "shrink-0 transition-colors duration-150",
                !isDock && isActive ? "text-[var(--accent-text)]" : "text-current"
              )}
            />
            <span className={isDock ? "sr-only" : undefined}>{label}</span>
          </Link>
        );
      })}
    </div>
  );
}

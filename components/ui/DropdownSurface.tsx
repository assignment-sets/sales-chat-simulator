"use client";

import "@/components/layout/app-glass.css";
import React, { useEffect, useRef, useState } from "react";
import { parseCssMs } from "@/components/public/transitions/utils";
import { cn } from "@/lib/utils";

export type DropdownOrigin =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export interface DropdownSurfaceProps {
  isOpen: boolean;
  onClose: () => void;
  containerRef: React.RefObject<HTMLElement | null>;
  triggerRef?: React.RefObject<HTMLElement | null>;
  origin?: DropdownOrigin;
  align?: "start" | "end";
  placement?: "below" | "above";
  surface?: "solid" | "glass";
  mobileCenterOrigin?: boolean;
  widthClassName?: string;
  className?: string;
  ariaLabel?: string;
  children: React.ReactNode;
}

type DropdownPhase = "closed" | "open" | "closing";

/**
 * Reusable anchored dropdown surface backed by `transitions-dev` (`05-menu-dropdown`).
 * Handles origin-aware open/close phasing, Escape/outside dismissal, scroll containment,
 * and viewport-safe mobile sheet inset without horizontal overflow.
 */
export function DropdownSurface({
  isOpen,
  onClose,
  containerRef,
  triggerRef,
  origin = "top-left",
  align = "start",
  placement = "below",
  surface = "solid",
  mobileCenterOrigin = false,
  widthClassName = "sm:w-72",
  className,
  ariaLabel,
  children,
}: DropdownSurfaceProps) {
  const [phase, setPhase] = useState<DropdownPhase>(isOpen ? "open" : "closed");
  const prevOpenRef = useRef(isOpen);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = isOpen;

    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (isOpen) {
      setPhase("open");
    } else if (wasOpen) {
      setPhase("closing");
      const closeMs = parseCssMs("--dropdown-close-dur", 150);
      closeTimerRef.current = setTimeout(() => {
        setPhase("closed");
        closeTimerRef.current = null;
      }, closeMs);
    }

    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        onClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        triggerRef?.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose, containerRef, triggerRef]);

  const isClosed = phase === "closed";

  return (
    <div
      role="region"
      aria-label={ariaLabel}
      aria-hidden={isClosed}
      inert={isClosed ? true : undefined}
      data-origin={origin}
      className={cn(
        "t-dropdown",
        mobileCenterOrigin && (placement === "above" ? "max-sm:origin-bottom" : "max-sm:origin-top"),
        phase === "open" && "is-open",
        phase === "closing" && "is-closing",
        placement === "above"
          ? "absolute inset-x-0 bottom-[calc(100%+10px)] max-h-[min(56dvh,22rem)] overflow-y-auto"
          : cn(
              // Viewport-safe mobile sheet inset; anchored popover on sm+
              "fixed inset-x-3 top-[calc(3.5rem+6px)] max-h-[calc(100dvh-5rem)] overflow-y-auto",
              "sm:absolute sm:inset-x-auto sm:top-full sm:mt-2 sm:max-h-none sm:overflow-visible",
              align === "end" ? "sm:end-0" : "sm:start-0",
              widthClassName
            ),
        "rounded-2xl p-1.5 overscroll-contain z-50 text-start",
        surface === "glass"
          ? "app-glass-sheet"
          : "bg-[var(--surface-canvas)] surface-elevated",
        className
      )}
    >
      {children}
    </div>
  );
}

"use client";

import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { parseCssMs } from "@/components/public/transitions/utils";

export type DropdownOrigin =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export interface MenuDropdownProps {
  isOpen: boolean;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  origin?: DropdownOrigin;
  role?: React.AriaRole;
  ariaLabel?: string;
  id?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Origin-aware floating menu / popover powered by `transitions-dev` (`05-menu-dropdown`).
 * Swaps `.is-open` -> `.is-closing` before returning to resting scale so exit transitions play cleanly.
 */
export function MenuDropdown({
  isOpen,
  onClose,
  triggerRef,
  origin = "top-right",
  role = "menu",
  ariaLabel,
  id,
  className,
  children,
}: MenuDropdownProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(isOpen);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;

    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (isOpen) {
      wasOpenRef.current = true;
      el.classList.remove("is-closing");
      el.classList.add("is-open");
      return;
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      el.classList.remove("is-open");
      el.classList.add("is-closing");
      const closeMs = parseCssMs("--dropdown-close-dur", 150);
      closeTimerRef.current = setTimeout(() => {
        el.classList.remove("is-closing");
        closeTimerRef.current = null;
      }, closeMs);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        panelRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose, triggerRef]);

  return (
    <div
      ref={panelRef}
      id={id}
      role={role}
      aria-label={ariaLabel}
      aria-hidden={!isOpen}
      inert={!isOpen || undefined}
      data-origin={origin}
      className={cn("t-dropdown", isOpen && "is-open", className)}
    >
      {children}
    </div>
  );
}

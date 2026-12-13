"use client";

import React, { useCallback, useEffect, useId, useRef } from "react";
import { cn } from "@/lib/utils";

export interface ToolbarTooltipGroupProps {
  children: React.ReactNode;
  placement?: "top" | "bottom";
  suppress?: boolean;
  className?: string;
}

/**
 * Shared traveling tooltip for a row of toolbar controls (`17-tooltip`).
 * Descendants opt in via `data-tooltip="..."`.
 */
export function ToolbarTooltipGroup({
  children,
  placement = "bottom",
  suppress = false,
  className,
}: ToolbarTooltipGroupProps) {
  const groupRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const activeTriggerRef = useRef<HTMLElement | null>(null);
  const tooltipId = useId();

  const hide = useCallback(() => {
    activeTriggerRef.current = null;
    const tip = tipRef.current;
    if (!tip) return;
    tip.setAttribute("data-show", "false");
    tip.setAttribute("aria-hidden", "true");
  }, []);

  const place = useCallback(
    (trigger: HTMLElement) => {
      if (suppress) return;
      const group = groupRef.current;
      const tip = tipRef.current;
      const text = textRef.current;
      if (!group || !tip || !text) return;

      const label = trigger.getAttribute("data-tooltip") || "";
      if (!label) {
        hide();
        return;
      }

      activeTriggerRef.current = trigger;
      const showing = tip.getAttribute("data-show") === "true";
      text.textContent = label;

      const cs = getComputedStyle(tip);
      const width = Math.ceil(
        text.scrollWidth +
          parseFloat(cs.paddingLeft || "0") +
          parseFloat(cs.paddingRight || "0")
      );
      const g = group.getBoundingClientRect();
      const r = trigger.getBoundingClientRect();

      let x = r.left - g.left + r.width / 2 - width / 2;
      if (typeof window !== "undefined") {
        const minX = 8 - g.left;
        const maxX = window.innerWidth - 8 - width - g.left;
        x = Math.max(minX, Math.min(maxX, x));
      }

      if (!showing) {
        tip.style.transition = "none";
        tip.style.width = `${width}px`;
        tip.style.setProperty("--tt-x", `${x}px`);
        void tip.offsetWidth;
        tip.style.transition = "";
      } else {
        tip.style.width = `${width}px`;
        tip.style.setProperty("--tt-x", `${x}px`);
      }

      tip.setAttribute("data-show", "true");
      tip.setAttribute("aria-hidden", "false");
    },
    [hide, suppress]
  );

  useEffect(() => {
    if (suppress) {
      hide();
    }
  }, [suppress, hide]);

  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    const findTrigger = (target: EventTarget | null): HTMLElement | null => {
      if (!(target instanceof Element)) return null;
      const match = target.closest<HTMLElement>("[data-tooltip]");
      return match && group.contains(match) ? match : null;
    };

    const handlePointerOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const trigger = findTrigger(event.target);
      if (trigger && trigger !== activeTriggerRef.current) {
        place(trigger);
      }
    };

    const handlePointerOut = (event: PointerEvent) => {
      const fromTrigger = findTrigger(event.target);
      const toTrigger = findTrigger(event.relatedTarget);
      if (fromTrigger && !toTrigger) {
        hide();
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      const trigger = findTrigger(event.target);
      if (trigger) {
        place(trigger);
      }
    };

    const handleFocusOut = (event: FocusEvent) => {
      const toTrigger = findTrigger(event.relatedTarget);
      if (!toTrigger) {
        hide();
      }
    };

    const handlePointerDown = () => hide();

    group.addEventListener("pointerover", handlePointerOver);
    group.addEventListener("pointerout", handlePointerOut);
    group.addEventListener("pointerleave", hide);
    group.addEventListener("pointerdown", handlePointerDown);
    group.addEventListener("focusin", handleFocusIn);
    group.addEventListener("focusout", handleFocusOut);

    return () => {
      group.removeEventListener("pointerover", handlePointerOver);
      group.removeEventListener("pointerout", handlePointerOut);
      group.removeEventListener("pointerleave", hide);
      group.removeEventListener("pointerdown", handlePointerDown);
      group.removeEventListener("focusin", handleFocusIn);
      group.removeEventListener("focusout", handleFocusOut);
    };
  }, [hide, place]);

  return (
    <div ref={groupRef} className={cn("t-tt-group", className)}>
      {children}
      <span
        ref={tipRef}
        id={tooltipId}
        role="tooltip"
        aria-hidden="true"
        data-show="false"
        className={cn("t-tt", placement === "bottom" && "t-tt--bottom")}
      >
        <span ref={textRef} className="t-tt-text" />
      </span>
    </div>
  );
}

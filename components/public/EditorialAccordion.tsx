"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";

export interface AccordionEntry {
  id: string;
  question: string;
  answer: React.ReactNode;
}

export interface EditorialAccordionProps {
  items: AccordionEntry[];
  defaultOpenId?: string;
  className?: string;
}

/**
 * Hairline-separated monochrome disclosure list powered by `transitions-dev` (`21-accordion`).
 * Uses CSS `grid-template-rows: 0fr -> 1fr` and symmetric vertical chevron flip.
 */
export function EditorialAccordion({
  items,
  defaultOpenId,
  className,
}: EditorialAccordionProps) {
  const [openId, setOpenId] = useState<string | null>(defaultOpenId ?? null);

  return (
    <div className={cn("border-t border-[var(--border-subtle)]", className)}>
      {items.map((item) => {
        const isOpen = openId === item.id;
        const panelId = `accordion-panel-${item.id}`;
        const triggerId = `accordion-trigger-${item.id}`;

        return (
          <div
            key={item.id}
            data-open={isOpen ? "true" : "false"}
            className="t-acc border-b border-[var(--border-subtle)]"
          >
            <button
              id={triggerId}
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenId(isOpen ? null : item.id)}
              className="t-acc-head w-full py-5 flex items-center justify-between gap-6 text-start cursor-pointer group public-focus"
            >
              <span className="text-[15px] sm:text-base font-medium text-[var(--ink-primary)] group-hover:text-[var(--ink-secondary)] transition-colors duration-150">
                {item.question}
              </span>
              <span
                className="t-acc-chevron w-6 h-6 items-center justify-center shrink-0 text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)] transition-colors duration-150"
                aria-hidden="true"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 6.5L8 10.5L12 6.5" />
                </svg>
              </span>
            </button>

            <div
              id={panelId}
              role="region"
              aria-labelledby={triggerId}
              className="t-acc-panel"
            >
              <div className="t-acc-panel-inner">
                <div className="pb-6 pe-8 text-[15px] leading-[1.65] text-[var(--ink-secondary)] public-prose max-w-[65ch]">
                  {item.answer}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

import React from "react";
import { cn } from "@/lib/utils";

export interface EditorialCalloutProps {
  title: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Archival left-rule callout replacing rounded icon boxes.
 */
export function EditorialCallout({
  title,
  children,
  className,
}: EditorialCalloutProps) {
  return (
    <aside
      className={cn(
        "border-l-2 border-[var(--ink-primary)] bg-[var(--surface-subtle)] px-5 py-4 sm:px-6 sm:py-5",
        className
      )}
    >
      <h2 className="text-[15px] font-semibold text-[var(--ink-primary)] tracking-[-0.01em]">
        {title}
      </h2>
      <div className="mt-1.5 text-[14px] leading-[1.65] text-[var(--ink-secondary)] public-prose">
        {children}
      </div>
    </aside>
  );
}

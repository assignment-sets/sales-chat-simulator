"use client";

import React from "react";
import { ArrowUp } from "lucide-react";

/**
 * Restrained scroll-to-top pill control honoring `prefers-reduced-motion`.
 */
export function FooterBackToTop() {
  const handleScrollTop = () => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({
      top: 0,
      behavior: reduce ? "auto" : "smooth",
    });
  };

  return (
    <button
      type="button"
      onClick={handleScrollTop}
      className="public-footer-pill rounded-full h-8 ps-3.5 pe-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-on-dark-secondary)] hover:text-[var(--ink-on-dark-primary)] tap-highlight-none cursor-pointer shrink-0 select-none self-start sm:self-auto"
    >
      <span>Back to top</span>
      <ArrowUp
        size={13}
        strokeWidth={1.75}
        absoluteStrokeWidth
        className="public-footer-back-icon shrink-0"
        aria-hidden="true"
      />
    </button>
  );
}

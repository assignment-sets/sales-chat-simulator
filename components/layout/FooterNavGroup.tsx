"use client";

import React, { useState } from "react";
import Link from "next/link";

export interface FooterNavLinkItem {
  href: string;
  label: string;
}

export interface FooterNavGroupProps {
  id: string;
  title: string;
  links: readonly FooterNavLinkItem[];
  defaultOpenMobile?: boolean;
}

/**
 * Responsive footer navigation column: static heading + link list on `sm+`,
 * collapsing cleanly into a `transitions.dev` `.t-acc` disclosure on `< 640px`.
 */
export function FooterNavGroup({
  id,
  title,
  links,
  defaultOpenMobile = false,
}: FooterNavGroupProps) {
  const [open, setOpen] = useState(defaultOpenMobile);
  const panelId = `footer-panel-${id}`;

  return (
    <div
      className="t-acc footer-nav-acc min-w-0 border-b border-[var(--border-on-dark)] sm:border-b-0"
      data-open={open ? "true" : "false"}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
        className="sm:hidden min-h-11 py-3 w-full flex items-center justify-between gap-3 text-start text-[14px] font-semibold text-[var(--ink-on-dark-primary)] tap-highlight-none cursor-pointer"
      >
        <span>{title}</span>
        <span className="t-acc-chevron shrink-0 text-[var(--ink-on-dark-muted)]" aria-hidden="true">
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3.5 5.25L7 8.75L10.5 5.25" />
          </svg>
        </span>
      </button>

      <h4 className="hidden sm:block text-[14px] font-semibold text-[var(--ink-on-dark-primary)] mb-3.5">
        {title}
      </h4>

      <div id={panelId} className="t-acc-panel">
        <div className="t-acc-panel-inner pb-4 sm:pb-0">
          <ul className="space-y-2.5 text-[14px]">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="public-footer-link rounded-sm">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

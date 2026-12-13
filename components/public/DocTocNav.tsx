"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DocSectionAnchor {
  id: string;
  label: string;
}

export interface SiblingDocLink {
  href: string;
  label: string;
}

export interface DocTocNavProps {
  sections: DocSectionAnchor[];
  siblingGroupTitle?: string;
  siblingLinks?: SiblingDocLink[];
  activeHref?: string;
}

/**
 * Sticky left rail with IntersectionObserver scroll-spy for desktop
 * and a clean disclosure dropdown on mobile.
 */
export function DocTocNav({
  sections,
  siblingGroupTitle,
  siblingLinks,
  activeHref,
}: DocTocNavProps) {
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? "");
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (sections.length === 0 || typeof IntersectionObserver === "undefined") {
      return;
    }

    const elements = sections
      .map((s) => document.getElementById(s.id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible.length > 0 && visible[0].target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-96px 0px -65% 0px",
        threshold: 0,
      }
    );

    for (const el of elements) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [sections]);

  return (
    <>
      {/* Mobile Disclosure (< lg) */}
      {sections.length > 0 && (
        <div className="lg:hidden mb-8 border-y border-[var(--border-subtle)] py-3">
          <button
            type="button"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="w-full flex items-center justify-between text-[14px] font-medium text-[var(--ink-primary)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] public-focus"
          >
            <span>On this page</span>
            <ChevronDown
              className={cn(
                "w-4 h-4 text-[var(--ink-muted)] transition-transform duration-(--acc-chevron) ease-(--acc-ease) motion-reduce:transition-none",
                mobileOpen && "rotate-180"
              )}
              aria-hidden="true"
            />
          </button>

          {mobileOpen && (
            <nav aria-label="On this page" className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-2">
              {sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "block py-1 text-[14px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] public-focus",
                    activeId === section.id
                      ? "font-medium text-[var(--ink-primary)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  )}
                >
                  {section.label}
                </a>
              ))}
            </nav>
          )}
        </div>
      )}

      {/* Desktop Sticky Rail (>= lg) */}
      <aside className="hidden lg:block w-[220px] shrink-0 lg:sticky lg:top-[88px] lg:self-start">
        <div className="space-y-8">
          {sections.length > 0 && (
            <nav aria-label="On this page" className="space-y-2.5">
              <div className="text-[13px] font-medium text-[var(--ink-primary)]">
                On this page
              </div>
              <ul className="space-y-1.5 border-l border-[var(--border-subtle)]">
                {sections.map((section) => {
                  const isActive = activeId === section.id;
                  return (
                    <li key={section.id}>
                      <a
                        href={`#${section.id}`}
                        className={cn(
                          "block -ml-px border-l py-1 pl-3.5 text-[13px] leading-[1.45] transition-colors duration-150 public-focus",
                          isActive
                            ? "border-[var(--ink-primary)] font-medium text-[var(--ink-primary)]"
                            : "border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                        )}
                      >
                        {section.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}

          {siblingLinks && siblingLinks.length > 0 && (
            <nav
              aria-label={siblingGroupTitle || "Related documents"}
              className="space-y-2.5 pt-6 border-t border-[var(--border-subtle)]"
            >
              {siblingGroupTitle && (
                <div className="text-[13px] font-medium text-[var(--ink-primary)]">
                  {siblingGroupTitle}
                </div>
              )}
              <ul className="space-y-1.5">
                {siblingLinks.map((link) => {
                  const isCurrent = activeHref === link.href;
                  return (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className={cn(
                          "block py-1 text-[13px] leading-[1.45] transition-colors duration-150 public-focus",
                          isCurrent
                            ? "font-medium text-[var(--ink-primary)]"
                            : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                        )}
                      >
                        {link.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}
        </div>
      </aside>
    </>
  );
}

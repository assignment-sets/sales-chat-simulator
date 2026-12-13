import React from "react";
import Link from "next/link";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicMotionProvider } from "@/components/public/PublicMotionProvider";
import {
  DocTocNav,
  type DocSectionAnchor,
  type SiblingDocLink,
} from "@/components/public/DocTocNav";

export type DocNavGroup = "trust" | "legal" | "none";

const TRUST_LINKS: SiblingDocLink[] = [
  { href: "/security", label: "Security overview" },
  { href: "/subprocessors", label: "Subprocessors" },
  { href: "/acceptable-use", label: "Acceptable use policy" },
  { href: "/privacy", label: "Privacy policy" },
];

const LEGAL_LINKS: SiblingDocLink[] = [
  { href: "/privacy", label: "Privacy policy" },
  { href: "/terms", label: "Terms of service" },
  { href: "/cookies", label: "Cookie policy" },
  { href: "/refund", label: "Refund policy" },
  { href: "/acceptable-use", label: "Acceptable use" },
];

export interface StickyDocShellProps {
  title: string;
  subtitle: string;
  lastUpdated?: string;
  sections?: DocSectionAnchor[];
  navGroup?: DocNavGroup;
  currentPath?: string;
  children: React.ReactNode;
}

/**
 * Sticky two-column reference shell for documentation, trust, and legal pages.
 */
export function StickyDocShell({
  title,
  subtitle,
  lastUpdated,
  sections = [],
  navGroup = "none",
  currentPath,
  children,
}: StickyDocShellProps) {
  const siblingLinks =
    navGroup === "trust"
      ? TRUST_LINKS
      : navGroup === "legal"
        ? LEGAL_LINKS
        : undefined;

  const siblingGroupTitle =
    navGroup === "trust"
      ? "Trust center"
      : navGroup === "legal"
        ? "Legal documents"
        : undefined;

  return (
    <PublicMotionProvider>
      <div className="public-surface min-h-screen flex flex-col">
        <PublicHeader />

        <main className="flex-1 w-full max-w-[1200px] mx-auto px-5 sm:px-8 pt-12 sm:pt-16 pb-20">
          {/* Document Masthead */}
          <header className="pb-10 mb-10 border-b border-[var(--border-subtle)] max-w-[78ch]">
            <h1 className="public-heading text-[32px] sm:text-[44px] font-semibold tracking-[-0.025em] leading-[1.08] text-[var(--ink-primary)]">
              {title}
            </h1>
            <p className="public-prose mt-3.5 text-[17px] sm:text-[18px] leading-[1.55] text-[var(--ink-secondary)] max-w-[58ch]">
              {subtitle}
            </p>
            {lastUpdated && (
              <p className="mt-4 text-[13px] text-[var(--ink-muted)]">
                Last updated {lastUpdated}
              </p>
            )}
          </header>

          {/* 2-Column Sticky TOC + Reading Column */}
          <div className="flex flex-col lg:flex-row lg:items-start gap-8 lg:gap-14">
            {(sections.length > 0 || (siblingLinks && siblingLinks.length > 0)) && (
              <DocTocNav
                sections={sections}
                siblingGroupTitle={siblingGroupTitle}
                siblingLinks={siblingLinks}
                activeHref={currentPath}
              />
            )}

            <article className="flex-1 min-w-0 max-w-[68ch] space-y-10 text-[16px] leading-[1.68] text-[var(--ink-secondary)] public-prose">
              {children}

              {siblingLinks && siblingLinks.length > 0 && (
                <div className="lg:hidden pt-8 border-t border-[var(--border-subtle)]">
                  <div className="text-[13px] font-medium text-[var(--ink-primary)] mb-3">
                    {siblingGroupTitle}
                  </div>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {siblingLinks.map((link) => (
                      <Link
                        key={link.href}
                        href={link.href}
                        className="text-[14px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] underline underline-offset-4 decoration-[var(--border-default)] public-focus"
                      >
                        {link.label}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </article>
          </div>
        </main>

        <PublicFooter />
      </div>
    </PublicMotionProvider>
  );
}

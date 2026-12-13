import React from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { LearnMoreChevron } from "@/components/public/transitions";
import { FooterBackToTop } from "@/components/layout/FooterBackToTop";
import { FooterContactButton } from "@/components/layout/FooterContactButton";
import {
  FooterNavGroup,
  type FooterNavLinkItem,
} from "@/components/layout/FooterNavGroup";
import { FooterWordmark } from "@/components/layout/FooterWordmark";

const PRODUCT_LINKS: readonly FooterNavLinkItem[] = [
  { href: "/pricing", label: "Pricing" },
  { href: "/docs", label: "Documentation" },
  { href: "/changelog", label: "Changelog" },
  { href: "/support", label: "Support & Help" },
];

const TRUST_LINKS: readonly FooterNavLinkItem[] = [
  { href: "/security", label: "Security Overview" },
  { href: "/subprocessors", label: "Subprocessors" },
  { href: "/acceptable-use", label: "Acceptable Use Policy" },
  { href: "/privacy", label: "Privacy Policy" },
];

const LEGAL_LINKS: readonly FooterNavLinkItem[] = [
  { href: "/terms", label: "Terms of Service" },
  { href: "/cookies", label: "Cookie Policy" },
  { href: "/refund", label: "Refund Policy" },
  { href: "/about", label: "About Us" },
];

export function PublicFooter({ landing = false }: { landing?: boolean }) {
  return (
    <footer className="public-footer-surface">
      <div aria-hidden="true" className="public-footer-top-hairline" />

      {/* Architectural hairline grid on deep ink */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        <svg
          className="h-full w-full stroke-[var(--ink-on-dark-primary)] opacity-[0.045] archival-grid-mask"
          aria-hidden="true"
        >
          <defs>
            <pattern
              id="footer-archival-grid"
              width="48"
              height="48"
              patternUnits="userSpaceOnUse"
            >
              <path d="M 48 0 L 0 0 0 48" fill="none" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#footer-archival-grid)" />
        </svg>
      </div>

      <div className="relative max-w-[1200px] mx-auto px-5 sm:px-8 pt-14 sm:pt-18 pb-[max(2rem,env(safe-area-inset-bottom))]">
        {/* Editorial 12-col Directory */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
          {/* Brand & Contact Column */}
          <div className="lg:col-span-5 space-y-5 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 font-semibold text-[var(--ink-on-dark-primary)] text-[16px] tracking-[-0.02em] rounded-md"
            >
              <BrandLogo variant="white" size={28} className="shrink-0" ariaHidden />
              <span>Chat2Sell</span>
            </Link>

            <p className="text-[14px] text-[var(--ink-on-dark-secondary)] leading-[1.6] max-w-[32ch]">
              Live sales chat simulations and turn-by-turn objection coaching for revenue teams.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <FooterContactButton />
              {!landing && (
                <Link
                  href="/login"
                  className="t-learn inline-flex items-center gap-1 text-[13px] font-medium text-[var(--accent-text-on-ink)] hover:text-[var(--ink-on-dark-primary)] transition-colors duration-(--duration-quick) ease-(--ease-out) rounded-sm whitespace-nowrap"
                >
                  <span>Start practicing free</span>
                  <LearnMoreChevron />
                </Link>
              )}
            </div>
          </div>

          {/* Navigation Directory */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-0 sm:gap-8 min-w-0 border-t border-[var(--border-on-dark)] sm:border-t-0">
            <FooterNavGroup
              id="product"
              title="Product"
              links={PRODUCT_LINKS}
              defaultOpenMobile
            />
            <FooterNavGroup
              id="trust"
              title="Trust & Security"
              links={TRUST_LINKS}
            />
            <FooterNavGroup
              id="legal"
              title="Legal"
              links={LEGAL_LINKS}
            />
          </div>
        </div>

        {/* Monumental Baseline Wordmark */}
        <FooterWordmark />

        {/* Colophon Bottom Bar */}
        <div className="pt-6 border-t border-[var(--border-on-dark)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[var(--ink-on-dark-muted)]">
            <span>© {new Date().getFullYear()} Chat2Sell</span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="w-full sm:w-auto flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span>Playbooks stay private</span>
              <span aria-hidden="true">·</span>
              <span>Zero model training</span>
            </span>
          </div>

          <FooterBackToTop />
        </div>
      </div>
    </footer>
  );
}

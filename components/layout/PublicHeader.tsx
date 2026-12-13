"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { PublicCtaLink } from "@/components/public/PublicCtaLink";
import { cn } from "@/lib/utils";
import "./public-header.css";

const NAV_LINKS = [
  { href: "/pricing", label: "Pricing" },
  { href: "/docs", label: "Playbook" },
  { href: "/changelog", label: "Changelog" },
  { href: "/security", label: "Security" },
] as const;

export interface PublicHeaderProps {
  activePath?: string;
  /** Let the first section run underneath the resting navbar (hero wash shows through). */
  overlay?: boolean;
}

type Indicator = { x: number; w: number; visible: boolean };

/**
 * Public navbar. At the top of the page it sits flush and transparent on the
 * content grid; once the page scrolls it splits into three detached, opaque
 * floating bubbles (brand left, nav center, actions right).
 */
export function PublicHeader({ activePath, overlay = false }: PublicHeaderProps = {}) {
  const routePath = usePathname();
  const pathname = activePath ?? routePath;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [indicator, setIndicator] = useState<Indicator>({ x: 0, w: 0, visible: false });
  const [indicatorReady, setIndicatorReady] = useState(false);

  const activeHref = NAV_LINKS.find(
    (l) => pathname === l.href || pathname?.startsWith(`${l.href}/`)
  )?.href;

  const moveIndicatorTo = useCallback((href?: string) => {
    const el = href ? linkRefs.current[href] : null;
    if (!el) {
      setIndicator((prev) => ({ ...prev, visible: false }));
      return;
    }
    setIndicator({ x: el.offsetLeft, w: el.offsetWidth, visible: true });
  }, []);

  // Rest the pill on the active route (no animation on first paint).
  useLayoutEffect(() => {
    moveIndicatorTo(activeHref);
    const id = requestAnimationFrame(() => setIndicatorReady(true));
    return () => cancelAnimationFrame(id);
  }, [activeHref, moveIndicatorTo]);

  useEffect(() => {
    const onResize = () => moveIndicatorTo(activeHref);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [activeHref, moveIndicatorTo]);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled((prev) => (prev ? y > 8 : y > 16));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    const onResize = () => window.innerWidth >= 768 && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [mobileOpen]);

  const elevated = scrolled || mobileOpen;

  const handleBrandClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    setMobileOpen(false);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (pathname === "/") {
      e.preventDefault();
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    }
  };

  return (
    <header
      className={cn("pub-nav-shell", overlay && "pub-nav-shell--overlay")}
      data-elevated={elevated ? "true" : "false"}
    >
      {/* Keep scrim directly under <header> so container-type on track-wrap does not trap fixed positioning */}
      <div
        aria-hidden="true"
        className="pub-nav-scrim md:hidden"
        data-open={mobileOpen ? "true" : "false"}
        onClick={() => setMobileOpen(false)}
      />

      <div className="pub-nav-track-wrap">
        <div className="pub-nav-bar">
          {/* Left bubble: Wordmark */}
          <Link
            href="/"
            scroll
            onClick={handleBrandClick}
            aria-label="Chat2Sell home"
            className="pub-nav-bubble pub-nav-bubble--brand inline-flex items-center font-semibold text-[15px] tracking-[-0.02em] text-[var(--ink-primary)] whitespace-nowrap shrink-0 public-focus"
          >
            <BrandLogo variant="icon" size={30} className="shrink-0" priority ariaHidden />
            <span className="pub-nav-wordmark">Chat2Sell</span>
          </Link>

          {/* Center bubble: Desktop link group with sliding pill */}
          <nav
            aria-label="Main navigation"
            className="hidden md:flex pub-nav-bubble pub-nav-bubble--nav"
          >
            <div
              className="pub-nav-links"
              onMouseLeave={() => moveIndicatorTo(activeHref)}
            >
              <span
                aria-hidden="true"
                className={cn("pub-nav-pill", indicatorReady && "is-ready")}
                style={{
                  transform: `translateX(${indicator.x}px)`,
                  width: indicator.w,
                  opacity: indicator.visible ? 1 : 0,
                }}
              />
              {NAV_LINKS.map((item) => {
                const isActive = item.href === activeHref;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    ref={(el) => {
                      linkRefs.current[item.href] = el;
                    }}
                    aria-current={isActive ? "page" : undefined}
                    onMouseEnter={() => moveIndicatorTo(item.href)}
                    onFocus={() => moveIndicatorTo(item.href)}
                    onBlur={() => moveIndicatorTo(activeHref)}
                    className={cn("pub-nav-link public-focus", isActive && "is-active")}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </nav>

          {/* Right bubble: Actions + Mobile toggle */}
          <div className="pub-nav-bubble pub-nav-bubble--actions">
            <Link
              href="/login"
              className="pub-nav-signin hidden md:inline-flex items-center h-9 px-3.5 text-[14px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] whitespace-nowrap transition-colors duration-150 public-focus rounded-full"
            >
              Sign in
            </Link>
            <PublicCtaLink href="/register" variant="ink" size="sm">
              Start free
            </PublicCtaLink>

            <button
              type="button"
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              aria-controls="pub-nav-sheet"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="pub-nav-menu-btn md:hidden inline-flex items-center justify-center w-9 h-9 rounded-full text-[var(--ink-primary)] transition-colors duration-150 cursor-pointer public-focus"
            >
              <span className="t-icon-swap" data-state={mobileOpen ? "b" : "a"} aria-hidden="true">
                <span className="t-icon" data-icon="a">
                  <Menu size={18} strokeWidth={1.75} absoluteStrokeWidth />
                </span>
                <span className="t-icon" data-icon="b">
                  <X size={18} strokeWidth={1.75} absoluteStrokeWidth />
                </span>
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile sheet: floats under the bubbles as its own card */}
      <div
        id="pub-nav-sheet"
        className="pub-nav-sheet md:hidden"
        data-open={mobileOpen ? "true" : "false"}
        inert={!mobileOpen}
      >
        <nav aria-label="Mobile navigation" className="p-2">
          {NAV_LINKS.map((item) => {
            const isActive = item.href === activeHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center h-12 px-4 rounded-xl text-[16px] font-medium transition-colors duration-150 public-focus",
                  isActive
                    ? "bg-[var(--surface-subtle)] text-[var(--ink-primary)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-[var(--border-subtle)] p-2">
          <Link
            href="/login"
            onClick={() => setMobileOpen(false)}
            className="flex items-center justify-center h-11 rounded-xl text-[15px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 public-focus"
          >
            Sign in
          </Link>
        </div>
      </div>
    </header>
  );
}

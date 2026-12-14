"use client";

import "./app-glass.css";
import React, { useCallback, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { LayoutDashboard, MessageSquare, Settings } from "lucide-react";
import { Organization, OrganizationMembership, OrgRole } from "@/lib/tenant";
import { OrgSwitcher } from "@/components/org/OrgSwitcher";
import { cn } from "@/lib/utils";

export type MobileDockTab = "practice" | "dashboard" | "settings";

export function resolveMobileDockTab(
  pathname: string | null | undefined,
  navTarget: string | null,
  isDashboard: boolean
): MobileDockTab | null {
  if (navTarget === "/dashboard") return "dashboard";
  if (navTarget === "/chats") return "practice";
  if (navTarget === "/settings") return "settings";

  if (pathname) {
    if (pathname.startsWith("/dashboard")) return "dashboard";
    if (pathname.startsWith("/chats")) return "practice";
    if (pathname.startsWith("/settings")) return "settings";
    return null;
  }

  return isDashboard ? "dashboard" : "practice";
}

export interface MobileBottomDockProps {
  activeTab: MobileDockTab | null;
  showDashboard: boolean;
  hasPassword?: boolean;
  activeOrg?: Organization;
  activeRole?: OrgRole;
  organizations?: OrganizationMembership[];
  onNavigate: (
    e: React.MouseEvent,
    target: "/chats" | "/dashboard" | "/settings"
  ) => void;
}

/**
 * Sleek floating mobile bottom navigation capsule (< 640px).
 * Spreads primary workspace destinations evenly across a slim full-width pill:
 * Practice, Dashboard (owners/admins), Organization Switcher (upward popover), and Settings.
 */
export function MobileBottomDock({
  activeTab,
  showDashboard,
  hasPassword = true,
  activeOrg,
  activeRole,
  organizations = [],
  onNavigate,
}: MobileBottomDockProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<Record<MobileDockTab, HTMLAnchorElement | null>>({
    practice: null,
    dashboard: null,
    settings: null,
  });
  const activeTabRef = useRef<MobileDockTab | null>(activeTab);
  const prevRenderedTabRef = useRef<MobileDockTab | null>(activeTab);

  const hasOrgs = Boolean(activeOrg && organizations.length > 0);
  const slotCount =
    2 + (showDashboard ? 1 : 0) + (hasOrgs ? 1 : 0);

  const movePillTo = useCallback((tab: MobileDockTab | null, animate: boolean) => {
    const pill = pillRef.current;
    if (!pill) return;

    if (!tab) {
      pill.style.opacity = "0";
      return;
    }

    const el = tabRefs.current[tab];
    if (!el) {
      pill.style.opacity = "0";
      return;
    }

    const applyGeometry = () => {
      pill.style.opacity = "1";
      pill.style.transform = `translateX(${el.offsetLeft}px)`;
      pill.style.width = `${el.offsetWidth}px`;
      pill.style.height = `${el.offsetHeight}px`;
      pill.style.top = `${el.offsetTop}px`;
    };

    if (!animate) {
      const prev = pill.style.transition;
      pill.style.transition = "none";
      applyGeometry();
      void pill.offsetWidth;
      pill.style.transition = prev;
    } else {
      applyGeometry();
    }
  }, []);

  useLayoutEffect(() => {
    const hadPreviousTab = prevRenderedTabRef.current !== null;
    prevRenderedTabRef.current = activeTab;
    activeTabRef.current = activeTab;
    movePillTo(activeTab, hadPreviousTab && activeTab !== null);
  }, [activeTab, showDashboard, hasOrgs, movePillTo]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    const handleResize = () => movePillTo(activeTabRef.current, false);
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(handleResize)
        : null;

    observer?.observe(bar);
    window.addEventListener("resize", handleResize);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, [movePillTo]);

  const gridColsClass =
    slotCount === 4
      ? "grid-cols-4"
      : slotCount === 3
        ? "grid-cols-3"
        : "grid-cols-2";

  const isPracticeActive = activeTab === "practice";
  const isDashboardActive = activeTab === "dashboard";
  const isSettingsActive = activeTab === "settings";

  return (
    <nav
      aria-label="Mobile workspace navigation"
      className="sm:hidden fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4 pointer-events-none"
    >
      {/* Non-filtered outer wrapper so upward OrgSwitcher popover aligns to full capsule width */}
      <div className="relative w-full max-w-[22rem] pointer-events-auto">
        <div
          aria-hidden="true"
          className="app-glass-pill absolute inset-0 rounded-full pointer-events-none"
        />

        <div
          ref={barRef}
          className={cn(
            "t-tabs t-tabs--dock relative z-10 w-full grid items-center border-0",
            gridColsClass
          )}
        >
          <span
            ref={pillRef}
            aria-hidden="true"
            className={cn(
              "t-tabs-pill border-0",
              activeTab === null && "opacity-0"
            )}
          />

          {/* 1. Practice */}
          <Link
            ref={(el) => {
              tabRefs.current.practice = el;
            }}
            href="/chats"
            aria-label="Practice"
            title="Practice"
            aria-current={isPracticeActive ? "page" : undefined}
            aria-selected={isPracticeActive}
            onClick={(e) => onNavigate(e, "/chats")}
            className="t-tab tap-highlight-none app-focus inline-flex items-center justify-center w-full select-none"
          >
            <MessageSquare
              size={19}
              strokeWidth={isPracticeActive ? 2 : 1.75}
              absoluteStrokeWidth
              fill={isPracticeActive ? "currentColor" : "none"}
              fillOpacity={isPracticeActive ? 0.16 : 0}
              aria-hidden="true"
              className="shrink-0 transition-colors duration-150"
            />
            <span className="sr-only">Practice</span>
          </Link>

          {/* 2. Dashboard (Owners & Admins) */}
          {showDashboard && (
            <Link
              ref={(el) => {
                tabRefs.current.dashboard = el;
              }}
              href="/dashboard"
              aria-label="Dashboard"
              title="Dashboard"
              aria-current={isDashboardActive ? "page" : undefined}
              aria-selected={isDashboardActive}
              onClick={(e) => onNavigate(e, "/dashboard")}
              className="t-tab tap-highlight-none app-focus inline-flex items-center justify-center w-full select-none"
            >
              <LayoutDashboard
                size={19}
                strokeWidth={isDashboardActive ? 2 : 1.75}
                absoluteStrokeWidth
                fill={isDashboardActive ? "currentColor" : "none"}
                fillOpacity={isDashboardActive ? 0.16 : 0}
                aria-hidden="true"
                className="shrink-0 transition-colors duration-150"
              />
              <span className="sr-only">Dashboard</span>
            </Link>
          )}

          {/* 3. Organization Switcher (Upward Popover) */}
          {hasOrgs && activeOrg && (
            <OrgSwitcher
              currentOrg={activeOrg}
              currentRole={activeRole}
              organizations={organizations}
              variant="dock"
            />
          )}

          {/* 4. Settings */}
          <Link
            ref={(el) => {
              tabRefs.current.settings = el;
            }}
            href={hasPassword ? "/settings" : "/settings?section=security"}
            aria-label="Settings"
            title="Settings"
            aria-current={isSettingsActive ? "page" : undefined}
            aria-selected={isSettingsActive}
            onClick={(e) => onNavigate(e, "/settings")}
            className="t-tab tap-highlight-none app-focus inline-flex items-center justify-center w-full select-none"
          >
            <span className="relative inline-flex items-center justify-center">
              <Settings
                size={19}
                strokeWidth={isSettingsActive ? 2 : 1.75}
                absoluteStrokeWidth
                aria-hidden="true"
                className="shrink-0 transition-colors duration-150"
              />
              {!hasPassword && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -end-0.5 size-1.5 rounded-full bg-[var(--accent-indicator)]"
                />
              )}
            </span>
            <span className="sr-only">Settings</span>
          </Link>
        </div>
      </div>
    </nav>
  );
}

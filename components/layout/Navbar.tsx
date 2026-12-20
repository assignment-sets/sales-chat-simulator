"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Loader } from "@/components/ui/Loader";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { OrgSwitcher } from "@/components/org/OrgSwitcher";
import { UserProfileMenu } from "@/components/layout/UserProfileMenu";
import { NavbarModeSwitcher, NavbarMode } from "@/components/layout/NavbarModeSwitcher";
import {
  MobileBottomDock,
  resolveMobileDockTab,
} from "@/components/layout/MobileBottomDock";
import { Organization, OrganizationMembership, OrgRole } from "@/lib/tenant";
import { cn } from "@/lib/utils";

export interface NavbarProps {
  userEmail?: string;
  userName?: string;
  hasPassword?: boolean;
  onToggleSidebar?: () => void;
  isSidebarOpen?: boolean;
  activeOrg?: Organization;
  activeRole?: OrgRole;
  organizations?: OrganizationMembership[];
  isDashboard?: boolean;
  /** Float transparently over the page canvas (used exclusively on `/chats`). */
  floating?: boolean;
}

export function resolveNavbarMode(
  pathname: string | null | undefined,
  navTarget: string | null,
  isDashboard: boolean
): NavbarMode | null {
  if (navTarget === "/dashboard") return "dashboard";
  if (navTarget === "/chats") return "practice";

  if (pathname) {
    if (pathname.startsWith("/dashboard")) return "dashboard";
    if (pathname.startsWith("/chats")) return "practice";
    return null;
  }

  return isDashboard ? "dashboard" : "practice";
}

export function Navbar({
  userEmail,
  userName,
  hasPassword = true,
  onToggleSidebar,
  isSidebarOpen = false,
  activeOrg,
  activeRole,
  organizations,
  isDashboard = false,
  floating = false,
}: NavbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isNavPending, startNavTransition] = useTransition();
  const [navTarget, setNavTarget] = useState<string | null>(null);

  const showModeSwitcher = Boolean(
    activeRole && (activeRole === "owner" || activeRole === "admin")
  );
  const hasOrgSwitcher = Boolean(
    activeOrg && activeRole && organizations && organizations.length > 0
  );
  const mobileFloating = floating || pathname === "/dashboard" || pathname === "/settings";
  const activeMode = resolveNavbarMode(pathname, navTarget, isDashboard);
  const activeMobileTab = resolveMobileDockTab(pathname, navTarget, isDashboard);

  // Reset optimistic target once the route matches the intended destination
  useEffect(() => {
    if (!navTarget) return;
    const onDashboard = pathname ? pathname.startsWith("/dashboard") : isDashboard;
    const onPractice = pathname ? pathname.startsWith("/chats") : !isDashboard;
    const onSettings = pathname ? pathname.startsWith("/settings") : false;
    if (
      (navTarget === "/dashboard" && onDashboard) ||
      (navTarget === "/chats" && onPractice) ||
      (navTarget === "/settings" && onSettings)
    ) {
      setNavTarget(null);
    }
  }, [pathname, isDashboard, navTarget]);

  // Safety timeout in case client navigation is interrupted or hangs
  useEffect(() => {
    if (!navTarget) return;
    const timer = setTimeout(() => {
      setNavTarget(null);
    }, 10000);
    return () => clearTimeout(timer);
  }, [navTarget]);

  const handleModeSwitch = (
    e: React.MouseEvent,
    target: "/chats" | "/dashboard" | "/settings"
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    const alreadyAtTarget =
      (target === "/dashboard" && activeMobileTab === "dashboard") ||
      (target === "/chats" && activeMobileTab === "practice" && pathname === "/chats") ||
      (target === "/settings" && activeMobileTab === "settings");

    if (alreadyAtTarget) {
      e.preventDefault();
      return;
    }

    e.preventDefault();
    setNavTarget(target);
    const href =
      target === "/settings" && !hasPassword
        ? "/settings?section=security"
        : target;
    startNavTransition(() => {
      router.push(href);
    });
  };

  return (
    <>
      <header
        className={cn(
          "h-14 z-30 lg:z-40 px-3.5 sm:px-5",
          floating
            ? "absolute inset-x-0 top-0 bg-transparent border-b-0 pointer-events-none"
            : "border-b border-transparent sm:border-[var(--border-subtle)] bg-[var(--surface-canvas)] sticky top-0",
          mobileFloating &&
            "max-sm:top-[calc(0.75rem+env(safe-area-inset-top))] max-sm:bg-transparent max-sm:border-0 max-sm:pointer-events-none",
          mobileFloating && !floating && "max-sm:mt-[env(safe-area-inset-top)]",
          showModeSwitcher
            ? "flex items-center justify-between gap-2 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-4"
            : "flex items-center justify-between gap-2"
        )}
      >
        {/* Leading + (Mobile-Centered) Workspace Zone */}
        <div className="flex-1 min-w-0 grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-2 sm:flex sm:flex-initial sm:items-center sm:gap-2.5">
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 pointer-events-auto">
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label={isSidebarOpen ? "Close sidebar" : "Open sidebar"}
                title={isSidebarOpen ? "Close sidebar" : "Open sidebar"}
                className="lg:hidden size-10 sm:size-9 inline-flex items-center justify-center rounded-full bg-[var(--surface-canvas)] surface-card-interactive text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0 app-focus tap-highlight-none"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 18 18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  aria-hidden="true"
                  className="rtl:-scale-x-100"
                >
                  <path d="M3 6.25H15" />
                  <path d="M3 11.75H11" />
                </svg>
              </button>
            )}

            <Link
              href="/chats"
              onClick={(e) => handleModeSwitch(e, "/chats")}
              aria-label="Chat2Sell Practice"
              className={cn(
                "items-center gap-2 select-none shrink-0 app-focus tap-highlight-none [&_svg]:shrink-0",
                onToggleSidebar
                  ? "hidden sm:inline-flex rounded-lg"
                  : "inline-flex size-10 sm:size-auto justify-center sm:justify-start rounded-full sm:rounded-lg",
                mobileFloating && !onToggleSidebar &&
                  "max-sm:bg-[var(--surface-canvas)] max-sm:shadow-[var(--shadow-surface)]"
              )}
            >
              <BrandLogo
                variant="icon"
                size={30}
                className="w-7 h-7 sm:w-[30px] sm:h-[30px] shrink-0"
                priority
                ariaHidden
              />
              <span
                className={cn(
                  "font-semibold text-[0.9375rem] tracking-[-0.02em] leading-none text-[var(--ink-primary)] whitespace-nowrap",
                  showModeSwitcher ? "hidden lg:inline" : "hidden sm:inline"
                )}
              >
                Chat2Sell
              </span>
            </Link>

            {hasOrgSwitcher && activeOrg && activeRole && organizations && (
              <span
                aria-hidden="true"
                className="hidden sm:inline text-[var(--border-default)] text-sm font-normal select-none shrink-0 px-0.5"
              >
                /
              </span>
            )}
          </div>

          {hasOrgSwitcher && activeOrg && activeRole && organizations && (
            <div className="min-w-0 max-w-full flex items-center justify-self-center sm:justify-self-auto pointer-events-auto">
              {!mobileFloating && (
                <span
                  title={activeOrg.name}
                  className="sm:hidden max-w-[200px] truncate text-[0.875rem] font-semibold leading-none text-[var(--ink-primary)] select-none"
                >
                  <bdi>{activeOrg.name}</bdi>
                </span>
              )}
              <div className="hidden sm:flex min-w-0 max-w-full items-center">
                <OrgSwitcher
                  currentOrg={activeOrg}
                  currentRole={activeRole}
                  organizations={organizations}
                />
              </div>
            </div>
          )}
        </div>

        {/* Center Zone: Inline Sliding Mode Switcher on sm+ (Owners & Admins) */}
        {showModeSwitcher && (
          <div className="hidden sm:flex items-center justify-center shrink-0 pointer-events-auto">
            <NavbarModeSwitcher
              activeMode={activeMode}
              onModeSelect={handleModeSwitch}
              variant="inline"
            />
          </div>
        )}

        {/* Trailing Zone: User Profile Menu */}
        <div className="w-10 sm:w-auto flex items-center justify-end gap-2 shrink-0 pointer-events-auto">
          {(userName || userEmail) && (
            <UserProfileMenu
              userName={userName}
              userEmail={userEmail}
              hasPassword={hasPassword}
            />
          )}
        </div>
      </header>

      {/* Practice / Dashboard Mode Transition Loader Overlay (outside header stacking context) */}
      {(isNavPending || navTarget !== null) && <Loader overlay size="md" />}

      {/* Sleek Floating Mobile Bottom Dock (< 640px) */}
      <MobileBottomDock
        activeTab={activeMobileTab}
        showDashboard={showModeSwitcher}
        hasPassword={hasPassword}
        activeOrg={activeOrg}
        activeRole={activeRole}
        organizations={organizations}
        onNavigate={handleModeSwitch}
      />
    </>
  );
}

"use client";

import React, { useState, useRef, useTransition, useCallback } from "react";
import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { DropdownSurface } from "@/components/ui/DropdownSurface";
import { logout } from "@/app/auth/actions";
import { cn } from "@/lib/utils";
import { ChevronDown, Settings, HelpCircle, LogOut } from "lucide-react";

export interface UserProfileMenuProps {
  userEmail?: string;
  userName?: string;
  hasPassword?: boolean;
}

export function UserProfileMenu({
  userEmail = "",
  userName = "",
  hasPassword = true,
}: UserProfileMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSignOutPending, startSignOutTransition] = useTransition();

  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const closeMenu = useCallback(() => {
    setIsOpen(false);
  }, []);

  const displayName = userName || (userEmail ? userEmail.split("@")[0] : "Account");

  const handleSignOut = () => {
    startSignOutTransition(async () => {
      await logout();
    });
  };

  return (
    <div className="relative inline-block text-start" ref={menuRef}>
      {/* Concentric Profile Trigger Pill */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={`Account menu for ${displayName}`}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={cn(
          "size-10 sm:w-auto sm:h-9 rounded-full p-0 sm:ps-1 sm:pe-2.5 gap-0 sm:gap-2 inline-flex items-center justify-center",
          "text-[0.8125rem] font-medium leading-none transition-colors duration-150 cursor-pointer select-none border",
          "app-focus tap-highlight-none",
          isOpen
            ? "bg-[var(--surface-subtle)] text-[var(--ink-primary)] border-transparent sm:border-[var(--border-default)] max-sm:ring-2 max-sm:ring-[var(--border-default)]"
            : "text-[var(--ink-secondary)] border-transparent sm:hover:border-[var(--border-subtle)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
        )}
      >
        <Avatar name={displayName} size="sm" variant="ink" className="w-8 h-8 sm:w-7 sm:h-7" />
        <span className="hidden sm:inline max-w-[136px] lg:max-w-[164px] truncate text-[var(--ink-primary)]">
          <bdi>{displayName}</bdi>
        </span>
        <span
          className="t-acc hidden sm:inline-flex shrink-0"
          data-open={isOpen ? "true" : "false"}
          aria-hidden="true"
        >
          <span className="t-acc-chevron text-[var(--ink-muted)]">
            <ChevronDown size={14} strokeWidth={1.75} absoluteStrokeWidth />
          </span>
        </span>
      </button>

      {/* Profile Dropdown Card */}
      <DropdownSurface
        isOpen={isOpen}
        onClose={closeMenu}
        containerRef={menuRef}
        triggerRef={triggerRef}
        origin="top-right"
        align="end"
        widthClassName="sm:w-72"
        ariaLabel="Account menu"
      >
        {/* User Identity Card (concentric 10px inside 16px - 6px padding) */}
        <div className="p-2.5 rounded-[10px] bg-[var(--surface-subtle)] flex items-center gap-2.5">
          <Avatar name={displayName} size="md" variant="ink" />
          <div className="min-w-0 flex-1">
            <span className="text-[0.875rem] font-semibold leading-[1.3] text-[var(--ink-primary)] block truncate">
              <bdi>{displayName}</bdi>
            </span>
            {userEmail && (
              <p
                className="text-xs leading-[1.4] text-[var(--ink-muted)] truncate"
                title={userEmail}
              >
                <bdi>{userEmail}</bdi>
              </p>
            )}
          </div>
        </div>

        {/* Account Actions */}
        <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] space-y-0.5">
          {/* Settings */}
          <Link
            href={hasPassword ? "/settings" : "/settings?section=security"}
            onClick={() => setIsOpen(false)}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[0.8125rem] leading-[1.35] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none"
          >
            <div className="flex items-center gap-2">
              <Settings
                size={15}
                strokeWidth={1.5}
                absoluteStrokeWidth
                aria-hidden="true"
                className="text-[var(--ink-muted)] shrink-0"
              />
              <span>Settings</span>
            </div>
            {!hasPassword && (
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)] shrink-0">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[var(--accent-indicator)] shrink-0"
                  aria-hidden="true"
                />
                <span>Set password</span>
              </span>
            )}
          </Link>

          {/* Help & Support */}
          <Link
            href="/support"
            onClick={() => setIsOpen(false)}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] text-[0.8125rem] leading-[1.35] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none"
          >
            <HelpCircle
              size={15}
              strokeWidth={1.5}
              absoluteStrokeWidth
              aria-hidden="true"
              className="text-[var(--ink-muted)] shrink-0"
            />
            <span>Help &amp; Support</span>
          </Link>
        </div>

        {/* Sign Out */}
        <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSignOutPending}
            className="group w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] text-[0.8125rem] leading-[1.35] text-[var(--ink-secondary)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-surface-subtle)] transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none"
          >
            <LogOut
              size={15}
              strokeWidth={1.5}
              absoluteStrokeWidth
              aria-hidden="true"
              className="text-[var(--ink-muted)] group-hover:text-[var(--danger-text)] transition-colors duration-150 shrink-0"
            />
            <span>{isSignOutPending ? "Signing out…" : "Sign Out"}</span>
          </button>
        </div>
      </DropdownSurface>
    </div>
  );
}

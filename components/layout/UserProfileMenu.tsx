"use client";

import React, { useState, useRef, useEffect, useTransition, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { DropdownSurface } from "@/components/ui/DropdownSurface";
import { parseCssMs } from "@/components/public/transitions/utils";
import { updateProfile, logout } from "@/app/auth/actions";
import { notify } from "@/lib/toast";
import { AccountSettingsModal } from "./AccountSettingsModal";
import { cn } from "@/lib/utils";
import {
  ChevronDown,
  Settings,
  HelpCircle,
  User,
  LogOut,
  Check,
  X,
  Pencil,
} from "lucide-react";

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
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [nameInput, setNameInput] = useState(userName || userEmail.split("@")[0] || "");
  const [currentName, setCurrentName] = useState(userName);
  const [renderedName, setRenderedName] = useState(
    userName || (userEmail ? userEmail.split("@")[0] : "Account")
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isSignOutPending, startSignOutTransition] = useTransition();

  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const nameSwapRef = useRef<HTMLSpanElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);

  const closeMenu = useCallback(() => {
    setIsOpen(false);
  }, []);

  // Sync internal state if prop updates
  useEffect(() => {
    if (userName) {
      setCurrentName(userName);
      setNameInput(userName);
    } else if (userEmail) {
      setNameInput(userEmail.split("@")[0]);
    }
  }, [userName, userEmail]);

  const displayName = currentName || (userEmail ? userEmail.split("@")[0] : "Account");

  // Smoothly cross-fade trigger display name via `04-text-states-swap` when updated
  useEffect(() => {
    if (displayName === renderedName) return;
    const el = nameSwapRef.current;
    if (!el) {
      setRenderedName(displayName);
      return;
    }

    const swapMs = parseCssMs("--text-swap-dur", 150, el);
    el.classList.add("is-exit");
    const timer = setTimeout(() => {
      setRenderedName(displayName);
      el.classList.remove("is-exit");
      el.classList.add("is-enter-start");
      void el.offsetWidth;
      requestAnimationFrame(() => {
        el.classList.remove("is-enter-start");
      });
    }, swapMs);

    return () => clearTimeout(timer);
  }, [displayName, renderedName]);

  // Reset inline editing only after dropdown close transition completes
  useEffect(() => {
    if (isOpen || !isEditing) return;
    const closeMs = parseCssMs("--dropdown-close-dur", 150);
    const timer = setTimeout(() => setIsEditing(false), closeMs);
    return () => clearTimeout(timer);
  }, [isOpen, isEditing]);

  // Focus input smoothly when inline name editor expands
  useEffect(() => {
    if (isOpen && isEditing) {
      const timer = setTimeout(() => {
        editInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isOpen, isEditing]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      notify.error("Full name cannot be empty");
      return;
    }

    try {
      setIsSaving(true);
      const res = await updateProfile(trimmed);
      if (!res.success) {
        throw new Error(res.error || "Failed to update profile name");
      }

      setCurrentName(trimmed);
      setIsEditing(false);
      notify.success("Name updated successfully");
      router.refresh();
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSettingsClick = () => {
    setIsOpen(false);
    setIsSettingsOpen(true);
  };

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
        onClick={() => {
          setIsOpen((prev) => {
            if (!prev) setIsEditing(false);
            return !prev;
          });
        }}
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
          <span ref={nameSwapRef} className="t-text-swap">
            <bdi>{renderedName}</bdi>
          </span>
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
          <button
            type="button"
            onClick={() => {
              setNameInput(currentName || userEmail.split("@")[0] || "");
              setIsEditing((prev) => !prev);
            }}
            aria-expanded={isEditing}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-[10px] text-[0.8125rem] leading-[1.35] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none"
          >
            <div className="flex items-center gap-2">
              <User
                size={15}
                strokeWidth={1.5}
                absoluteStrokeWidth
                aria-hidden="true"
                className="text-[var(--ink-muted)] shrink-0"
              />
              <span>Edit Name</span>
            </div>
            <Pencil
              size={13}
              strokeWidth={1.5}
              absoluteStrokeWidth
              aria-hidden="true"
              className="text-[var(--ink-muted)] shrink-0"
            />
          </button>

          {/* Smooth Accordion Inline Name Editor (`21-accordion`) */}
          <div
            className="t-acc"
            data-open={isEditing ? "true" : "false"}
            aria-hidden={!isEditing}
          >
            <div className="t-acc-panel">
              <div className="t-acc-panel-inner">
                <form
                  onSubmit={handleSaveName}
                  className="p-2 mt-0.5 mb-1 rounded-[10px] bg-[var(--surface-subtle)] space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="navbar-profile-name-input"
                      className="text-xs font-medium text-[var(--ink-secondary)]"
                    >
                      Display Name
                    </label>
                    <button
                      type="button"
                      tabIndex={isEditing ? undefined : -1}
                      onClick={() => setIsEditing(false)}
                      aria-label="Cancel name edit"
                      className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] p-0.5 rounded-md cursor-pointer app-focus tap-highlight-none"
                    >
                      <X size={13} strokeWidth={1.75} absoluteStrokeWidth />
                    </button>
                  </div>
                  <Input
                    ref={editInputRef}
                    id="navbar-profile-name-input"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Your full name"
                    tabIndex={isEditing ? undefined : -1}
                    className="h-9 text-base sm:text-[0.8125rem] px-2.5 rounded-[10px] bg-[var(--surface-canvas)]"
                    required
                  />
                  <div className="flex items-center justify-end gap-1.5 pt-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      tabIndex={isEditing ? undefined : -1}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setIsEditing(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      tabIndex={isEditing ? undefined : -1}
                      className="h-7 px-3 text-xs"
                      isLoading={isSaving}
                      leftIcon={<Check size={12} strokeWidth={2} absoluteStrokeWidth />}
                    >
                      Save
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          </div>

          {/* Settings */}
          <button
            type="button"
            onClick={handleSettingsClick}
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
          </button>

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

      {/* Account Settings Modal */}
      <AccountSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        userEmail={userEmail}
        userName={displayName}
        hasPassword={hasPassword}
      />
    </div>
  );
}

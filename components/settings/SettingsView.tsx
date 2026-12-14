"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  KeyRound,
  ShieldCheck,
  Building2,
  Users,
  CreditCard,
  ArrowUpRight,
} from "lucide-react";
import { Organization, OrgRole } from "@/lib/tenant";
import { normalizePlanTier } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { AccountSecuritySection } from "@/components/settings/AccountSecuritySection";
import { AccountPrivacySection } from "@/components/settings/AccountPrivacySection";
import { WorkspaceGeneralSection } from "@/components/settings/WorkspaceGeneralSection";
import { WorkspaceMembersSection } from "@/components/settings/WorkspaceMembersSection";

export type SettingsSectionId = "security" | "privacy" | "workspace" | "members";

export function resolveSettingsSection(
  raw: string | null | undefined,
  hasWorkspace: boolean
): SettingsSectionId {
  if (raw === "security" || raw === "privacy") return raw;
  if (hasWorkspace && (raw === "workspace" || raw === "members")) return raw;
  return "security";
}

export interface SettingsViewProps {
  userId: string;
  userEmail: string;
  userName: string;
  hasPassword: boolean;
  organization?: Organization;
  userRole?: OrgRole;
  totalWorkspacesCount: number;
  initialSection?: string;
}

interface NavItem {
  id: SettingsSectionId;
  label: string;
  shortLabel: string;
  Icon: React.ComponentType<{
    size?: number;
    strokeWidth?: number;
    absoluteStrokeWidth?: boolean;
    className?: string;
  }>;
  group: "account" | "workspace";
  showDot?: boolean;
}

export function SettingsView({
  userId,
  userEmail,
  userName,
  hasPassword,
  organization,
  userRole,
  totalWorkspacesCount,
  initialSection,
}: SettingsViewProps) {
  const hasWorkspace = Boolean(organization && userRole);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(() =>
    resolveSettingsSection(initialSection, hasWorkspace)
  );

  // If workspace becomes unavailable, safely fall back to security
  useEffect(() => {
    if (
      !hasWorkspace &&
      (activeSection === "workspace" || activeSection === "members")
    ) {
      setActiveSection("security");
    }
  }, [hasWorkspace, activeSection]);

  const handleSelectSection = (section: SettingsSectionId) => {
    setActiveSection(section);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("section", section);
      window.history.replaceState(null, "", url.toString());
    }
  };

  const accountItems: NavItem[] = [
    {
      id: "security",
      label: "Profile & Security",
      shortLabel: "Security",
      Icon: KeyRound,
      group: "account",
      showDot: !hasPassword,
    },
    {
      id: "privacy",
      label: "Privacy & Data",
      shortLabel: "Privacy",
      Icon: ShieldCheck,
      group: "account",
    },
  ];

  const workspaceItems: NavItem[] = hasWorkspace
    ? [
        {
          id: "workspace",
          label: "General & Billing",
          shortLabel: "Workspace",
          Icon: Building2,
          group: "workspace",
        },
        {
          id: "members",
          label: "Team Members",
          shortLabel: "Team",
          Icon: Users,
          group: "workspace",
        },
      ]
    : [];

  const allItems: NavItem[] = [...accountItems, ...workspaceItems];
  const planTier = organization
    ? normalizePlanTier(organization.plan_tier)
    : "starter";

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-8 pt-6 sm:pt-10">
      {/* Page Header */}
      <div className="pb-6 sm:pb-8 border-b border-[var(--border-subtle)]">
        <Link
          href="/chats"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] mb-3.5 transition-colors app-focus rounded-md"
        >
          <ArrowLeft
            size={14}
            strokeWidth={1.75}
            absoluteStrokeWidth
            aria-hidden="true"
            className="rtl:-scale-x-100"
          />
          <span>Back to practice</span>
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] leading-[1.15] text-[var(--ink-primary)]">
              Settings
            </h1>
            <p className="text-sm text-[var(--ink-secondary)] mt-1">
              Manage your personal account
              {organization ? (
                <>
                  {" "}
                  and{" "}
                  <span className="font-medium text-[var(--ink-primary)]">
                    <bdi>{organization.name}</bdi>
                  </span>
                </>
              ) : null}
              .
            </p>
          </div>

          {organization && userRole && (
            <div className="text-xs text-[var(--ink-muted)] font-mono capitalize shrink-0">
              {userRole} · {planTier} plan
            </div>
          )}
        </div>
      </div>

      {/* Mobile Horizontal Section Switcher (< md) */}
      <nav
        aria-label="Settings sections"
        className="md:hidden -mx-4 px-4 pt-4 pb-2 overflow-x-auto overscroll-x-contain"
      >
        <div className="inline-flex items-center gap-1.5 min-w-full">
          {allItems.map(({ id, shortLabel, Icon, showDot }) => {
            const isActive = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => handleSelectSection(id)}
                className={cn(
                  "inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer shrink-0 app-focus tap-highlight-none",
                  isActive
                    ? "bg-[var(--surface-ink)] text-[var(--surface-canvas)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                )}
              >
                <Icon
                  size={14}
                  strokeWidth={isActive ? 2 : 1.75}
                  absoluteStrokeWidth
                  className="shrink-0"
                />
                <span>{shortLabel}</span>
                {showDot && (
                  <span
                    className={cn(
                      "w-1.5 h-1.5 rounded-full shrink-0",
                      isActive
                        ? "bg-[var(--accent-text-on-ink)]"
                        : "bg-[var(--accent-indicator)]"
                    )}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main 2-Column Content Layout */}
      <div className="grid grid-cols-1 md:grid-cols-[224px_minmax(0,1fr)] gap-8 lg:gap-12 pt-5 md:pt-8 items-start">
        {/* Desktop Sticky Navigation Rail (md+) */}
        <aside
          aria-label="Settings navigation"
          className="hidden md:block sticky top-20 space-y-6"
        >
          {/* Account Group */}
          <div className="space-y-1">
            <div className="px-3 pb-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)] select-none">
              Account
            </div>
            {accountItems.map(({ id, label, Icon, showDot }) => {
              const isActive = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => handleSelectSection(id)}
                  className={cn(
                    "w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[0.8125rem] font-medium transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none",
                    isActive
                      ? "bg-[var(--surface-subtle)] text-[var(--ink-primary)]"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]/70 hover:text-[var(--ink-primary)]"
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      size={15}
                      strokeWidth={isActive ? 2 : 1.5}
                      absoluteStrokeWidth
                      className={cn(
                        "shrink-0",
                        isActive
                          ? "text-[var(--ink-primary)]"
                          : "text-[var(--ink-muted)]"
                      )}
                    />
                    <span className="truncate">{label}</span>
                  </span>
                  {showDot && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[var(--accent-indicator)] shrink-0"
                      aria-label="Password not set"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Workspace Group */}
          {hasWorkspace && organization && (
            <div className="space-y-1">
              <div
                className="px-3 pb-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)] truncate select-none"
                title={organization.name}
              >
                <bdi>{organization.name}</bdi>
              </div>
              {workspaceItems.map(({ id, label, Icon }) => {
                const isActive = activeSection === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => handleSelectSection(id)}
                    className={cn(
                      "w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[0.8125rem] font-medium transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none",
                      isActive
                        ? "bg-[var(--surface-subtle)] text-[var(--ink-primary)]"
                        : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]/70 hover:text-[var(--ink-primary)]"
                    )}
                  >
                    <Icon
                      size={15}
                      strokeWidth={isActive ? 2 : 1.5}
                      absoluteStrokeWidth
                      className={cn(
                        "shrink-0",
                        isActive
                          ? "text-[var(--ink-primary)]"
                          : "text-[var(--ink-muted)]"
                      )}
                    />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}

              <div className="pt-2 mt-2 border-t border-[var(--border-subtle)]">
                <Link
                  href="/pricing"
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[0.8125rem] font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]/70 hover:text-[var(--ink-primary)] transition-colors duration-150 app-focus tap-highlight-none"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <CreditCard
                      size={15}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      className="text-[var(--ink-muted)] shrink-0"
                    />
                    <span className="truncate">Plans &amp; Pricing</span>
                  </span>
                  <ArrowUpRight
                    size={13}
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                    aria-hidden="true"
                    className="text-[var(--ink-muted)] shrink-0"
                  />
                </Link>
              </div>
            </div>
          )}
        </aside>

        {/* Active Settings Section Panel */}
        <div className="min-w-0">
          {activeSection === "security" && (
            <AccountSecuritySection
              userEmail={userEmail}
              userName={userName}
              hasPassword={hasPassword}
            />
          )}

          {activeSection === "privacy" && <AccountPrivacySection />}

          {activeSection === "workspace" && organization && userRole && (
            <WorkspaceGeneralSection
              organization={organization}
              userRole={userRole}
              totalWorkspacesCount={totalWorkspacesCount}
              currentUserId={userId}
            />
          )}

          {activeSection === "members" && organization && userRole && (
            <WorkspaceMembersSection
              organization={organization}
              userRole={userRole}
            />
          )}
        </div>
      </div>
    </div>
  );
}

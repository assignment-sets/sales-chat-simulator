"use client";

import React, { useState, useRef, useEffect, useTransition, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Building2,
  ChevronDown,
  Check,
  Plus,
  Users,
  CreditCard,
  Settings,
} from "lucide-react";
import { Organization, OrganizationMembership, OrgRole } from "@/lib/tenant";
import { Loader } from "@/components/ui/Loader";
import { DropdownSurface } from "@/components/ui/DropdownSurface";
import { notify } from "@/lib/toast";
import { CreateOrgDialog } from "@/components/org/CreateOrgDialog";
import { OrgMembersModal } from "@/components/org/OrgMembersModal";
import { OrgSettingsModal } from "@/components/org/OrgSettingsModal";
import { cn } from "@/lib/utils";

export interface OrgSwitcherProps {
  currentOrg: Organization;
  currentRole: OrgRole;
  organizations: OrganizationMembership[];
}

export function OrgSwitcher({
  currentOrg,
  currentRole,
  organizations,
}: OrgSwitcherProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isMembersOpen, setIsMembersOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const [targetOrgId, setTargetOrgId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();

  const closeMenu = useCallback(() => setIsOpen(false), []);

  // Reset targetOrgId once the page has reloaded with the new organization
  useEffect(() => {
    if (targetOrgId && targetOrgId === currentOrg.id) {
      setTargetOrgId(null);
      setIsSwitching(false);
    }
  }, [currentOrg.id, targetOrgId]);

  // Safety timeout in case navigation hangs
  useEffect(() => {
    if (isSwitching || targetOrgId) {
      const timer = setTimeout(() => {
        setIsSwitching(false);
        setTargetOrgId(null);
      }, 10000);
      return () => clearTimeout(timer);
    }
  }, [isSwitching, targetOrgId]);

  const handleSwitchOrg = async (orgId: string) => {
    if (orgId === currentOrg.id) {
      setIsOpen(false);
      return;
    }

    try {
      setIsSwitching(true);
      setTargetOrgId(orgId);
      setIsOpen(false);

      const res = await fetch("/api/organizations/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organization_id: orgId }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to switch organization");
      }

      // Route to /chats and refresh layout data with new active org
      startTransition(() => {
        router.push("/chats");
        router.refresh();
      });
    } catch (err) {
      setIsSwitching(false);
      setTargetOrgId(null);
      notify.error(err instanceof Error ? err.message : "Error switching organization");
    }
  };

  return (
    <>
      <div className="relative min-w-0 max-w-full text-start" ref={dropdownRef}>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          disabled={isSwitching}
          title={currentOrg.name}
          aria-label={`Workspace: ${currentOrg.name}`}
          aria-haspopup="true"
          aria-expanded={isOpen}
          className={cn(
            "h-9 rounded-full px-2.5 sm:ps-2.5 sm:pe-2.5 gap-1.5 sm:gap-2 inline-flex items-center",
            "text-[0.875rem] sm:text-[0.8125rem] font-semibold sm:font-medium leading-none transition-colors duration-150 border cursor-pointer select-none",
            "min-w-0 max-w-full app-focus tap-highlight-none",
            isOpen
              ? "bg-[var(--surface-subtle)] sm:bg-[var(--surface-muted)] border-transparent sm:border-[var(--border-default)] text-[var(--ink-primary)]"
              : "bg-transparent sm:bg-[var(--surface-subtle)] border-transparent sm:border-[var(--border-subtle)] text-[var(--ink-primary)] sm:text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] sm:hover:bg-[var(--surface-muted)] sm:hover:border-[var(--border-default)] hover:text-[var(--ink-primary)]"
          )}
        >
          <Building2
            size={15}
            strokeWidth={1.75}
            absoluteStrokeWidth
            aria-hidden="true"
            className="hidden sm:block text-[var(--ink-muted)] shrink-0"
          />
          <bdi className="inline max-w-[180px] sm:max-w-[140px] lg:max-w-[180px] truncate text-[var(--ink-primary)]">
            {currentOrg.name}
          </bdi>
          <span
            className="t-acc inline-flex shrink-0"
            data-open={isOpen ? "true" : "false"}
            aria-hidden="true"
          >
            <span className="t-acc-chevron text-[var(--ink-muted)]">
              <ChevronDown size={14} strokeWidth={1.75} absoluteStrokeWidth />
            </span>
          </span>
        </button>

        <DropdownSurface
          isOpen={isOpen}
          onClose={closeMenu}
          containerRef={dropdownRef}
          triggerRef={triggerRef}
          origin="top-left"
          align="start"
          mobileCenterOrigin
          widthClassName="sm:w-72"
          ariaLabel="Organization menu"
        >
          <div className="px-2.5 pt-1.5 pb-1 text-xs font-medium uppercase tracking-[0.05em] text-[var(--ink-muted)] select-none">
            Organizations
          </div>

          <div className="max-h-56 overflow-y-auto overscroll-contain space-y-0.5">
            {organizations.map((membership) => {
              const isSelected = membership.organization_id === currentOrg.id;
              return (
                <button
                  key={membership.id}
                  type="button"
                  onClick={() => handleSwitchOrg(membership.organization_id)}
                  className={cn(
                    "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[0.8125rem] leading-[1.35] transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none",
                    isSelected
                      ? "bg-[var(--surface-subtle)] text-[var(--ink-primary)] font-medium"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Building2
                      size={15}
                      strokeWidth={isSelected ? 1.75 : 1.5}
                      absoluteStrokeWidth
                      aria-hidden="true"
                      className={cn(
                        "shrink-0",
                        isSelected ? "text-[var(--ink-primary)]" : "text-[var(--ink-muted)]"
                      )}
                    />
                    <bdi className="truncate">{membership.organization.name}</bdi>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-medium uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                      {membership.role}
                    </span>
                    {isSelected && (
                      <Check
                        size={14}
                        strokeWidth={2}
                        absoluteStrokeWidth
                        aria-hidden="true"
                        className="text-[var(--accent-text)] shrink-0"
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="h-px bg-[var(--border-subtle)] my-1.5 mx-1.5" />

          {/* Workspace Management Actions */}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setIsMembersOpen(true);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] text-[0.8125rem] leading-[1.35] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none"
            >
              <Users
                size={15}
                strokeWidth={1.5}
                absoluteStrokeWidth
                aria-hidden="true"
                className="text-[var(--ink-muted)] shrink-0"
              />
              <span>Team Members</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setIsSettingsOpen(true);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] text-[0.8125rem] leading-[1.35] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none"
            >
              <Settings
                size={15}
                strokeWidth={1.5}
                absoluteStrokeWidth
                aria-hidden="true"
                className="text-[var(--ink-muted)] shrink-0"
              />
              <span>Workspace Settings</span>
            </button>

            <Link
              href="/pricing"
              onClick={() => setIsOpen(false)}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[0.8125rem] leading-[1.35] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CreditCard
                  size={15}
                  strokeWidth={1.5}
                  absoluteStrokeWidth
                  aria-hidden="true"
                  className="text-[var(--ink-muted)] shrink-0"
                />
                <span>Plans &amp; Pricing</span>
              </div>
              <span className="text-xs font-medium uppercase tracking-[0.05em] text-[var(--ink-muted)] shrink-0">
                {currentOrg.plan_tier || "starter"}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setIsCreateOpen(true);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] text-[0.8125rem] leading-[1.35] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors duration-150 cursor-pointer text-start app-focus tap-highlight-none"
            >
              <Plus
                size={15}
                strokeWidth={1.5}
                absoluteStrokeWidth
                aria-hidden="true"
                className="text-[var(--ink-muted)] shrink-0"
              />
              <span>New Organization</span>
            </button>
          </div>
        </DropdownSurface>
      </div>

      {/* Organization Switching Loader Overlay */}
      {(isSwitching || isPending || targetOrgId !== null) && (
        <Loader overlay size="md" label="Switching organization…" />
      )}

      {/* Modals */}
      <CreateOrgDialog
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={(newOrg) => {
          handleSwitchOrg(newOrg.id);
        }}
      />

      <OrgMembersModal
        isOpen={isMembersOpen}
        onClose={() => setIsMembersOpen(false)}
        organization={currentOrg}
        userRole={currentRole}
      />

      <OrgSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        organization={currentOrg}
        userRole={currentRole}
        totalWorkspacesCount={organizations.length}
        currentUserId={organizations[0]?.user_id}
        onOrgRenamed={() => {
          router.refresh();
        }}
      />
    </>
  );
}

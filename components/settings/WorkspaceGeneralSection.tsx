"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Trash2,
  LogOut,
  Save,
  CreditCard,
  ArrowUpRight,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { notify } from "@/lib/toast";
import { Organization, OrgRole } from "@/lib/tenant";
import { normalizePlanTier } from "@/lib/plans";

export interface WorkspaceGeneralSectionProps {
  organization: Organization;
  userRole: OrgRole;
  totalWorkspacesCount: number;
  currentUserId?: string;
}

export function WorkspaceGeneralSection({
  organization,
  userRole,
  totalWorkspacesCount,
  currentUserId,
}: WorkspaceGeneralSectionProps) {
  const router = useRouter();
  const [nameInput, setNameInput] = useState(organization.name);
  const [isSaving, setIsSaving] = useState(false);
  const [isOpeningPortal, setIsOpeningPortal] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmationInput, setDeleteConfirmationInput] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    setNameInput(organization.name);
    setShowDeleteConfirm(false);
    setDeleteConfirmationInput("");
  }, [organization.id, organization.name]);

  const isOwner = userRole === "owner";
  const isAdminOrOwner = userRole === "owner" || userRole === "admin";
  const isNameChanged = nameInput.trim() !== organization.name;
  const isSoleWorkspace = totalWorkspacesCount <= 1;
  const planTier = normalizePlanTier(organization.plan_tier);
  const hasPaidBilling = planTier !== "starter";

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = nameInput.trim();

    if (cleanName.length < 2 || cleanName.length > 50) {
      notify.error("Workspace name must be between 2 and 50 characters");
      return;
    }

    try {
      setIsSaving(true);
      const res = await fetch(`/api/organizations/${organization.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanName }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to update workspace name");
      }

      notify.success("Workspace name updated successfully");
      router.refresh();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to rename workspace"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenBillingPortal = async () => {
    try {
      setIsOpeningPortal(true);
      const res = await fetch("/api/payments/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organization_id: organization.id,
          returnUrl: window.location.href,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to open billing portal");
      }
      if (!data.portalUrl) throw new Error("No portal URL returned");
      window.location.href = data.portalUrl;
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to open billing portal"
      );
    } finally {
      setIsOpeningPortal(false);
    }
  };

  const handleLeaveWorkspace = async () => {
    if (!currentUserId) {
      notify.error(
        "Could not resolve current user identifier to leave workspace"
      );
      return;
    }

    if (
      !confirm(
        `Are you sure you want to leave ${organization.name}? You will lose access to team simulations and coaching insights.`
      )
    ) {
      return;
    }

    try {
      setIsLeaving(true);
      const res = await fetch(
        `/api/organizations/${organization.id}/members?userId=${encodeURIComponent(currentUserId)}`,
        { method: "DELETE" }
      );

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to leave workspace");
      }

      notify.success(`Left ${organization.name}`);
      window.location.href = "/chats";
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to leave workspace"
      );
      setIsLeaving(false);
    }
  };

  const handleDeleteOrganization = async (e: React.FormEvent) => {
    e.preventDefault();

    if (deleteConfirmationInput.trim() !== organization.name) {
      notify.error(
        `Please type "${organization.name}" exactly to confirm deletion`
      );
      return;
    }

    try {
      setIsDeleting(true);
      const res = await fetch(`/api/organizations/${organization.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: deleteConfirmationInput.trim() }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to delete workspace");
      }

      notify.success("Workspace permanently deleted");
      window.location.href = "/chats";
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to delete workspace"
      );
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          Workspace General
        </h2>
        <p className="text-sm text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty">
          Manage identity, subscription billing, and lifecycle for{" "}
          <span className="font-medium text-[var(--ink-primary)]">
            <bdi>{organization.name}</bdi>
          </span>
          .
        </p>
      </div>

      {/* Workspace Profile */}
      <form
        onSubmit={handleRename}
        className="p-5 sm:p-6 rounded-2xl bg-[var(--surface-canvas)] surface-card space-y-4"
      >
        <div>
          <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
            Workspace profile
          </h3>
          <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty">
            Display name shown across shared simulations and team analytics.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1 min-w-0">
            <Input
              label="Workspace name"
              id="settings-workspace-name"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="e.g. Acme Corp"
              disabled={isSaving || !isAdminOrOwner}
              required
            />
          </div>

          {isAdminOrOwner && (
            <Button
              type="submit"
              size="sm"
              shape="rounded"
              isLoading={isSaving}
              disabled={
                !isNameChanged ||
                nameInput.trim().length < 2 ||
                nameInput.trim().length > 50
              }
              leftIcon={
                <Save size={14} strokeWidth={1.75} absoluteStrokeWidth />
              }
              className="h-10 shrink-0 self-start sm:self-end"
            >
              Save changes
            </Button>
          )}
        </div>

        {!isAdminOrOwner && (
          <p className="text-xs text-[var(--ink-muted)]">
            Only workspace owners and admins can edit the workspace name.
          </p>
        )}
      </form>

      {/* Subscription & Billing */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[var(--surface-canvas)] surface-card space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CreditCard
              size={15}
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
              className="text-[var(--ink-muted)] shrink-0"
            />
            <h3 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
              Subscription &amp; billing
            </h3>
          </div>
          <span className="text-xs font-mono font-medium text-[var(--ink-secondary)] capitalize shrink-0">
            {planTier} plan
          </span>
        </div>

        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed text-pretty max-w-[58ch]">
          {hasPaidBilling
            ? "Manage payment methods, download invoices, or modify your subscription in the self-service billing portal."
            : "Your workspace is currently on the free Starter plan. Upgrade to unlock higher simulation quotas, team seats, and advanced AI coaching."}
        </p>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[var(--border-subtle)]">
          <Link
            href="/pricing"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors app-focus rounded-md"
          >
            <span>View all plans &amp; features</span>
            <ArrowRight
              size={14}
              strokeWidth={1.75}
              absoluteStrokeWidth
              className="rtl:-scale-x-100"
            />
          </Link>

          {isAdminOrOwner ? (
            hasPaidBilling ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                isLoading={isOpeningPortal}
                onClick={handleOpenBillingPortal}
                leftIcon={
                  <CreditCard
                    size={14}
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                  />
                }
              >
                Manage subscription &amp; invoices
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() => router.push("/pricing")}
                leftIcon={
                  <ArrowUpRight
                    size={14}
                    strokeWidth={1.75}
                    absoluteStrokeWidth
                  />
                }
              >
                Upgrade workspace plan
              </Button>
            )
          ) : (
            <span className="text-xs text-[var(--ink-muted)]">
              Workspace admin access required to manage billing
            </span>
          )}
        </div>
      </div>

      {/* Danger Zone */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[var(--surface-canvas)] surface-card space-y-4">
        <div className="flex items-start gap-2.5">
          <AlertTriangle
            size={16}
            strokeWidth={1.75}
            absoluteStrokeWidth
            aria-hidden="true"
            className="text-[var(--ink-primary)] shrink-0 mt-0.5"
          />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Danger zone
            </h3>
            {isOwner && (
              <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty max-w-[58ch]">
                As the workspace owner, transfer ownership to another member
                under Team Members before leaving, or delete the workspace
                below.
              </p>
            )}
          </div>
        </div>

        {!isOwner && (
          <div className="space-y-3.5 pt-3.5 border-t border-[var(--border-subtle)]">
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed text-pretty max-w-[58ch]">
              Leave this workspace. You will lose access to team simulations,
              dashboards, and shared workspaces.
            </p>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleLeaveWorkspace}
                isLoading={isLeaving}
                leftIcon={
                  <LogOut size={14} strokeWidth={1.75} absoluteStrokeWidth />
                }
              >
                Leave workspace
              </Button>
            </div>
          </div>
        )}

        {isOwner && (
          <div className="pt-3.5 border-t border-[var(--border-subtle)] space-y-4">
            {isSoleWorkspace ? (
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed text-pretty max-w-[58ch]">
                You cannot delete your only workspace. To delete all your data,
                use Delete Account under Privacy &amp; Data.
              </p>
            ) : (
              <>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed text-pretty max-w-[58ch]">
                  Permanently delete{" "}
                  <strong className="font-semibold text-[var(--ink-primary)]">
                    <bdi>{organization.name}</bdi>
                  </strong>{" "}
                  and all associated chats, members, and data. This action
                  cannot be undone.
                </p>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    aria-expanded={showDeleteConfirm}
                    disabled={showDeleteConfirm}
                    onClick={() => setShowDeleteConfirm(true)}
                    leftIcon={
                      <Trash2
                        size={14}
                        strokeWidth={1.75}
                        absoluteStrokeWidth
                      />
                    }
                  >
                    Delete workspace
                  </Button>
                </div>

                <div
                  className="t-acc"
                  data-open={showDeleteConfirm ? "true" : "false"}
                >
                  <div className="t-acc-panel">
                    <div
                      className="t-acc-panel-inner min-h-0"
                      inert={!showDeleteConfirm ? true : undefined}
                    >
                      <form
                        onSubmit={handleDeleteOrganization}
                        className="space-y-4 pt-4 border-t border-[var(--border-subtle)]"
                      >
                        <Input
                          label={`Type "${organization.name}" to confirm`}
                          placeholder={organization.name}
                          value={deleteConfirmationInput}
                          onChange={(e) =>
                            setDeleteConfirmationInput(e.target.value)
                          }
                          autoComplete="off"
                          required={showDeleteConfirm}
                        />
                        <div className="flex items-center gap-2.5 justify-end">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setShowDeleteConfirm(false);
                              setDeleteConfirmationInput("");
                            }}
                            disabled={isDeleting}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="submit"
                            variant="destructive"
                            size="sm"
                            isLoading={isDeleting}
                            disabled={
                              deleteConfirmationInput.trim() !==
                              organization.name
                            }
                          >
                            Permanently delete workspace
                          </Button>
                        </div>
                      </form>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

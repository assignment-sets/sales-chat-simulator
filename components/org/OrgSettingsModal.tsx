"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  AlertTriangle,
  Trash2,
  LogOut,
  Save,
  CreditCard,
  ArrowUpRight,
  ArrowRight,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { ModalTabPanels } from "@/components/ui/ModalTabPanels";
import { SegmentedControl } from "@/components/public/SegmentedControl";
import { notify } from "@/lib/toast";
import { Organization, OrgRole } from "@/lib/tenant";
import { normalizePlanTier } from "@/lib/plans";

export interface OrgSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  organization: Organization;
  userRole: OrgRole;
  totalWorkspacesCount: number;
  currentUserId?: string;
  onOrgRenamed?: (updatedOrg: Organization) => void;
}

type OrgSettingsTab = "general" | "danger";

const TAB_OPTIONS = [
  {
    value: "general" as const,
    label: "General",
    icon: (
      <SlidersHorizontal
        size={14}
        strokeWidth={1.75}
        absoluteStrokeWidth
        aria-hidden="true"
      />
    ),
  },
  {
    value: "danger" as const,
    label: "Danger Zone",
    shortLabel: "Danger",
    icon: (
      <AlertTriangle
        size={14}
        strokeWidth={1.75}
        absoluteStrokeWidth
        aria-hidden="true"
      />
    ),
  },
] as const;

export function OrgSettingsModal({
  isOpen,
  onClose,
  organization,
  userRole,
  totalWorkspacesCount,
  currentUserId,
  onOrgRenamed,
}: OrgSettingsModalProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<OrgSettingsTab>("general");

  // General settings state
  const [nameInput, setNameInput] = useState(organization.name);
  const [isSaving, setIsSaving] = useState(false);
  const [isOpeningPortal, setIsOpeningPortal] = useState(false);

  // Danger zone state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmationInput, setDeleteConfirmationInput] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setNameInput(organization.name);
      setShowDeleteConfirm(false);
      setDeleteConfirmationInput("");
      setActiveTab("general");
    }
  }, [isOpen, organization.name]);

  const handleClose = () => {
    setShowDeleteConfirm(false);
    setDeleteConfirmationInput("");
    onClose();
  };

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

      const data = await res.json();
      notify.success("Workspace name updated successfully");

      if (onOrgRenamed && data.organization) {
        onOrgRenamed(data.organization);
      }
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
      if (!res.ok)
        throw new Error(data.error || "Failed to open billing portal");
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
      onClose();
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
      onClose();
      window.location.href = "/chats";
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to delete workspace"
      );
      setIsDeleting(false);
    }
  };

  const handleTabChange = (nextTab: OrgSettingsTab) => {
    setActiveTab(nextTab);
    if (nextTab !== "danger") {
      setShowDeleteConfirm(false);
      setDeleteConfirmationInput("");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size="md"
      fixedHeight
      bodySurface="tinted"
      bodyPadding="none"
      title="Workspace Settings"
      titleId="org-settings-modal-title"
      description={`Manage preferences and billing for ${organization.name}`}
      icon={
        <Building2 size={18} strokeWidth={1.75} absoluteStrokeWidth />
      }
      headerBottom={
        <SegmentedControl
          options={TAB_OPTIONS}
          value={activeTab}
          onChange={handleTabChange}
          ariaLabel="Workspace settings sections"
          size="sm"
        />
      }
      showEscHint
      footer={
        <Button variant="outline" size="sm" onClick={handleClose}>
          Done
        </Button>
      }
    >
      <ModalTabPanels
        activeTab={activeTab}
        tabs={[
          {
            value: "general",
            content: (
              <div className="space-y-4">
                {/* Workspace Profile */}
                <form
                  onSubmit={handleRename}
                  className="p-5 rounded-[14px] bg-[var(--surface-canvas)] surface-card space-y-4"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                      Workspace Profile
                    </h3>
                    <p className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed text-pretty">
                      Display name shown across shared simulations and team analytics.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                    <div className="flex-1 min-w-0">
                      <Input
                        label="Workspace Name"
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                        placeholder="e.g. Acme Corp"
                        disabled={isSaving || !isAdminOrOwner}
                        className="h-9.5 text-xs"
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
                          <Save
                            size={14}
                            strokeWidth={1.75}
                            absoluteStrokeWidth
                          />
                        }
                        className="h-9.5 shrink-0 self-start sm:self-end"
                      >
                        Save Changes
                      </Button>
                    )}
                  </div>

                  {!isAdminOrOwner && (
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      Only workspace owners and admins can edit the workspace name.
                    </p>
                  )}
                </form>

                {/* Subscription & Billing */}
                <div className="p-5 rounded-[14px] bg-[var(--surface-canvas)] surface-card space-y-4">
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
                        Subscription & Billing
                      </h3>
                    </div>
                    <span className="text-xs font-mono font-medium text-[var(--ink-secondary)] capitalize shrink-0">
                      {planTier} plan
                    </span>
                  </div>

                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed text-pretty">
                    {hasPaidBilling
                      ? "Manage payment methods, download invoices, or modify your subscription in the self-service billing portal."
                      : "Your workspace is currently on the free Starter plan. Upgrade to unlock higher simulation quotas, team seats, and advanced AI coaching."}
                  </p>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3.5 border-t border-[var(--border-subtle)]">
                    <Link
                      href="/pricing"
                      onClick={handleClose}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
                    >
                      <span>View all plans & features</span>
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
                          Manage Subscription & Invoices
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            handleClose();
                            router.push("/pricing");
                          }}
                          leftIcon={
                            <ArrowUpRight
                              size={14}
                              strokeWidth={1.75}
                              absoluteStrokeWidth
                            />
                          }
                        >
                          Upgrade Workspace Plan
                        </Button>
                      )
                    ) : (
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        Workspace admin access required to manage billing
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ),
          },
          {
            value: "danger",
            content: (
              <div className="p-5 rounded-[14px] bg-[var(--surface-canvas)] surface-card space-y-4">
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
                      Danger Zone
                    </h3>
                    {isOwner && (
                      <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty">
                        As the workspace owner, you must transfer ownership to another
                        member before leaving, or delete the workspace below.
                      </p>
                    )}
                  </div>
                </div>

                {!isOwner && (
                  <div className="space-y-3.5 pt-3 border-t border-[var(--border-subtle)]">
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed text-pretty">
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
                          <LogOut
                            size={14}
                            strokeWidth={1.75}
                            absoluteStrokeWidth
                          />
                        }
                      >
                        Leave Workspace
                      </Button>
                    </div>
                  </div>
                )}

                {isOwner && (
                  <div className="pt-3.5 border-t border-[var(--border-subtle)] space-y-3.5">
                    {isSoleWorkspace ? (
                      <p className="text-xs text-[var(--ink-secondary)] leading-relaxed text-pretty">
                        You cannot delete your only workspace. To delete all your
                        data, use Delete Account under Account Settings.
                      </p>
                    ) : (
                      <>
                        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed text-pretty">
                          Permanently delete{" "}
                          <strong className="font-semibold text-[var(--ink-primary)]">
                            {organization.name}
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
                            Delete Workspace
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
                                className="space-y-3.5 pt-3.5 border-t border-[var(--border-subtle)]"
                              >
                                <Input
                                  label={`Type "${organization.name}" to confirm`}
                                  placeholder={organization.name}
                                  value={deleteConfirmationInput}
                                  onChange={(e) =>
                                    setDeleteConfirmationInput(e.target.value)
                                  }
                                  autoComplete="off"
                                  className="h-9.5 text-xs"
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
                                    Permanently Delete Workspace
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
            ),
          },
        ]}
      />
    </Modal>
  );
}

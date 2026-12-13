"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Settings,
  Download,
  Trash2,
  AlertTriangle,
  ShieldCheck,
  KeyRound,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Avatar } from "@/components/ui/Avatar";
import { Modal } from "@/components/ui/Modal";
import { ModalTabPanels } from "@/components/ui/ModalTabPanels";
import { SegmentedControl } from "@/components/public/SegmentedControl";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";
import { setAccountPassword } from "@/app/auth/actions";
import {
  validatePassword,
  PASSWORD_REQUIREMENT_HINT,
} from "@/lib/validation/password";
import { notify } from "@/lib/toast";

export interface AccountSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  userEmail?: string;
  userName?: string;
  hasPassword?: boolean;
}

type AccountSettingsTab = "security" | "privacy";

const TAB_OPTIONS = [
  {
    value: "security" as const,
    label: "Security",
    icon: (
      <KeyRound
        size={14}
        strokeWidth={1.75}
        absoluteStrokeWidth
        aria-hidden="true"
      />
    ),
  },
  {
    value: "privacy" as const,
    label: "Privacy & Data",
    shortLabel: "Privacy",
    icon: (
      <ShieldCheck
        size={14}
        strokeWidth={1.75}
        absoluteStrokeWidth
        aria-hidden="true"
      />
    ),
  },
] as const;

export function AccountSettingsModal({
  isOpen,
  onClose,
  userEmail = "",
  userName = "",
  hasPassword = true,
}: AccountSettingsModalProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AccountSettingsTab>("security");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [localPasswordSet, setLocalPasswordSet] = useState(false);
  const passwordConfigured = hasPassword || localPasswordSet;
  const [isExporting, setIsExporting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmationInput, setDeleteConfirmationInput] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setShowDeleteConfirm(false);
      setDeleteConfirmationInput("");
      setActiveTab("security");
    }
  }, [isOpen]);

  const handleClose = () => {
    setShowDeleteConfirm(false);
    setDeleteConfirmationInput("");
    onClose();
  };

  const displayName =
    userName || (userEmail ? userEmail.split("@")[0] : "Account");

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const { isValid, errors } = validatePassword(newPassword);
    if (!isValid) {
      notify.error(errors[0] || PASSWORD_REQUIREMENT_HINT);
      return;
    }
    if (newPassword !== confirmPassword) {
      notify.error("Passwords do not match.");
      return;
    }

    try {
      setIsUpdatingPassword(true);
      const res = await setAccountPassword(newPassword, confirmPassword);
      if (!res.success) {
        notify.error(res.error || "Failed to update password");
        return;
      }
      setLocalPasswordSet(true);
      setNewPassword("");
      setConfirmPassword("");
      notify.success(
        passwordConfigured
          ? "Password updated successfully"
          : "Password set! You can now sign in with email and password."
      );
      router.refresh();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to update password"
      );
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleExportData = async () => {
    try {
      setIsExporting(true);
      const res = await fetch("/api/account/export", { method: "GET" });

      if (res.status === 429) {
        notify.error("Export rate limit reached. Please try again later.");
        return;
      }

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to generate data export");
      }

      let filename = `chat2sell-data-export-${new Date().toISOString().split("T")[0]}.json`;
      const disposition = res.headers.get("content-disposition");
      if (disposition && disposition.includes("filename=")) {
        const match = disposition.match(/filename="?([^"]+)"?/);
        if (match && match[1]) {
          filename = match[1];
        }
      }

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);

      notify.success("Data export downloaded successfully");
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to export data"
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmationInput !== "DELETE") {
      notify.error('Please type "DELETE" in capital letters to confirm.');
      return;
    }

    try {
      setIsDeleting(true);
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "DELETE" }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || "Failed to delete account");
      }

      notify.success("Account successfully deleted");
      window.location.href = "/login";
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Account deletion failed"
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleTabChange = (nextTab: AccountSettingsTab) => {
    setActiveTab(nextTab);
    if (nextTab !== "privacy") {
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
      title="Account Settings"
      titleId="account-settings-title"
      description="Manage your sign-in credentials, data portability, and privacy."
      icon={
        <Settings size={18} strokeWidth={1.75} absoluteStrokeWidth />
      }
      headerBottom={
        <SegmentedControl
          options={TAB_OPTIONS}
          value={activeTab}
          onChange={handleTabChange}
          ariaLabel="Account settings sections"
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
            value: "security",
            content: (
              <div className="space-y-4">
                {/* Profile Overview */}
                <div className="flex items-center gap-3.5 p-4 sm:p-5 rounded-[14px] bg-[var(--surface-canvas)] surface-card">
                  <Avatar name={displayName} size="md" />
                  <div className="min-w-0 flex-1">
                    <span className="text-sm font-semibold text-[var(--ink-primary)] truncate block">
                      {displayName}
                    </span>
                    <p className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
                      {userEmail || "No email linked"}
                    </p>
                  </div>
                </div>

                {/* Password & Sign-In */}
                <div className="p-5 rounded-[14px] bg-[var(--surface-canvas)] surface-card space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                      {passwordConfigured ? "Change Password" : "Set a Password"}
                    </h3>
                    <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty">
                      {passwordConfigured
                        ? "Update your account password for email sign-in."
                        : "You signed in with Google. Add a password so you can also sign in with your email."}
                    </p>
                  </div>

                  <form onSubmit={handleSavePassword} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <Input
                        label={passwordConfigured ? "New password" : "Password"}
                        type="password"
                        placeholder="••••••••"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        autoComplete="new-password"
                        required
                      />
                      <Input
                        label="Confirm password"
                        type="password"
                        placeholder="••••••••"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        required
                      />
                    </div>

                    <div
                      className="t-acc"
                      data-open={newPassword.length > 0 ? "true" : "false"}
                    >
                      <div className="t-acc-panel">
                        <div
                          className="t-acc-panel-inner min-h-0"
                          inert={newPassword.length === 0 ? true : undefined}
                        >
                          <div className="pt-0.5">
                            <PasswordRequirements
                              password={newPassword}
                              showOnlyWhenStarted={false}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        isLoading={isUpdatingPassword}
                      >
                        {passwordConfigured ? "Update Password" : "Set Password"}
                      </Button>
                    </div>
                  </form>
                </div>
              </div>
            ),
          },
          {
            value: "privacy",
            content: (
              <div className="space-y-4">
                {/* Data Portability (GDPR Art. 20) */}
                <div className="p-5 rounded-[14px] bg-[var(--surface-canvas)] surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                      Data Portability (GDPR Art. 20)
                    </h3>
                    <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty">
                      Download a machine-readable JSON copy of your profile,
                      memberships, simulations, coaching feedback, and pending
                      invitations.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleExportData}
                    isLoading={isExporting}
                    leftIcon={
                      <Download
                        size={14}
                        strokeWidth={1.75}
                        absoluteStrokeWidth
                      />
                    }
                    className="shrink-0 self-start sm:self-center"
                  >
                    Export All Data
                  </Button>
                </div>

                {/* Danger Zone (GDPR Art. 17) */}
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
                        Delete Account
                      </h3>
                      <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty">
                        Permanently delete your account and personal data. Private
                        workspaces are deleted. Simulations in shared team workspaces
                        are retained anonymously for team audit trails.
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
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
                      Delete Account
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
                          onSubmit={handleDeleteAccount}
                          className="pt-3.5 border-t border-[var(--border-subtle)] space-y-3.5"
                        >
                          <Input
                            label='Type "DELETE" to confirm'
                            placeholder="DELETE"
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
                              disabled={deleteConfirmationInput !== "DELETE"}
                            >
                              Permanently Delete
                            </Button>
                          </div>
                        </form>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ),
          },
        ]}
      />
    </Modal>
  );
}

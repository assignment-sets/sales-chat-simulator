"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Check, KeyRound } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";
import { updateProfile, setAccountPassword } from "@/app/auth/actions";
import {
  validatePassword,
  PASSWORD_REQUIREMENT_HINT,
} from "@/lib/validation/password";
import { notify } from "@/lib/toast";

export interface AccountSecuritySectionProps {
  userEmail: string;
  userName: string;
  hasPassword: boolean;
}

export function AccountSecuritySection({
  userEmail,
  userName,
  hasPassword,
}: AccountSecuritySectionProps) {
  const router = useRouter();
  const initialDisplayName =
    userName || (userEmail ? userEmail.split("@")[0] : "");

  const [nameInput, setNameInput] = useState(initialDisplayName);
  const [savedName, setSavedName] = useState(initialDisplayName);
  const [isSavingName, setIsSavingName] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [localPasswordSet, setLocalPasswordSet] = useState(false);
  const passwordConfigured = hasPassword || localPasswordSet;

  useEffect(() => {
    const resolved = userName || (userEmail ? userEmail.split("@")[0] : "");
    setNameInput(resolved);
    setSavedName(resolved);
  }, [userName, userEmail]);

  const displayName = savedName || "Account";
  const isNameChanged = nameInput.trim() !== savedName;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      notify.error("Display name cannot be empty");
      return;
    }

    try {
      setIsSavingName(true);
      const res = await updateProfile(trimmed);
      if (!res.success) {
        throw new Error(res.error || "Failed to update display name");
      }
      setSavedName(trimmed);
      notify.success("Display name updated");
      router.refresh();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to update display name"
      );
    } finally {
      setIsSavingName(false);
    }
  };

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

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          Profile &amp; Security
        </h2>
        <p className="text-sm text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty">
          Manage your display name and email sign-in credentials.
        </p>
      </div>

      {/* Profile Identity Card */}
      <form
        onSubmit={handleSaveName}
        className="p-5 sm:p-6 rounded-2xl bg-[var(--surface-canvas)] surface-card space-y-5"
      >
        <div className="flex items-center gap-3.5">
          <Avatar name={displayName} size="md" variant="ink" />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
              <bdi>{displayName}</bdi>
            </h3>
            <p className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
              <bdi>{userEmail || "No email linked"}</bdi>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[var(--border-subtle)]">
          <Input
            label="Display name"
            id="settings-display-name"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Your full name"
            disabled={isSavingName}
            required
          />
          <Input
            label="Email address"
            id="settings-email-address"
            value={userEmail || "No email linked"}
            disabled
            helperText="Used for sign-in and workspace invitations."
          />
        </div>

        <div className="flex justify-end pt-1">
          <Button
            type="submit"
            variant="primary"
            size="sm"
            isLoading={isSavingName}
            disabled={!isNameChanged || !nameInput.trim()}
            leftIcon={<Check size={14} strokeWidth={2} absoluteStrokeWidth />}
          >
            Save profile
          </Button>
        </div>
      </form>

      {/* Password & Sign-In Card */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[var(--surface-canvas)] surface-card space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <KeyRound
                size={15}
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
                className="text-[var(--ink-muted)] shrink-0"
              />
              <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                {passwordConfigured ? "Change password" : "Set a password"}
              </h3>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] mt-1.5 leading-relaxed text-pretty">
              {passwordConfigured
                ? "Update your account password for email sign-in."
                : "You signed in with Google. Add a password so you can also sign in with your email."}
            </p>
          </div>
          {!passwordConfigured && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] shrink-0">
              <span
                className="w-1.5 h-1.5 rounded-full bg-[var(--accent-indicator)] shrink-0"
                aria-hidden="true"
              />
              <span>Not set</span>
            </span>
          )}
        </div>

        <form onSubmit={handleSavePassword} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              {passwordConfigured ? "Update password" : "Set password"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

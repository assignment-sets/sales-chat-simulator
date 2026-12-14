"use client";

import React, { useState } from "react";
import { Download, Trash2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { notify } from "@/lib/toast";

export function AccountPrivacySection() {
  const [isExporting, setIsExporting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmationInput, setDeleteConfirmationInput] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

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

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          Privacy &amp; Data
        </h2>
        <p className="text-sm text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty">
          Export your personal data or permanently close your account.
        </p>
      </div>

      {/* Data Portability (GDPR Art. 20) */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[var(--surface-canvas)] surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
            Data portability (GDPR Art. 20)
          </h3>
          <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty max-w-[54ch]">
            Download a machine-readable JSON copy of your profile, memberships,
            simulations, coaching feedback, and pending invitations.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleExportData}
          isLoading={isExporting}
          leftIcon={
            <Download size={14} strokeWidth={1.75} absoluteStrokeWidth />
          }
          className="shrink-0 self-start sm:self-center"
        >
          Export all data
        </Button>
      </div>

      {/* Danger Zone (GDPR Art. 17) */}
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
              Delete account
            </h3>
            <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty max-w-[58ch]">
              Permanently delete your account and personal data. Private
              workspaces are deleted. Simulations in shared team workspaces are
              retained anonymously for team audit trails.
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
              <Trash2 size={14} strokeWidth={1.75} absoluteStrokeWidth />
            }
          >
            Delete account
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
                className="pt-4 border-t border-[var(--border-subtle)] space-y-4"
              >
                <Input
                  label='Type "DELETE" to confirm'
                  placeholder="DELETE"
                  value={deleteConfirmationInput}
                  onChange={(e) => setDeleteConfirmationInput(e.target.value)}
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
                    Permanently delete
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

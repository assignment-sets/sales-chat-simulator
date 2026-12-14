"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  UserPlus,
  Trash2,
  ShieldCheck,
  Copy,
  Check,
  RotateCw,
  Crown,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Loader } from "@/components/ui/Loader";
import { Avatar } from "@/components/ui/Avatar";
import { Modal } from "@/components/ui/Modal";
import { getPlanConfig, getQuotaLimit } from "@/lib/plans";
import { notify } from "@/lib/toast";
import { Organization, OrgRole } from "@/lib/tenant";

export interface WorkspaceMembersSectionProps {
  organization: Organization;
  userRole: OrgRole;
}

interface MemberItem {
  id: string;
  organization_id: string;
  user_id: string;
  role: OrgRole;
  created_at: string;
  email?: string;
  full_name?: string;
}

interface InvitationItem {
  id: string;
  email: string;
  role: string;
  created_at: string;
  token?: string;
  expires_at?: string;
}

export function WorkspaceMembersSection({
  organization,
  userRole,
}: WorkspaceMembersSectionProps) {
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [seatsUsed, setSeatsUsed] = useState<number | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"member" | "admin">("member");
  const [isInviting, setIsInviting] = useState(false);

  // Role modification and ownership transfer state
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [transferTarget, setTransferTarget] = useState<MemberItem | null>(null);
  const [isTransferring, setIsTransferring] = useState(false);
  const [resendingInviteId, setResendingInviteId] = useState<string | null>(
    null
  );

  const isOwnerOrAdmin = userRole === "owner" || userRole === "admin";
  const plan = getPlanConfig(organization.plan_tier);
  const seatLimit = getQuotaLimit(organization.plan_tier, "team_seats");
  const isSeatLimitReached =
    !isLoading && seatsUsed !== null && seatsUsed >= seatLimit;

  const fetchMembers = useCallback(async () => {
    try {
      setIsLoading(true);
      setSeatsUsed(null);
      const res = await fetch(`/api/organizations/${organization.id}/members`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to load members");
      }
      const data = await res.json();
      setMembers(data.members || []);
      setInvitations(data.invitations || []);
      setSeatsUsed(typeof data.seats_used === "number" ? data.seats_used : null);
      setCurrentUserId(data.current_user_id || "");
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : "Failed to load organization members"
      );
    } finally {
      setIsLoading(false);
    }
  }, [organization.id]);

  useEffect(() => {
    fetchMembers();
  }, [fetchMembers]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !inviteEmail.includes("@")) {
      notify.error("Please enter a valid email address");
      return;
    }

    try {
      setIsInviting(true);
      const res = await fetch(`/api/organizations/${organization.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          role: userRole === "owner" ? inviteRole : "member",
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to invite member");
      }

      const result = await res.json();
      if (result.result?.email_delivery === "queued") {
        notify.success(`Invitation email queued for ${inviteEmail}`);
      } else {
        notify.warning(
          "Invitation email could not be queued. Copy the link from Invitations."
        );
      }

      setInviteEmail("");
      fetchMembers();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to invite member"
      );
    } finally {
      setIsInviting(false);
    }
  };

  const handleCopyLink = async (token?: string) => {
    if (!token) return;
    const inviteUrl = `${window.location.origin}/invite/${token}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedToken(token);
      notify.success("Invite link copied to clipboard");
      setTimeout(() => {
        setCopiedToken((prev) => (prev === token ? null : prev));
      }, 2000);
    } catch {
      notify.error("Failed to copy link to clipboard");
    }
  };

  const handleRevokeInvite = async (invite: InvitationItem) => {
    if (!confirm(`Revoke invitation for ${invite.email}?`)) return;

    try {
      const res = await fetch(
        `/api/organizations/${organization.id}/members?inviteId=${invite.id}`,
        { method: "DELETE" }
      );

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to revoke invitation");
      }

      notify.success("Invitation revoked");
      setInvitations((prev) => prev.filter((i) => i.id !== invite.id));
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to revoke invitation"
      );
    }
  };

  const handleRemoveMember = async (member: MemberItem) => {
    const isSelf = member.user_id === currentUserId;
    const confirmMessage = isSelf
      ? "Are you sure you want to leave this organization?"
      : "Are you sure you want to remove this member?";

    if (!confirm(confirmMessage)) return;

    try {
      const res = await fetch(
        `/api/organizations/${organization.id}/members?memberId=${encodeURIComponent(member.id)}&userId=${encodeURIComponent(member.user_id)}`,
        { method: "DELETE" }
      );

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to remove member");
      }

      notify.success(isSelf ? "Left organization" : "Member removed");
      if (isSelf) {
        window.location.href = "/chats";
      } else {
        setMembers((prev) => prev.filter((m) => m.id !== member.id));
      }
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to remove member"
      );
    }
  };

  const handleRoleChange = async (
    member: MemberItem,
    newRole: "admin" | "member"
  ) => {
    if (member.role === newRole) return;
    try {
      setUpdatingMemberId(member.id);
      const res = await fetch(`/api/organizations/${organization.id}/members`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: member.id, userId: member.user_id, role: newRole }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update member role");
      }

      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, role: newRole } : m))
      );
      notify.success(
        `Updated ${member.full_name || member.email || "member"}'s role to ${newRole}`
      );
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to update member role"
      );
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const confirmTransferOwnership = async () => {
    if (!transferTarget) return;

    try {
      setIsTransferring(true);
      const res = await fetch(
        `/api/organizations/${organization.id}/transfer-ownership`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ newOwnerUserId: transferTarget.user_id }),
        }
      );

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to transfer ownership");
      }

      notify.success(
        `Ownership transferred to ${transferTarget.full_name || transferTarget.email}. You are now an Admin.`
      );
      setTransferTarget(null);
      window.location.reload();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to transfer ownership"
      );
    } finally {
      setIsTransferring(false);
    }
  };

  const handleResendInvite = async (invite: InvitationItem) => {
    try {
      setResendingInviteId(invite.id);
      const res = await fetch(
        `/api/organizations/${organization.id}/invitations/${invite.id}/resend`,
        { method: "POST" }
      );

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to resend invitation");
      }

      const data = await res.json();
      const updated = data.invitation;

      if (updated?.email_delivery === "queued") {
        notify.success(`Invitation email queued for ${invite.email}`);
      } else {
        notify.warning(
          "Invitation email could not be queued. Copy the new link from Invitations."
        );
      }
      fetchMembers();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to resend invitation"
      );
    } finally {
      setResendingInviteId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            Team Members
          </h2>
          <p className="text-sm text-[var(--ink-secondary)] mt-1 leading-relaxed text-pretty">
            Manage who has access to{" "}
            <span className="font-medium text-[var(--ink-primary)]">
              <bdi>{organization.name}</bdi>
            </span>
            .
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
          {seatsUsed ?? "—"} / {seatLimit} seats ({plan.name})
        </span>
      </div>

      {/* Invite New Member Card (Owners & Admins) */}
      {isOwnerOrAdmin && (
        <form
          onSubmit={handleInvite}
          className="p-5 sm:p-6 rounded-2xl bg-[var(--surface-canvas)] surface-card space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <UserPlus
              size={15}
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
              className="text-[var(--ink-muted)] shrink-0"
            />
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Invite a teammate
            </h3>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="flex-1 min-w-0">
              <Input
                type="email"
                aria-label="Teammate email address"
                placeholder={
                  isSeatLimitReached
                    ? `Seat limit reached on ${plan.name} plan`
                    : "colleague@company.com"
                }
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                disabled={isSeatLimitReached}
                required
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                value={userRole === "owner" ? inviteRole : "member"}
                onChange={(e) =>
                  setInviteRole(e.target.value as "member" | "admin")
                }
                aria-label="Invitation role"
                disabled={isSeatLimitReached}
                className="h-10 px-3 text-base sm:text-sm bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-xl text-[var(--ink-primary)] focus:outline-none focus:bg-[var(--surface-canvas)] focus:ring-2 focus:ring-[var(--focus-ring)]/10 focus:border-[var(--ink-primary)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
              >
                <option value="member">Member</option>
                {userRole === "owner" && <option value="admin">Admin</option>}
              </select>

              <Button
                type="submit"
                size="md"
                shape="rounded"
                isLoading={isInviting}
                disabled={isSeatLimitReached}
              >
                Invite
              </Button>
            </div>
          </div>

          {isSeatLimitReached && (
            <div className="flex items-center justify-between gap-2 pt-1 text-xs text-[var(--ink-muted)]">
              <span>Seat quota reached for this workspace.</span>
              <Link
                href="/pricing"
                className="font-semibold text-[var(--ink-primary)] hover:underline whitespace-nowrap"
              >
                View plans →
              </Link>
            </div>
          )}
        </form>
      )}

      {/* Active Members & Pending Invitations Card */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[var(--surface-canvas)] surface-card space-y-5">
        {isLoading ? (
          <div className="flex items-center justify-center h-40">
            <Loader size="md" srLabel="Loading members" />
          </div>
        ) : members.length === 0 ? (
          <div className="text-center py-10 text-xs text-[var(--ink-muted)]">
            No members found.
          </div>
        ) : (
          <>
            <div className="space-y-2.5">
              <div className="text-[11px] font-mono font-semibold text-[var(--ink-muted)] uppercase tracking-[0.05em]">
                Active Members ({members.length})
              </div>

              <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                {members.map((member) => {
                  const isSelf = member.user_id === currentUserId;
                  const displayName =
                    member.full_name ||
                    (isSelf
                      ? "You (Current Account)"
                      : `User ${member.user_id.slice(0, 8)}`);

                  return (
                    <div
                      key={member.id}
                      className="flex items-center justify-between gap-3 py-3.5 first:pt-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={member.full_name || member.email || "Member"}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[var(--ink-primary)] truncate">
                            <bdi>{displayName}</bdi>
                            {isSelf && member.full_name && (
                              <span className="ms-1.5 text-xs text-[var(--ink-muted)] font-normal">
                                (You)
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
                            {member.email ? `${member.email} · ` : ""}Joined{" "}
                            {new Date(member.created_at).toLocaleDateString()}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {userRole === "owner" &&
                        !isSelf &&
                        member.role !== "owner" ? (
                          <select
                            value={member.role}
                            onChange={(e) =>
                              handleRoleChange(
                                member,
                                e.target.value as "admin" | "member"
                              )
                            }
                            disabled={updatingMemberId === member.id}
                            aria-label={`Change role for ${displayName}`}
                            className="h-8 px-2.5 text-xs font-medium bg-[var(--surface-canvas)] border border-[var(--border-default)] rounded-lg text-[var(--ink-primary)] hover:border-[var(--border-strong)] focus:outline-none focus:ring-1 focus:ring-[var(--focus-ring)] cursor-pointer disabled:opacity-50"
                          >
                            <option value="member">Member</option>
                            <option value="admin">Admin</option>
                          </select>
                        ) : (
                          <span className="text-xs text-[var(--ink-secondary)] capitalize font-medium px-1.5">
                            {member.role}
                          </span>
                        )}

                        {/* Transfer ownership button (owner-only, target not self and not owner) */}
                        {userRole === "owner" &&
                          !isSelf &&
                          member.role !== "owner" && (
                            <button
                              type="button"
                              onClick={() => setTransferTarget(member)}
                              className="p-2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] rounded-lg transition-colors cursor-pointer tap-highlight-none app-focus"
                              title="Transfer workspace ownership"
                              aria-label={`Transfer ownership to ${displayName}`}
                            >
                              <Crown
                                size={15}
                                strokeWidth={1.75}
                                absoluteStrokeWidth
                              />
                            </button>
                          )}

                        {/* Remove button if permitted */}
                        {(isSelf ||
                          userRole === "owner" ||
                          (userRole === "admin" &&
                            member.role === "member")) &&
                          member.role !== "owner" && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(member)}
                              className="p-2 text-[var(--ink-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-surface-subtle)] rounded-lg transition-colors cursor-pointer tap-highlight-none app-focus"
                              title={
                                isSelf ? "Leave organization" : "Remove member"
                              }
                            >
                              <Trash2
                                size={15}
                                strokeWidth={1.75}
                                absoluteStrokeWidth
                              />
                            </button>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pending Invitations */}
            {invitations.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <div className="text-[11px] font-mono font-semibold text-[var(--ink-muted)] uppercase tracking-[0.05em]">
                  Pending Invitations ({invitations.length})
                </div>

                <div className="space-y-2">
                  {invitations.map((invite) => {
                    const expired = Boolean(
                      invite.expires_at &&
                        Date.parse(invite.expires_at) <= Date.now()
                    );
                    return (
                      <div
                        key={invite.id}
                        className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ShieldCheck
                            size={15}
                            strokeWidth={1.75}
                            absoluteStrokeWidth
                            aria-hidden="true"
                            className="text-[var(--ink-secondary)] shrink-0"
                          />
                          <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                            <bdi>{invite.email}</bdi>
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs text-[var(--ink-secondary)] font-medium me-1">
                            {expired ? "Expired" : "Pending"} ({invite.role})
                          </span>

                          {invite.token && !expired && (
                            <button
                              type="button"
                              onClick={() => handleCopyLink(invite.token)}
                              className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] rounded-lg transition-colors cursor-pointer tap-highlight-none app-focus"
                              title="Copy invitation link"
                              aria-label={`Copy invitation link for ${invite.email}`}
                            >
                              {copiedToken === invite.token ? (
                                <Check
                                  size={14}
                                  strokeWidth={2}
                                  absoluteStrokeWidth
                                  className="text-emerald-600"
                                />
                              ) : (
                                <Copy
                                  size={14}
                                  strokeWidth={1.75}
                                  absoluteStrokeWidth
                                />
                              )}
                            </button>
                          )}

                          {(userRole === "owner" ||
                            (userRole === "admin" &&
                              invite.role === "member")) && (
                            <button
                              type="button"
                              onClick={() => handleResendInvite(invite)}
                              disabled={resendingInviteId === invite.id}
                              className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] rounded-lg transition-colors cursor-pointer disabled:opacity-50 tap-highlight-none app-focus"
                              title="Resend invitation & refresh link"
                              aria-label={`Resend invitation for ${invite.email}`}
                            >
                              {resendingInviteId === invite.id ? (
                                <Loader size="sm" tone="current" decorative />
                              ) : (
                                <RotateCw
                                  size={14}
                                  strokeWidth={1.75}
                                  absoluteStrokeWidth
                                />
                              )}
                            </button>
                          )}

                          {(userRole === "owner" ||
                            (userRole === "admin" &&
                              invite.role === "member")) && (
                            <button
                              type="button"
                              onClick={() => handleRevokeInvite(invite)}
                              className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-surface-subtle)] rounded-lg transition-colors cursor-pointer tap-highlight-none app-focus"
                              title="Revoke invitation"
                              aria-label={`Revoke invitation for ${invite.email}`}
                            >
                              <Trash2
                                size={14}
                                strokeWidth={1.75}
                                absoluteStrokeWidth
                              />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Ownership Transfer Confirmation Modal */}
      <Modal
        isOpen={Boolean(transferTarget)}
        onClose={() => {
          if (!isTransferring) setTransferTarget(null);
        }}
        closeOnEscape={!isTransferring}
        size="sm"
        title="Transfer Workspace Ownership"
        titleId="transfer-ownership-title"
        icon={<Crown size={18} strokeWidth={1.75} absoluteStrokeWidth />}
        showEscHint
        footer={
          <div className="flex items-center gap-2.5 justify-end w-full">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setTransferTarget(null)}
              disabled={isTransferring}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={confirmTransferOwnership}
              isLoading={isTransferring}
            >
              Confirm transfer
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--ink-secondary)] leading-relaxed text-pretty">
          Are you sure you want to transfer ownership of{" "}
          <strong className="font-semibold text-[var(--ink-primary)]">
            <bdi>{organization.name}</bdi>
          </strong>{" "}
          to{" "}
          <strong className="font-semibold text-[var(--ink-primary)]">
            <bdi>
              {transferTarget?.full_name ||
                transferTarget?.email ||
                "this member"}
            </bdi>
          </strong>
          ? You will step down to an Admin role.
        </p>
      </Modal>
    </div>
  );
}

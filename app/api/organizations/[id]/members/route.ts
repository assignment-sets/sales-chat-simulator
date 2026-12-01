import { createServerSupabaseClient } from "@/utils/supabase/server";
import {
  apiError,
  apiSuccess,
  badRequest,
  forbidden,
  internalError,
  notFound,
  unauthorized,
} from "@/lib/api-response";
import { enforceRateLimits } from "@/lib/rate-limit";
import { validateOrgMembership } from "@/lib/tenant";
import { invalidateOrgMembers } from "@/lib/cache";
import { resolveTrustedAppOrigin } from "@/lib/security/csrf";
import { queueOrganizationInvitationEmail } from "@/lib/organization-invitation-email";

interface RouteContext {
  params: Promise<{
    id: string;
  }>;
}

export async function GET(request: Request, context: RouteContext) {
  const { id: orgId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  // Dual-check: verify caller is a member of this organization
  const { isMember, role } = await validateOrgMembership(supabase, user.id, orgId);
  if (!isMember || !role) {
    return notFound("Organization not found");
  }

  // 1. Fetch organization members (with profile info if available)
  let members: Array<{
    id: string;
    organization_id: string;
    user_id: string;
    role: string;
    created_at: string;
    email?: string;
    full_name?: string;
  }> = [];

  const { data: rpcMembers, error: rpcError } = await supabase.rpc(
    "get_organization_members",
    { target_org_id: orgId }
  );

  if (!rpcError && rpcMembers) {
    members = rpcMembers;
  } else {
    // Fallback if RPC migration hasn't run yet
    const { data: directMembers, error: membersError } = await supabase
      .from("organization_members")
      .select("id, organization_id, user_id, role, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: true });

    if (membersError) {
      return internalError("Failed to fetch organization members", membersError, "GET /api/organizations/[id]/members");
    }
    members = directMembers || [];
  }

  // 2. If caller is owner or admin, fetch pending invitations
  let invitations: Array<{
    id: string;
    email: string;
    role: string;
    created_at: string;
    token: string;
    expires_at: string;
  }> = [];
  let seatsUsed: number | null = null;
  if (role === "owner" || role === "admin") {
    const [invites, seatCount] = await Promise.all([
      supabase
        .from("organization_invitations")
        .select("id, email, role, created_at, token, expires_at")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false }),
      supabase.rpc("get_org_seat_count", { target_org_id: orgId }),
    ]);

    if (!invites.error && invites.data) {
      invitations = invites.data;
    }
    if (!seatCount.error && typeof seatCount.data === "number") {
      seatsUsed = seatCount.data;
    }
  }

  return apiSuccess({
    members: members || [],
    invitations,
    seats_used: seatsUsed,
    current_user_role: role,
    current_user_id: user.id,
  });
}

export async function POST(request: Request, context: RouteContext) {
  const { id: orgId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  // Dual-check: verify caller is owner or admin
  const { isMember, role } = await validateOrgMembership(supabase, user.id, orgId);
  if (!isMember || (role !== "owner" && role !== "admin")) {
    return forbidden("Only organization owners and admins can invite new members");
  }

  // Throttle invitations per organization before parsing the body
  const rateLimit = await enforceRateLimits(
    ["orgs.invite.org", `o:${orgId}`],
    ["orgs.invite.org.daily", `o:${orgId}`]
  );
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  let body: { email?: unknown; role?: unknown };
  try {
    body = await request.json();
  } catch (err) {
    return badRequest("Invalid JSON request body", err, "POST /api/organizations/[id]/members:parse");
  }

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const requestedRole = typeof body?.role === "string" ? body.role.trim().toLowerCase() : "member";

  if (requestedRole === "owner") {
    return badRequest(
      "Ownership cannot be granted via invitation. Transfer ownership to an existing member instead."
    );
  }
  if (requestedRole === "admin" && role !== "owner") {
    return forbidden("Only the workspace owner can grant the admin role");
  }

  const targetRole = requestedRole === "admin" ? "admin" : "member";

  if (!email || !email.includes("@")) {
    return badRequest("A valid email address is required");
  }

  // The database distinguishes a new seat reservation from rotating an existing one.
  const { data: result, error: rpcError } = await supabase.rpc("invite_or_add_org_member", {
    target_org_id: orgId,
    target_email: email,
    target_role: targetRole,
  });

  if (rpcError) {
    if (rpcError.code === "42501") {
      return forbidden("You do not have permission to manage this member or invitation");
    }
    if (rpcError.code === "23505" || rpcError.message?.includes("AlreadyMember:")) {
      return apiError("This user is already a member of this organization", 409);
    }
    if (rpcError.message?.includes("QuotaExceeded:")) {
      return forbidden("Team seat limit reached. Upgrade your workspace to invite more teammates.");
    }
    return internalError(
      "Failed to invite member",
      rpcError,
      "POST /api/organizations/[id]/members:rpc"
    );
  }

  // Seat usage and member lists changed; invalidate centralized org member caches.
  await invalidateOrgMembers(orgId);

  const resObj = (result && typeof result === "object" ? result : {}) as Record<string, unknown>;
  const origin = resolveTrustedAppOrigin(request);
  const token = typeof resObj.token === "string" ? resObj.token : null;
  const inviteUrl = token ? `${origin}/invite/${token}` : null;

  const emailDelivery = resObj.status === "invited" && inviteUrl
    ? await queueOrganizationInvitationEmail(email, inviteUrl)
    : "failed";

  return apiSuccess({
    success: true,
    result: {
      ...resObj,
      ...(inviteUrl ? { invite_url: inviteUrl } : {}),
      email_delivery: emailDelivery,
    },
  }, 201);
}

export async function PATCH(request: Request, context: RouteContext) {
  const { id: orgId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  const { isMember, role } = await validateOrgMembership(supabase, user.id, orgId);
  if (!isMember || !role) {
    return notFound("Organization not found");
  }

  if (role !== "owner" && role !== "admin") {
    return forbidden("Only organization owners and admins can update member roles");
  }

  // Throttle role updates
  const rateLimit = await enforceRateLimits(["orgs.member.role", `o:${orgId}`]);
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  let body: { memberId?: unknown; userId?: unknown; role?: unknown };
  try {
    body = await request.json();
  } catch (err) {
    return badRequest("Invalid JSON request body", err, "PATCH /api/organizations/[id]/members:parse");
  }

  const memberId = typeof body?.memberId === "string" ? body.memberId.trim() : "";
  const hasUserId = body?.userId !== undefined && body?.userId !== null;
  const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
  const newRole = typeof body?.role === "string" ? body.role.trim() : "";

  if (hasUserId && !userId) {
    return badRequest("userId must be a non-empty string when provided");
  }

  if (!memberId || !newRole) {
    return badRequest("memberId and role are required");
  }

  if (newRole !== "admin" && newRole !== "member") {
    return badRequest("Role must be either 'admin' or 'member'");
  }

  // Fetch the membership record being targeted
  let targetQuery = supabase
    .from("organization_members")
    .select("id, user_id, role")
    .eq("organization_id", orgId)
    .eq("id", memberId);

  if (userId) {
    targetQuery = targetQuery.eq("user_id", userId);
  }

  const { data: targetMember, error: targetError } = await targetQuery.maybeSingle();

  if (targetError || !targetMember || (userId && targetMember.user_id !== userId)) {
    return notFound("Member not found in this organization");
  }

  // Prevent demoting an owner
  if (targetMember.role === "owner") {
    return forbidden("Organization owners cannot be demoted");
  }

  // Only the workspace owner can grant or revoke admin status
  if (newRole === "admin" && role !== "owner") {
    return forbidden("Only the workspace owner can promote members to Admin");
  }
  if (targetMember.role === "admin" && role !== "owner") {
    return forbidden("Only the workspace owner can demote an Admin");
  }

  const { data: updatedMember, error: updateError } = await supabase
    .from("organization_members")
    .update({ role: newRole })
    .eq("id", targetMember.id)
    .eq("user_id", targetMember.user_id)
    .eq("organization_id", orgId)
    .select("id, user_id, role, created_at")
    .maybeSingle();

  if (updateError) {
    if (updateError.code === "42501") return forbidden("You do not have permission to update this member");
    return internalError("Failed to update member role", updateError, "PATCH /api/organizations/[id]/members");
  }

  if (!updatedMember) return notFound("Member not found in this organization");
  await invalidateOrgMembers(orgId, targetMember.user_id);

  return apiSuccess({ member: updatedMember });
}

export async function DELETE(request: Request, context: RouteContext) {
  const { id: orgId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  const { isMember, role } = await validateOrgMembership(supabase, user.id, orgId);
  if (!isMember || !role) {
    return notFound("Organization not found");
  }

  const { searchParams } = new URL(request.url);
  const inviteId = searchParams.get("inviteId");
  const memberId = searchParams.get("memberId")?.trim() || "";
  const targetUserId = searchParams.get("userId")?.trim() || "";

  // Revoke pending invitation if inviteId is provided
  if (inviteId) {
    if (role !== "owner" && role !== "admin") {
      return forbidden("Only organization owners and admins can revoke invitations");
    }

    const { data: invitation, error: inviteError } = await supabase
      .from("organization_invitations")
      .select("id, role")
      .eq("id", inviteId)
      .eq("organization_id", orgId)
      .maybeSingle();
    if (inviteError) {
      return internalError("Failed to verify invitation", inviteError, "DELETE /api/organizations/[id]/members:invite");
    }
    if (!invitation) return notFound("Invitation not found");
    if (role !== "owner" && invitation.role !== "member") {
      return forbidden("Only the workspace owner can manage admin invitations");
    }

    let inviteDelete = supabase.from("organization_invitations").delete()
      .eq("id", inviteId).eq("organization_id", orgId);
    if (role !== "owner") inviteDelete = inviteDelete.eq("role", "member");
    const { data: revoked, error: inviteDelErr } = await inviteDelete.select("id");
    if (inviteDelErr) {
      if (inviteDelErr.code === "42501") return forbidden("You do not have permission to revoke this invitation");
      return internalError("Failed to revoke invitation", inviteDelErr, "DELETE /api/organizations/[id]/members:invite");
    }
    if (!revoked?.length) return notFound("Invitation not found");

    await invalidateOrgMembers(orgId);
    return apiSuccess({ success: true, revoked: true });
  }

  if (!memberId && !targetUserId) {
    return badRequest("memberId or userId query parameter is required");
  }

  // Fetch the membership record being targeted
  let targetQuery = supabase
    .from("organization_members")
    .select("id, user_id, role")
    .eq("organization_id", orgId);

  if (memberId) {
    targetQuery = targetQuery.eq("id", memberId);
  }
  if (targetUserId) {
    targetQuery = targetQuery.eq("user_id", targetUserId);
  }

  const { data: targetMember, error: targetError } = await targetQuery.maybeSingle();

  if (targetError || !targetMember || (targetUserId && targetMember.user_id !== targetUserId)) {
    return notFound("Member not found in this organization");
  }

  const isSelf = targetMember.user_id === user.id;

  // Authorization check: either member is leaving themselves, or caller is owner/admin
  if (!isSelf && role !== "owner" && role !== "admin") {
    return forbidden("You do not have permission to remove members from this organization");
  }

  // Admins cannot remove the owner
  if (targetMember.role === "owner" && role !== "owner") {
    return forbidden("Admins cannot remove the organization owner");
  }

  if (!isSelf && targetMember.role === "admin" && role !== "owner") {
    return forbidden("Only the workspace owner can remove an Admin");
  }

  // Prevent sole owner from leaving without transferring ownership
  if (isSelf && targetMember.role === "owner") {
    const { count } = await supabase
      .from("organization_members")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("role", "owner");

    if (count !== null && count <= 1) {
      return badRequest("Cannot leave as the sole owner. Please transfer ownership or delete the organization.");
    }
  }

  const { data: deletedRows, error: deleteError } = await supabase
    .from("organization_members")
    .delete()
    .eq("id", targetMember.id)
    .eq("user_id", targetMember.user_id)
    .eq("organization_id", orgId)
    .select("id");

  if (deleteError) {
    if (deleteError.code === "42501") return forbidden("You do not have permission to remove this member");
    return internalError("Failed to remove member", deleteError, "DELETE /api/organizations/[id]/members");
  }

  if (!deletedRows || deletedRows.length === 0) {
    return notFound("Member could not be deleted");
  }

  await invalidateOrgMembers(orgId, targetMember.user_id);

  return apiSuccess({ success: true });
}

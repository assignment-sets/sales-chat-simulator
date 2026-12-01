import { createServerSupabaseClient } from "@/utils/supabase/server";
import {
  apiSuccess,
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
    inviteId: string;
  }>;
}

export async function POST(request: Request, context: RouteContext) {
  const { id: orgId, inviteId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  // Dual-check tenant scoping: caller must be owner or admin
  const { isMember, role } = await validateOrgMembership(supabase, user.id, orgId);
  if (!isMember || !role) {
    return notFound("Organization not found");
  }

  if (role !== "owner" && role !== "admin") {
    return forbidden("Only organization owners and admins can resend invitations");
  }

  // Throttle invite resends per organization
  const rateLimit = await enforceRateLimits(["orgs.invite.resend", `o:${orgId}`]);
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  // Call the atomic resend helper RPC to refresh the token and reset expiry to +7 days
  const { data: result, error: rpcError } = await supabase.rpc(
    "resend_organization_invitation",
    {
      target_org_id: orgId,
      target_invite_id: inviteId,
    }
  );

  if (rpcError) {
    if (rpcError.code === "42501") {
      return forbidden("You do not have permission to resend this invitation");
    }
    const errorMsg = rpcError.message || "";
    if (errorMsg.includes("QuotaExceeded:")) {
      return forbidden("Team seat limit reached. Free a seat before refreshing this invitation.");
    }
    if (errorMsg.includes("Invitation not found")) {
      return notFound("Invitation not found");
    }
    return internalError(
      "Failed to resend invitation",
      rpcError,
      "POST /api/organizations/[id]/invitations/[inviteId]/resend:rpc"
    );
  }

  await invalidateOrgMembers(orgId);

  const resObj = (result && typeof result === "object" ? result : {}) as Record<string, unknown>;
  const origin = resolveTrustedAppOrigin(request);
  const token = typeof resObj.token === "string" ? resObj.token : null;
  const inviteUrl = token ? `${origin}/invite/${token}` : null;
  const targetEmail = typeof resObj.email === "string" ? resObj.email : "";

  const emailDelivery = inviteUrl && targetEmail
    ? await queueOrganizationInvitationEmail(targetEmail, inviteUrl)
    : "failed";

  return apiSuccess({
    success: true,
    invitation: {
      ...resObj,
      invite_url: inviteUrl,
      email_delivery: emailDelivery,
    },
  });
}

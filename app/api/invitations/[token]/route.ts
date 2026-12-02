import { cookies } from "next/headers";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { createAdminSupabaseClient } from "@/utils/supabase/admin";
import {
  apiError,
  apiSuccess,
  badRequest,
  forbidden,
  internalError,
  notFound,
  unauthorized,
} from "@/lib/api-response";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  ACTIVE_ORG_COOKIE_NAME,
  ACTIVE_ORG_COOKIE_OPTIONS,
  INVITATION_INTENT_COOKIE_NAME,
} from "@/lib/tenant";
import { invalidateOrgMembers } from "@/lib/cache";

interface RouteContext {
  params: Promise<{
    token: string;
  }>;
}

function getClientIp(request: Request): string {
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }

  return "127.0.0.1";
}

export async function GET(request: Request, context: RouteContext) {
  const { token } = await context.params;

  if (!token || typeof token !== "string" || token.trim().length === 0) {
    return badRequest("Invitation token is required");
  }

  const cleanToken = token.trim();
  const ip = getClientIp(request);
  const rateLimit = await enforceRateLimit("invitations.view", `ip:${ip}`);
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  const adminSupabase = createAdminSupabaseClient();
  if (!adminSupabase) {
    return internalError(
      "Failed to fetch invitation details",
      new Error("Admin Supabase client is not configured"),
      "GET /api/invitations/[token]:admin"
    );
  }

  const { data: invitation, error: rpcError } = await adminSupabase.rpc(
    "get_invitation_by_token",
    { invite_token: cleanToken }
  );

  if (rpcError) {
    return internalError(
      "Failed to fetch invitation details",
      rpcError,
      "GET /api/invitations/[token]:rpc"
    );
  }

  if (!invitation) {
    return notFound("Invitation not found or has expired");
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let isAlreadyMember = false;
  const invOrgId = (invitation as any)?.organization?.id;

  if (user && invOrgId) {
    const { data: memberRecord } = await supabase
      .from("organization_members")
      .select("id")
      .eq("organization_id", invOrgId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (memberRecord) {
      isAlreadyMember = true;
    }
  }

  const response = apiSuccess({
    invitation,
    current_user: user ? { id: user.id, email: user.email } : null,
    is_already_member: isAlreadyMember,
  });

  const isExpired = Boolean((invitation as { is_expired?: boolean }).is_expired);
  if (!isExpired && !isAlreadyMember) {
    response.cookies.set(INVITATION_INTENT_COOKIE_NAME, cleanToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 7200,
    });
  }

  return response;
}

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;

  if (!token || typeof token !== "string" || token.trim().length === 0) {
    return badRequest("Invitation token is required");
  }

  const cleanToken = token.trim();
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized("Please sign in to accept this invitation");
  }

  const rateLimit = await enforceRateLimit("invitations.accept", `u:${user.id}`);
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  const { data, error } = await supabase.rpc("accept_organization_invitation", {
    invite_token: cleanToken,
  });

  if (error) {
    const errorMsg = error.message || "Failed to accept invitation";
    if (error.code === "P0001" && errorMsg === "INVITATION_ALREADY_MEMBER") {
      return apiError("You are already a member of this organization", 409);
    }
    if (errorMsg.toLowerCase().includes("expired")) {
      return badRequest("This invitation has expired", error, "POST /api/invitations/[token]:expired");
    }
    if (
      error.code === "42501" ||
      errorMsg.toLowerCase().includes("issued for") ||
      errorMsg.toLowerCase().includes("verified")
    ) {
      if (errorMsg.toLowerCase().includes("issued for")) {
        return forbidden("This invitation was issued for a different email address");
      }
      return forbidden(errorMsg);
    }
    if (errorMsg.toLowerCase().includes("not found")) {
      return notFound("Invitation not found or already accepted");
    }
    return badRequest(errorMsg, error, "POST /api/invitations/[token]:rpc");
  }

  const result = data as {
    status: string;
    organization_id: string;
    role: string;
  };

  // Set active organization cookie so the user switches into the accepted workspace
  if (result?.organization_id) {
    const cookieStore = await cookies();
    cookieStore.set(
      ACTIVE_ORG_COOKIE_NAME,
      result.organization_id,
      ACTIVE_ORG_COOKIE_OPTIONS
    );
    cookieStore.delete(INVITATION_INTENT_COOKIE_NAME);

    // Invalidate cached member lists
    await invalidateOrgMembers(result.organization_id, user.id);
  }

  return apiSuccess({
    success: true,
    organization_id: result?.organization_id,
    role: result?.role,
  });
}

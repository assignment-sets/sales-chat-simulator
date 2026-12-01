import { createServerSupabaseClient } from "@/utils/supabase/server";
import { createAdminSupabaseClient } from "@/utils/supabase/admin";
import {
  apiSuccess,
  badRequest,
  forbidden,
  internalError,
  unauthorized,
} from "@/lib/api-response";
import { getActiveOrganization } from "@/lib/tenant";
import { normalizePlanTier, PlanTier } from "@/lib/plans";
import { enforceRateLimit } from "@/lib/rate-limit";
import { invalidateOrgTier } from "@/lib/cache";
import { requireOrganizationWriteAccess } from "@/lib/organization-write-access";

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  const activeContext = await getActiveOrganization(supabase, user.id, user.email);
  if (!activeContext) {
    return internalError("Failed to resolve active organization");
  }

  const { organization, role } = activeContext;

  if (role !== "owner" && role !== "admin") {
    return forbidden("Only organization owners and admins can switch subscription plans");
  }

  // Throttle billing-sensitive plan changes
  const rateLimit = await enforceRateLimit("orgs.tier.org", `o:${organization.id}`);
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  let body: { plan_tier?: unknown };
  try {
    body = await request.json();
  } catch (err) {
    return badRequest("Invalid JSON body", err);
  }

  if (typeof body?.plan_tier !== "string") {
    return badRequest("plan_tier is required");
  }

  const targetTier: PlanTier = normalizePlanTier(body.plan_tier);

  // Self-service plan upgrade guard:
  // Always disabled in production (regardless of ALLOW_SELF_SERVE_TIER_SWITCH)
  // and disabled by default in all other environments.
  const isProductionEnv =
    process.env.NODE_ENV === "production" ||
    process.env.APP_ENV === "production" ||
    process.env.VERCEL_ENV === "production";
  const allowSelfServe =
    !isProductionEnv && process.env.ALLOW_SELF_SERVE_TIER_SWITCH === "true";
  if (!allowSelfServe) {
    return forbidden(
      "Self-service plan upgrades are currently disabled pending billing integration. Please contact sales to upgrade your plan."
    );
  }

  const writeDenied = await requireOrganizationWriteAccess(supabase, organization.id);
  if (writeDenied) return writeDenied;

  // When self-serve is explicitly enabled in non-production dev/test, require service-role admin client
  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    return internalError(
      "Admin client unavailable for plan tier update",
      null,
      "POST /api/organizations/tier:missingAdmin"
    );
  }

  // Call secure RPC to update organization plan tier
  const { data: result, error: rpcError } = await adminClient.rpc(
    "update_organization_plan_tier",
    {
      target_org_id: organization.id,
      new_tier: targetTier,
    }
  );

  if (rpcError) {
    return internalError(
      "Failed to update organization plan",
      rpcError,
      "POST /api/organizations/tier"
    );
  }

  await invalidateOrgTier(organization.id);

  return apiSuccess({
    organization_id: organization.id,
    plan_tier: targetTier,
    result,
  });
}

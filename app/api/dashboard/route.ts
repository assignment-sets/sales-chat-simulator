import { createServerSupabaseClient } from "@/utils/supabase/server";
import {
  apiSuccess,
  forbidden,
  internalError,
  unauthorized,
} from "@/lib/api-response";
import { cached } from "@/lib/cache";
import { dashboardKey } from "@/lib/cache/keys";
import { CACHE_TTLS } from "@/lib/cache/policies";
import {
  DashboardLoadError,
  loadDashboard,
  type DashboardPayload,
} from "@/lib/dashboard";
import { requireFeature } from "@/lib/entitlements";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getActiveOrganization } from "@/lib/tenant";

export type {
  DashboardActivityPoint,
  DashboardAnalytics,
  DashboardKpiSummary,
  DashboardMemberSummary,
  DashboardPayload,
  DashboardScenarioPoint,
  DashboardScorePoint,
} from "@/lib/dashboard";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  const rateLimit = await enforceRateLimit("dashboard.read", `u:${user.id}`);
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  const activeContext = await getActiveOrganization(supabase, user.id, user.email);
  if (!activeContext) {
    return internalError("Failed to resolve active organization");
  }

  const { organization, role } = activeContext;

  if (role !== "owner" && role !== "admin") {
    return forbidden("Team oversight is restricted to organization owners and admins");
  }

  // Enforce Pro/Scale plan tier requirement for Team Oversight Dashboard
  const featureGate = requireFeature(organization, "team_dashboard");
  if (!featureGate.ok) {
    return featureGate.response;
  }

  // Auth, role and feature checks above stay outside the cache. The payload is
  // org-scoped only; `currentUserRole` is added per caller afterwards.
  let payload: DashboardPayload;
  try {
    payload = await cached(
      dashboardKey(organization.id),
      CACHE_TTLS.dashboard,
      () => loadDashboard(supabase, organization.id)
    );
  } catch (error) {
    if (error instanceof DashboardLoadError) {
      return internalError(error.message, error.internal, error.context);
    }
    return internalError("Failed to load dashboard", error, "GET /api/dashboard");
  }

  return apiSuccess({
    ...payload,
    currentUserRole: role,
  });
}

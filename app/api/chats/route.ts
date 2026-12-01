import { createServerSupabaseClient } from "@/utils/supabase/server";
import {
  apiError,
  apiSuccess,
  badRequest,
  forbidden,
  internalError,
  unauthorized,
} from "@/lib/api-response";
import { checkQuota, requireFeature } from "@/lib/entitlements";
import { enforceRateLimit, enforceRateLimits } from "@/lib/rate-limit";
import { requireOrganizationWriteAccess } from "@/lib/organization-write-access";
import {
  getActiveOrganization,
  resolveExplicitOrganization,
} from "@/lib/tenant";
import { invalidate } from "@/lib/cache";
import {
  dashboardKey,
  memberChatsKey,
  pricingKey,
} from "@/lib/cache/keys";

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  const rateLimit = await enforceRateLimit("chats.list", `u:${user.id}`);
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  // Resolve active organization context
  const activeContext = await getActiveOrganization(supabase, user.id, user.email);
  if (!activeContext) {
    return internalError("Failed to resolve organization context");
  }

  const { organization, role } = activeContext;
  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope"); // 'personal' | 'team'
  const search = searchParams.get("search") || searchParams.get("q");
  const statusParam = searchParams.get("status")?.toUpperCase();

  const isTeamScope = scope === "team" && (role === "owner" || role === "admin");
  if (isTeamScope) {
    const featureGate = requireFeature(organization, "team_dashboard");
    if (!featureGate.ok) return featureGate.response;
  }

  // Dual-check tenant scoping:
  // - Default: personal practice simulations for the current user
  // - 'team' scope is only permitted for owner or admin roles
  let query = supabase
    .from("chats")
    .select(
      "id, product_name, product_description, status, score, evaluation_outcome, user_id, organization_id, created_at, updated_at"
    )
    .eq("organization_id", organization.id);

  if (isTeamScope) {
    // Admin team view: all simulations in the active org
  } else {
    // Personal practice simulations
    query = query.eq("user_id", user.id);
  }

  // Search filter across title and scenario description
  if (search?.trim()) {
    const cleanSearch = search
      .trim()
      .slice(0, 100)
      .replace(/[,()]/g, "");
    if (cleanSearch) {
      const escapedSearch = cleanSearch.replace(/[\\%_]/g, "\\$&");
      query = query.or(
        `product_name.ilike.%${escapedSearch}%,product_description.ilike.%${escapedSearch}%`
      );
    }
  }

  // Status filter: default to non-archived simulations
  if (statusParam === "ARCHIVED") {
    query = query.eq("status", "ARCHIVED");
  } else if (statusParam === "ACTIVE") {
    query = query.eq("status", "ACTIVE");
  } else if (statusParam === "ALL") {
    // No status restriction
  } else {
    // Default aligned in design interview: return active and completed drills, hide archived
    query = query.neq("status", "ARCHIVED");
  }

  const { data: chats, error } = await query
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return internalError("Failed to fetch chats", error, "GET /api/chats");
  }

  return apiSuccess({
    chats: chats || [],
    active_organization_id: organization.id,
    role,
    scope: isTeamScope ? "team" : "personal",
  });
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized();
  }

  // Throttle simulation creation before touching the database or quota checks
  const rateLimit = await enforceRateLimits(
    ["chats.create.user", `u:${user.id}`],
    ["chats.create.user.daily", `u:${user.id}`]
  );
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  let body: {
    organization_id?: unknown;
    product_name?: unknown;
    product_description?: unknown;
  };
  try {
    body = await request.json();
  } catch (err) {
    return badRequest("Invalid JSON request body", err, "POST /api/chats:parse");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return badRequest("Invalid JSON request body", undefined, "POST /api/chats:parse");
  }

  const orgResult = await resolveExplicitOrganization(
    supabase,
    user.id,
    body.organization_id
  );
  if (!orgResult.ok) {
    return apiError(orgResult.error, orgResult.status, undefined, "POST /api/chats");
  }
  const activeContext = orgResult;

  const { product_name, product_description } = body;

  if (
    typeof product_name !== "string" ||
    typeof product_description !== "string" ||
    !product_name.trim() ||
    !product_description.trim()
  ) {
    return badRequest("product_name and product_description are required");
  }

  const cleanName = product_name.trim();
  const cleanDescription = product_description.trim();

  if (cleanName.length > 120) {
    return badRequest("product_name must be 120 characters or fewer");
  }

  if (cleanDescription.length > 2000) {
    return badRequest("product_description must be 2,000 characters or fewer");
  }

  const writeDenied = await requireOrganizationWriteAccess(supabase, activeContext.organization.id);
  if (writeDenied) return writeDenied;

  // Enforce monthly simulation quota for the active organization's plan tier
  const quota = await checkQuota(supabase, {
    type: "monthly_simulations",
    organization: activeContext.organization,
  });
  if (!quota.ok) {
    return quota.response;
  }

  // Insert chat linked explicitly to both the author user and active organization
  // Try atomic RPC first to prevent concurrent quota race condition, fall back to standard insert if RPC pending
  const { data: rpcChat, error: rpcError } = await supabase.rpc(
    "create_chat_with_quota",
    {
      target_org_id: activeContext.organization.id,
      target_product_name: cleanName,
      target_product_description: cleanDescription,
    }
  );

  if (!rpcError && rpcChat) {
    await invalidate(
      dashboardKey(activeContext.organization.id),
      pricingKey(activeContext.organization.id),
      memberChatsKey(activeContext.organization.id, user.id)
    );
    return apiSuccess({ chat: rpcChat }, 201);
  }

  if (rpcError?.code !== "PGRST202") {
    if (rpcError?.message.startsWith("WorkspaceWriteDenied:")) {
      return forbidden("Your seat is read-only in this workspace.");
    }
    if (rpcError?.message?.includes("QuotaExceeded:")) {
      return forbidden(
        "Monthly simulation limit reached. Upgrade your workspace for more monthly sessions."
      );
    }
    return internalError(
      "Failed to create simulation",
      rpcError ?? new Error("create_chat_with_quota returned empty result"),
      "POST /api/chats:rpc"
    );
  }

  // Only fall back to direct insert when RPC is unavailable on remote (PGRST202)
  const { data: chat, error } = await supabase
    .from("chats")
    .insert({
      user_id: user.id,
      organization_id: activeContext.organization.id,
      product_name: cleanName,
      product_description: cleanDescription,
      status: "ACTIVE",
    })
    .select()
    .single();

  if (error) {
    if (error.message.startsWith("WorkspaceWriteDenied:")) {
      return forbidden("Your seat is read-only in this workspace.");
    }
    if (error.message?.includes("QuotaExceeded:")) {
      return forbidden(
        "Monthly simulation limit reached. Upgrade your workspace for more monthly sessions."
      );
    }
    return internalError(
      "Failed to create simulation",
      error,
      "POST /api/chats:insert"
    );
  }

  // Chat persisted (fallback path): drop org aggregates for this org and user.
  await invalidate(
    dashboardKey(activeContext.organization.id),
    pricingKey(activeContext.organization.id),
    memberChatsKey(activeContext.organization.id, user.id)
  );

  return apiSuccess({ chat }, 201);
}

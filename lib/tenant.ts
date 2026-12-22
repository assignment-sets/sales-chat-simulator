import { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { normalizePlanTier, PlanTier } from "@/lib/plans";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ACTIVE_ORG_COOKIE_NAME = "saleschat_active_org_id";
export const INVITATION_INTENT_COOKIE_NAME = "saleschat_pending_invite_token";

export const ACTIVE_ORG_COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax" as const,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 24 * 365, // 1 year
};

export type OrgRole = "owner" | "admin" | "member";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan_tier: PlanTier;
  dodo_customer_id?: string | null;
  dodo_subscription_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrganizationMembership {
  id: string;
  organization_id: string;
  user_id: string;
  role: OrgRole;
  created_at: string;
  organization: Organization;
}

export interface ActiveOrgContext {
  organization: Organization;
  role: OrgRole;
  allOrganizations: OrganizationMembership[];
}

/**
 * Fetches all organizations that the user belongs to along with their roles.
 */
export async function getUserOrganizations(
  supabase: SupabaseClient,
  userId: string
): Promise<OrganizationMembership[] | null> {
  const { data, error } = await supabase
    .from("organization_members")
    .select(`
      id,
      organization_id,
      user_id,
      role,
      created_at,
      organization:organizations(id, name, slug, plan_tier, created_at, updated_at)
    `)
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (error || !data) {
    if (error) {
      console.error("Error fetching user organizations:", {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
      });
    }
    return null;
  }

  // Filter out any members where organization join might have failed and normalize plan_tier
  const memberships = (data as unknown as OrganizationMembership[]).filter(
    (m) => m && m.organization && m.organization.id
  );

  // Resolve effective plan tiers via the SECURITY DEFINER RPC so members without
  // direct SELECT access on dodo_subscriptions still receive accurate tiers,
  // failing closed to "starter" if the RPC fails or omits a paid workspace.
  const needsEntitlementCheck = memberships.some((m) => {
    const normalizedTier = normalizePlanTier(m.organization.plan_tier);
    return normalizedTier !== "starter";
  });

  type OrgEntitlementRow = {
    organization_id?: string | null;
    id?: string | null;
    effective_plan_tier?: string | null;
    plan_tier?: string | null;
  };

  const entitlementMap = new Map<string, PlanTier>();
  let entitlementLookupFailed = false;

  if (needsEntitlementCheck) {
    if (typeof supabase.rpc !== "function") {
      entitlementLookupFailed = true;
    } else {
      const { data: entitlementRows, error: entitlementError } = await supabase.rpc(
        "get_my_org_entitlements"
      );

      if (entitlementError || !Array.isArray(entitlementRows)) {
        entitlementLookupFailed = true;
        if (entitlementError) {
          console.error("Error resolving organization entitlements via get_my_org_entitlements:", {
            message: entitlementError.message,
            code: entitlementError.code,
          });
        }
      } else {
        for (const row of entitlementRows as OrgEntitlementRow[]) {
          const orgId = row?.organization_id ?? row?.id;
          const rawTier = row?.effective_plan_tier ?? row?.plan_tier;
          if (typeof orgId === "string" && orgId && typeof rawTier === "string") {
            entitlementMap.set(orgId, normalizePlanTier(rawTier));
          }
        }
      }
    }
  }

  return memberships.map((m) => {
    const normalizedTier = normalizePlanTier(m.organization.plan_tier);
    let effectiveTier: PlanTier = normalizedTier;

    if (normalizedTier !== "starter") {
      if (entitlementLookupFailed || !entitlementMap.has(m.organization.id)) {
        effectiveTier = "starter";
      } else {
        effectiveTier = entitlementMap.get(m.organization.id) ?? "starter";
      }
    }

    return {
      ...m,
      organization: {
        ...m.organization,
        plan_tier: effectiveTier,
      },
    };
  });
}

/**
 * Resolves the active organization for the user.
 * - Reads `saleschat_active_org_id` cookie.
 * - If cookie matches a valid membership, uses it.
 * - Otherwise falls back to primary org or creates a default workspace.
 */
export async function getActiveOrganization(
  supabase: SupabaseClient,
  userId: string,
  userEmail?: string,
  userName?: string
): Promise<ActiveOrgContext | null> {
  let memberships = await getUserOrganizations(supabase, userId);
  if (!memberships) {
    console.error("Active workspace resolution failed", {
      stage: "initial_fetch",
      userId,
    });
    return null;
  }

  if (memberships.length === 0) {
    const baseName = userName?.trim() || userEmail?.split("@")[0] || "My";
    const capitalized = baseName.charAt(0).toUpperCase() + baseName.slice(1);
    const { error } = await supabase.rpc(
      "ensure_default_organization",
      { org_name: `${Array.from(capitalized).slice(0, 38).join("")}'s Workspace` }
    );
    if (error) {
      console.error("Failed to provision default organization", {
        stage: "provision_rpc",
        userId,
        code: error.code,
        message: error.message,
      });
      return null;
    }
    memberships = await getUserOrganizations(supabase, userId);
    if (!memberships?.length) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      memberships = await getUserOrganizations(supabase, userId);
    }
  }

  if (!memberships?.length) {
    console.error("Active workspace resolution failed", {
      stage: "post_provision_fetch",
      userId,
      result: memberships === null ? "error" : "empty",
    });
    return null;
  }

  let cookieOrgId: string | undefined;
  try {
    const cookieStore = await cookies();
    cookieOrgId = cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value;
  } catch {
    // cookies() might fail in certain environments or contexts
  }

  // Find membership matching cookie
  let activeMembership = cookieOrgId
    ? memberships.find((m) => m.organization_id === cookieOrgId)
    : undefined;

  // Fallback to first membership
  if (!activeMembership) {
    activeMembership = memberships[0];
  }

  // Try to persist the cookie if changed or not present
  if (cookieOrgId !== activeMembership.organization_id) {
    try {
      const cookieStore = await cookies();
      cookieStore.set(
        ACTIVE_ORG_COOKIE_NAME,
        activeMembership.organization_id,
        ACTIVE_ORG_COOKIE_OPTIONS
      );
    } catch {
      // In Server Components, cookie setting might throw; this is expected and safe
    }
  }

  return {
    organization: activeMembership.organization,
    role: activeMembership.role,
    allOrganizations: memberships,
  };
}

/**
 * Validates whether a user belongs to a specific organization.
 */
export async function validateOrgMembership(
  supabase: SupabaseClient,
  userId: string,
  orgId: string
): Promise<{ isMember: boolean; role: OrgRole | null }> {
  const { data, error } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", orgId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) {
    return { isMember: false, role: null };
  }

  return { isMember: true, role: data.role as OrgRole };
}

export type ExplicitOrgResolution =
  | {
      ok: true;
      organization: Organization;
      role: OrgRole;
      allOrganizations: OrganizationMembership[];
    }
  | {
      ok: false;
      status: 400 | 403 | 409 | 500;
      error: string;
    };

/**
 * Resolves an explicitly requested workspace organization for mutation endpoints,
 * failing cleanly on missing/malformed IDs, revoked membership, or stale tab cookies.
 */
export async function resolveExplicitOrganization(
  supabase: SupabaseClient,
  userId: string,
  requestedOrgId: unknown
): Promise<ExplicitOrgResolution> {
  const normalizedOrgId =
    typeof requestedOrgId === "string" ? requestedOrgId.trim() : "";

  if (!normalizedOrgId || !UUID_REGEX.test(normalizedOrgId)) {
    return {
      ok: false,
      status: 400,
      error: "organization_id is required",
    };
  }

  const memberships = await getUserOrganizations(supabase, userId);
  if (!memberships) {
    return { ok: false, status: 500, error: "Failed to verify your workspace access." };
  }
  const targetLower = normalizedOrgId.toLowerCase();
  const membership = memberships.find(
    (m) => m.organization_id.toLowerCase() === targetLower
  );

  if (!membership) {
    return {
      ok: false,
      status: 403,
      error: "You no longer have access to the selected workspace. Please refresh.",
    };
  }

  let cookieOrgId: string | undefined;
  try {
    const cookieStore = await cookies();
    cookieOrgId = cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value?.trim();
  } catch {
    // cookies() might fail in certain environments or contexts
  }

  if (cookieOrgId && cookieOrgId.toLowerCase() !== targetLower) {
    return {
      ok: false,
      status: 409,
      error: "Active workspace changed in another tab. Please refresh and try again.",
    };
  }

  return {
    ok: true,
    organization: membership.organization,
    role: membership.role,
    allOrganizations: memberships,
  };
}

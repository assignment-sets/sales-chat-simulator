import { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { forbidden, internalError, notFound } from "@/lib/api-response";
import {
  FeatureFlag,
  getPlanConfig,
  getQuotaLimit,
  hasFeature,
  normalizePlanTier,
  PlanTier,
} from "@/lib/plans";
import type { Organization } from "@/lib/tenant";

export type GuardResult =
  | { ok: true; current?: number; limit?: number; planTier?: PlanTier }
  | {
      ok: false;
      response: NextResponse;
      current?: number;
      limit?: number;
      planTier?: PlanTier;
    };

const FEATURE_ERROR_MESSAGES: Record<FeatureFlag, string> = {
  detailed_ai_feedback:
    "Detailed AI Coaching Breakdown is a Pro feature. Upgrade your workspace to Pro or Scale to unlock line-by-line critiques.",
  team_dashboard:
    "Team Oversight Dashboard & Rep Analytics require the Pro or Scale plan.",
};

export type SubscriptionEntitlementRecord = {
  status?: string | null;
  plan_tier?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean | null;
};

/**
 * Determines whether a persisted Dodo subscription still grants paid entitlements
 * at `now`.
 * - `active`: active billing cycle
 * - `cancelled`: only while `cancel_at_period_end` is true and `current_period_end > now`
 * - `past_due`: only during an unexpired grace window (`current_period_end > now`)
 * - `on_hold`, `paused`, `failed`, `expired`, `pending`: non-entitling
 */
export function isSubscriptionEntitling(
  sub: SubscriptionEntitlementRecord | null | undefined,
  now: Date = new Date()
): boolean {
  if (!sub || !sub.status) return false;

  if (sub.status === "active") {
    return true;
  }

  const periodEndMs = sub.current_period_end ? Date.parse(sub.current_period_end) : NaN;
  const hasFuturePeriodEnd = Number.isFinite(periodEndMs) && periodEndMs > now.getTime();

  if (sub.status === "cancelled") {
    return Boolean(sub.cancel_at_period_end && hasFuturePeriodEnd);
  }

  if (sub.status === "past_due") {
    return hasFuturePeriodEnd;
  }

  return false;
}

/**
 * Resolves the authoritative plan tier for an organization, verifying that any
 * linked Dodo subscription (`dodo_subscription_id`) is still entitling.
 */
export async function resolveEffectiveOrgPlanTier(
  supabase: SupabaseClient,
  organization: {
    id?: string | null;
    plan_tier?: string | null;
    dodo_subscription_id?: string | null;
  },
  now: Date = new Date()
): Promise<{ planTier: PlanTier; error?: unknown }> {
  const normalized = normalizePlanTier(organization.plan_tier);
  if (normalized === "starter" || !organization.dodo_subscription_id) {
    return { planTier: normalized };
  }

  const { data: sub, error } = await supabase
    .from("dodo_subscriptions")
    .select("status, plan_tier, current_period_end, cancel_at_period_end")
    .eq("id", organization.dodo_subscription_id)
    .maybeSingle();

  if (error) {
    return { planTier: "starter", error };
  }

  if (!isSubscriptionEntitling(sub, now)) {
    return { planTier: "starter" };
  }

  return { planTier: normalizePlanTier(sub?.plan_tier ?? normalized) };
}

/**
 * Synchronous feature gate check when the Organization object is already loaded.
 */
export function requireFeature(
  organization: Pick<Organization, "plan_tier"> | { plan_tier?: string | null },
  feature: FeatureFlag
): GuardResult {
  const planTier = normalizePlanTier(organization.plan_tier);
  if (!hasFeature(planTier, feature)) {
    return {
      ok: false,
      planTier,
      response: forbidden(FEATURE_ERROR_MESSAGES[feature]),
    };
  }

  return { ok: true, planTier };
}

/**
 * Asynchronous feature gate check when only an organizationId is available.
 */
export async function requireOrgFeature(
  supabase: SupabaseClient,
  organizationId: string | undefined | null,
  feature: FeatureFlag
): Promise<GuardResult> {
  if (!organizationId) {
    return {
      ok: false,
      response: notFound("Organization not found"),
    };
  }

  const { data: org, error } = await supabase
    .from("organizations")
    .select("id, plan_tier, dodo_subscription_id")
    .eq("id", organizationId)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      response: internalError(
        "Failed to verify organization plan",
        error,
        `requireOrgFeature:${feature}`
      ),
    };
  }

  if (!org) {
    return {
      ok: false,
      response: notFound("Organization not found"),
    };
  }

  const resolved = await resolveEffectiveOrgPlanTier(supabase, org);
  if (resolved.error) {
    return {
      ok: false,
      response: internalError(
        "Failed to verify organization subscription",
        resolved.error,
        `requireOrgFeature:${feature}:sub`
      ),
    };
  }

  return requireFeature({ plan_tier: resolved.planTier }, feature);
}

export type CheckQuotaParams = {
  type: "monthly_simulations" | "team_seats";
  organization?: Pick<Organization, "id" | "plan_tier"> & {
    dodo_subscription_id?: string | null;
  };
  organizationId?: string;
};

/**
 * Returns the UTC timestamp for the 1st of the current calendar month (00:00:00.000Z).
 */
export function getStartOfCurrentMonthUTC(): string {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0)
  ).toISOString();
}

/**
 * Unified server-side quota guard for organization-scoped limits:
 * - `monthly_simulations`: chats created in the organization during the current UTC month
 * - `team_seats`: active members + pending invitations in the organization
 */
export async function checkQuota(
  supabase: SupabaseClient,
  params: CheckQuotaParams
): Promise<GuardResult> {
  // Resolve organization ID and plan_tier for org-scoped quotas
  let orgId = params.organization?.id || params.organizationId;
  let rawTier: string | undefined = params.organization?.plan_tier;
  let dodoSubscriptionId: string | null | undefined =
    params.organization?.dodo_subscription_id;

  if (!orgId) {
    return {
      ok: false,
      response: notFound("Organization not found"),
    };
  }

  if (!rawTier || dodoSubscriptionId === undefined) {
    const { data: orgRow, error: orgError } = await supabase
      .from("organizations")
      .select("id, plan_tier, dodo_subscription_id")
      .eq("id", orgId)
      .maybeSingle();

    if (orgError) {
      return {
        ok: false,
        response: internalError(
          "Failed to verify organization plan",
          orgError,
          `checkQuota:${params.type}:org`
        ),
      };
    }

    if (!orgRow) {
      return {
        ok: false,
        response: notFound("Organization not found"),
      };
    }

    orgId = orgRow.id;
    rawTier = orgRow.plan_tier;
    dodoSubscriptionId = orgRow.dodo_subscription_id;
  }

  const resolved = await resolveEffectiveOrgPlanTier(supabase, {
    id: orgId,
    plan_tier: rawTier,
    dodo_subscription_id: dodoSubscriptionId,
  });

  if (resolved.error) {
    return {
      ok: false,
      response: internalError(
        "Failed to verify organization subscription",
        resolved.error,
        `checkQuota:${params.type}:sub`
      ),
    };
  }

  const planTier = resolved.planTier;
  const plan = getPlanConfig(planTier);
  const limit = getQuotaLimit(planTier, params.type);

  // 3. Check monthly simulations count
  if (params.type === "monthly_simulations") {
    const { data: count, error } = await supabase.rpc(
      "get_org_monthly_simulation_count",
      { target_org_id: orgId }
    );

    if (error || !Number.isSafeInteger(count) || count < 0) {
      return {
        ok: false,
        response: internalError(
          "Failed to check monthly simulation quota",
          error,
          "checkQuota:monthly_simulations"
        ),
      };
    }

    const currentCount = count as number;
    if (currentCount >= limit) {
      return {
        ok: false,
        current: currentCount,
        limit,
        planTier,
        response: forbidden(
          `Monthly simulation limit reached (${currentCount}/${limit} on ${plan.name} plan). Upgrade your workspace for more monthly sessions.`
        ),
      };
    }

    return { ok: true, current: currentCount, limit, planTier };
  }

  // 4. Check team seats count (active members + pending invitations)
  if (params.type === "team_seats") {
    const [membersRes, invitesRes] = await Promise.all([
      supabase
        .from("organization_members")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId),
      supabase
        .from("organization_invitations")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId),
    ]);

    if (membersRes.error) {
      return {
        ok: false,
        response: internalError(
          "Failed to check organization seat quota",
          membersRes.error,
          "checkQuota:team_seats"
        ),
      };
    }

    if (invitesRes.error) {
      return {
        ok: false,
        response: internalError(
          "Failed to check organization seat quota",
          invitesRes.error,
          "checkQuota:team_seats:invites"
        ),
      };
    }

    const membersCount = membersRes.count ?? 0;
    const invitesCount = invitesRes.count ?? 0;
    const totalSeats = membersCount + invitesCount;

    if (totalSeats >= limit) {
      return {
        ok: false,
        current: totalSeats,
        limit,
        planTier,
        response: forbidden(
          `Team seat limit reached (${totalSeats}/${limit} on ${plan.name} plan). Upgrade to Pro or Scale to invite more teammates.`
        ),
      };
    }

    return { ok: true, current: totalSeats, limit, planTier };
  }

  return { ok: true, planTier };
}

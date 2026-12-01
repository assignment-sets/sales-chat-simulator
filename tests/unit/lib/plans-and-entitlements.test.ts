import { describe, it, expect } from "vitest";
import {
  normalizePlanTier,
  hasFeature,
  getQuotaLimit,
  getPlanConfig,
  MAX_USER_TURNS,
  MAX_OWNED_ORGS_PER_USER,
} from "@/lib/plans";
import {
  requireFeature,
  requireOrgFeature,
  checkQuota,
  getStartOfCurrentMonthUTC,
  isSubscriptionEntitling,
  resolveEffectiveOrgPlanTier,
} from "@/lib/entitlements";
import { getUserOrganizations } from "@/lib/tenant";
import { createMockSupabaseClient } from "../../utils/mock-supabase";

describe("plans.ts (Plan Configurations & Helpers)", () => {
  it("normalizes unknown, null, or undefined tiers to 'starter' and 'pro' to 'team'", () => {
    expect(normalizePlanTier(null)).toBe("starter");
    expect(normalizePlanTier(undefined)).toBe("starter");
    expect(normalizePlanTier("")).toBe("starter");
    expect(normalizePlanTier("enterprise")).toBe("starter");
    expect(normalizePlanTier("random_tier")).toBe("starter");
    expect(normalizePlanTier("pro")).toBe("team");
    expect(normalizePlanTier("solo")).toBe("solo");
    expect(normalizePlanTier("team")).toBe("team");
    expect(normalizePlanTier("scale")).toBe("scale");
  });

  it("retrieves valid plan configs with correct quotas and pricing", () => {
    const starter = getPlanConfig("starter");
    expect(starter.priceMonthly).toBe(0);
    expect(starter.quotas.monthly_simulations).toBe(10);
    expect(starter.quotas.team_seats).toBe(1);

    const solo = getPlanConfig("solo");
    expect(solo.priceMonthly).toBe(5);
    expect(solo.quotas.monthly_simulations).toBe(50);
    expect(solo.quotas.team_seats).toBe(1);

    const team = getPlanConfig("team");
    expect(team.priceMonthly).toBe(29);
    expect(team.quotas.monthly_simulations).toBe(200);
    expect(team.quotas.team_seats).toBe(10);

    const legacyPro = getPlanConfig("pro");
    expect(legacyPro.id).toBe("team");
    expect(legacyPro.priceMonthly).toBe(29);
    expect(legacyPro.quotas.monthly_simulations).toBe(200);

    const scale = getPlanConfig("scale");
    expect(scale.priceMonthly).toBe(79);
    expect(scale.quotas.monthly_simulations).toBe(600);
    expect(scale.quotas.team_seats).toBe(50);
  });

  it("enforces feature flags across tiers via hasFeature", () => {
    expect(hasFeature("starter", "detailed_ai_feedback")).toBe(false);
    expect(hasFeature("starter", "team_dashboard")).toBe(false);

    expect(hasFeature("solo", "detailed_ai_feedback")).toBe(true);
    expect(hasFeature("solo", "team_dashboard")).toBe(false);

    expect(hasFeature("team", "detailed_ai_feedback")).toBe(true);
    expect(hasFeature("team", "team_dashboard")).toBe(true);

    expect(hasFeature("pro", "detailed_ai_feedback")).toBe(true);
    expect(hasFeature("pro", "team_dashboard")).toBe(true);

    expect(hasFeature("scale", "detailed_ai_feedback")).toBe(true);
    expect(hasFeature("scale", "team_dashboard")).toBe(true);
  });

  it("retrieves quota limits accurately via getQuotaLimit", () => {
    expect(getQuotaLimit("starter", "monthly_simulations")).toBe(10);
    expect(getQuotaLimit("starter", "team_seats")).toBe(1);

    expect(getQuotaLimit("solo", "monthly_simulations")).toBe(50);
    expect(getQuotaLimit("solo", "team_seats")).toBe(1);

    expect(getQuotaLimit("team", "monthly_simulations")).toBe(200);
    expect(getQuotaLimit("team", "team_seats")).toBe(10);

    expect(getQuotaLimit("pro", "monthly_simulations")).toBe(200);
    expect(getQuotaLimit("pro", "team_seats")).toBe(10);

    expect(getQuotaLimit("scale", "monthly_simulations")).toBe(600);
    expect(getQuotaLimit("scale", "team_seats")).toBe(50);
  });

  it("exports valid turn and organization ownership constraints", () => {
    expect(MAX_USER_TURNS).toBe(40);
    expect(MAX_OWNED_ORGS_PER_USER).toBe(3);
  });
});

describe("entitlements.ts (Server-side Quotas & Feature Gating)", () => {
  it("computes start of current UTC month correctly", () => {
    const startOfMonth = getStartOfCurrentMonthUTC();
    const parsed = new Date(startOfMonth);

    expect(parsed.getUTCDate()).toBe(1);
    expect(parsed.getUTCHours()).toBe(0);
    expect(parsed.getUTCMinutes()).toBe(0);
    expect(parsed.getUTCSeconds()).toBe(0);
    expect(parsed.getUTCMilliseconds()).toBe(0);
  });

  describe("requireFeature", () => {
    it("returns ok: true when organization tier has the feature", () => {
      const result = requireFeature({ plan_tier: "team" }, "detailed_ai_feedback");
      expect(result.ok).toBe(true);
      expect(result.planTier).toBe("team");

      const soloResult = requireFeature({ plan_tier: "solo" }, "detailed_ai_feedback");
      expect(soloResult.ok).toBe(true);
      expect(soloResult.planTier).toBe("solo");

      const legacyProResult = requireFeature({ plan_tier: "pro" }, "detailed_ai_feedback");
      expect(legacyProResult.ok).toBe(true);
      expect(legacyProResult.planTier).toBe("team");
    });

    it("returns 403 Forbidden with descriptive message when feature is locked", async () => {
      const result = requireFeature({ plan_tier: "starter" }, "detailed_ai_feedback");
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.response.status).toBe(403);
        const data = await result.response.json();
        expect(data.error).toContain("Detailed AI Coaching Breakdown is a Pro feature");
      }
    });
  });

  describe("requireOrgFeature", () => {
    it("returns 404 when organizationId is missing or empty", async () => {
      const client = createMockSupabaseClient();
      const result = await requireOrgFeature(client as any, null, "team_dashboard");
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.response.status).toBe(404);
      }
    });

    it("fetches organization plan tier and validates feature gate", async () => {
      const client = createMockSupabaseClient({
        tables: {
          organizations: [{ id: "org-1", plan_tier: "scale" }],
        },
      });

      const result = await requireOrgFeature(client as any, "org-1", "team_dashboard");
      expect(result.ok).toBe(true);
      expect(result.planTier).toBe("scale");
    });
  });

  describe("checkQuota", () => {
    it("allows monthly simulation when count is below limit", async () => {
      const client = createMockSupabaseClient({
        rpcHandlers: { get_org_monthly_simulation_count: () => ({ data: 2 }) },
        tables: {
          chats: [
            { id: "c1", organization_id: "org-1", created_at: new Date().toISOString() },
            { id: "c2", organization_id: "org-1", created_at: new Date().toISOString() },
          ],
        },
      });

      const res = await checkQuota(client as any, {
        type: "monthly_simulations",
        organization: { id: "org-1", plan_tier: "starter", dodo_subscription_id: null },
      });

      expect(res.ok).toBe(true);
      expect(res.current).toBe(2);
      expect(res.limit).toBe(10);
    });

    it("blocks monthly simulation with 403 when limit is reached", async () => {
      // The caller sees no rows, but teammates have exhausted the workspace quota.
      const client = createMockSupabaseClient({
        tables: { chats: [] },
        rpcHandlers: { get_org_monthly_simulation_count: () => ({ data: 10 }) },
      });

      const res = await checkQuota(client as any, {
        type: "monthly_simulations",
        organization: { id: "org-1", plan_tier: "starter", dodo_subscription_id: null },
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.response.status).toBe(403);
        const data = await res.response.json();
        expect(data.error).toContain("Monthly simulation limit reached (10/10 on Starter plan)");
      }
    });

    it("fails closed when the workspace count cannot be loaded", async () => {
      const client = createMockSupabaseClient({
        rpcHandlers: { get_org_monthly_simulation_count: () => ({ error: { message: "unavailable" } }) },
      });
      const result = await checkQuota(client as any, {
        type: "monthly_simulations",
        organization: { id: "org-1", plan_tier: "starter", dodo_subscription_id: null },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(500);
    });

    it("enforces team seat quota summing active members and pending invitations", async () => {
      const client = createMockSupabaseClient({
        rpcHandlers: { get_org_seat_count: () => ({ data: 1 }) },
      });

      const res = await checkQuota(client as any, {
        type: "team_seats",
        organization: { id: "org-1", plan_tier: "starter", dodo_subscription_id: null }, // Limit is 1 seat
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.response.status).toBe(403);
        const data = await res.response.json();
        expect(data.error).toContain("Team seat limit reached (1/1 on Starter plan)");
      }
    });

    it("fails closed with 500 when the workspace seat count errors", async () => {
      const client = createMockSupabaseClient({
        rpcHandlers: { get_org_seat_count: () => ({ error: { message: "seat count failed" } }) },
      });

      const res = await checkQuota(client as any, {
        type: "team_seats",
        organization: { id: "org-1", plan_tier: "starter", dodo_subscription_id: null },
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.response.status).toBe(500);
      }
    });

    it("loads organization row when partial organization omits dodo_subscription_id", async () => {
      const client = createMockSupabaseClient({
        tables: {
          organizations: [
            {
              id: "org-1",
              plan_tier: "scale",
              dodo_subscription_id: "sub_hold_1",
            },
          ],
          dodo_subscriptions: [
            {
              id: "sub_hold_1",
              status: "on_hold",
              plan_tier: "scale",
              current_period_end: null,
              cancel_at_period_end: false,
            },
          ],
        },
        rpcHandlers: {
          get_org_monthly_simulation_count: () => ({ data: 10, error: null }),
          get_org_effective_entitlement: () => ({ data: "starter", error: null }),
        },
      });

      const res = await checkQuota(client as any, {
        type: "monthly_simulations",
        organization: { id: "org-1", plan_tier: "scale" },
      });

      expect(res.ok).toBe(false);
      expect(res.planTier).toBe("starter");
      expect(res.limit).toBe(10);
      expect(client.rpc).toHaveBeenCalledWith("get_org_effective_entitlement", {
        p_org_id: "org-1",
      });
      expect(client.from.mock.calls.some(([table]) => table === "dodo_subscriptions")).toBe(
        false
      );
    });
  });

  describe("Subscription lifecycle entitlement verification", () => {
    const now = new Date("2026-05-15T00:00:00Z");

    it("evaluates isSubscriptionEntitling across all Dodo statuses", () => {
      expect(isSubscriptionEntitling({ status: "active" }, now)).toBe(true);
      expect(
        isSubscriptionEntitling(
          {
            status: "cancelled",
            cancel_at_period_end: true,
            current_period_end: "2026-05-20T00:00:00Z",
          },
          now
        )
      ).toBe(true);
      expect(
        isSubscriptionEntitling(
          {
            status: "cancelled",
            cancel_at_period_end: true,
            current_period_end: "2026-05-10T00:00:00Z",
          },
          now
        )
      ).toBe(false);
      expect(
        isSubscriptionEntitling(
          { status: "past_due", current_period_end: "2026-05-18T00:00:00Z" },
          now
        )
      ).toBe(true);
      expect(
        isSubscriptionEntitling(
          { status: "past_due", current_period_end: "2026-05-14T00:00:00Z" },
          now
        )
      ).toBe(false);
      expect(
        isSubscriptionEntitling(
          { status: "past_due", current_period_end: null },
          now
        )
      ).toBe(false);
      expect(isSubscriptionEntitling({ status: "past_due" }, now)).toBe(false);
      expect(isSubscriptionEntitling({ status: "on_hold" }, now)).toBe(false);
      expect(isSubscriptionEntitling({ status: "paused" }, now)).toBe(false);
      expect(isSubscriptionEntitling({ status: "failed" }, now)).toBe(false);
      expect(isSubscriptionEntitling({ status: "expired" }, now)).toBe(false);
    });

    it("downgrades effective tier to starter when linked subscription period has elapsed", async () => {
      const client = createMockSupabaseClient({
        tables: {
          organizations: [
            {
              id: "org-1",
              plan_tier: "scale",
              dodo_subscription_id: "sub_expired_1",
            },
          ],
          dodo_subscriptions: [
            {
              id: "sub_expired_1",
              status: "cancelled",
              plan_tier: "scale",
              cancel_at_period_end: true,
              current_period_end: "2026-05-01T00:00:00Z",
            },
          ],
        },
        rpcHandlers: {
          get_org_effective_entitlement: () => ({ data: "starter", error: null }),
        },
      });

      const resolved = await resolveEffectiveOrgPlanTier(
        client as any,
        { id: "org-1", plan_tier: "scale", dodo_subscription_id: "sub_expired_1" },
        now
      );
      expect(resolved.planTier).toBe("starter");

      const resolvedWithoutId = await resolveEffectiveOrgPlanTier(
        client as any,
        { plan_tier: "scale", dodo_subscription_id: "sub_expired_1" },
        now
      );
      expect(resolvedWithoutId.planTier).toBe("starter");

      const gate = await requireOrgFeature(client as any, "org-1", "team_dashboard");
      expect(gate.ok).toBe(false);
      if (!gate.ok) {
        expect(gate.response.status).toBe(403);
      }
    });

    it("revokes paid simulation quota when linked subscription is on_hold", async () => {
      const client = createMockSupabaseClient({
        tables: {
          organizations: [
            {
              id: "org-1",
              plan_tier: "team",
              dodo_subscription_id: "sub_hold_1",
            },
          ],
          dodo_subscriptions: [
            {
              id: "sub_hold_1",
              status: "on_hold",
              plan_tier: "team",
              cancel_at_period_end: false,
              current_period_end: null,
            },
          ],
        },
        rpcHandlers: {
          get_org_monthly_simulation_count: () => ({ data: 10, error: null }),
          get_org_effective_entitlement: () => ({ data: "starter", error: null }),
        },
      });

      const res = await checkQuota(client as any, {
        type: "monthly_simulations",
        organizationId: "org-1",
      });
      expect(res.ok).toBe(false);
      expect(res.limit).toBe(10);
      expect(res.planTier).toBe("starter");
    });

    it("derives effective tier from entitling subscription plan_tier in resolveEffectiveOrgPlanTier and getUserOrganizations", async () => {
      const client = createMockSupabaseClient({
        tables: {
          organization_members: [
            {
              id: "mem-1",
              organization_id: "org-1",
              user_id: "user-1",
              role: "owner",
              created_at: "2026-05-01T00:00:00Z",
              organization: {
                id: "org-1",
                name: "Org One",
                slug: "org-one",
                plan_tier: "scale",
                dodo_customer_id: "cus-1",
                dodo_subscription_id: "sub-active-team",
                created_at: "2026-05-01T00:00:00Z",
                updated_at: "2026-05-01T00:00:00Z",
              },
            },
          ],
          dodo_subscriptions: [
            {
              id: "sub-active-team",
              status: "active",
              plan_tier: "team",
              current_period_end: "2026-06-01T00:00:00Z",
              cancel_at_period_end: false,
            },
          ],
        },
        rpcHandlers: {
          get_org_effective_entitlement: () => ({ data: "team", error: null }),
          get_my_org_entitlements: () => ({
            data: [{ organization_id: "org-1", effective_plan_tier: "team" }],
            error: null,
          }),
        },
      });

      const resolved = await resolveEffectiveOrgPlanTier(
        client as any,
        { id: "org-1", plan_tier: "scale", dodo_subscription_id: "sub-active-team" },
        now
      );
      expect(resolved.planTier).toBe("team");
      expect(client.rpc).toHaveBeenCalledWith("get_org_effective_entitlement", {
        p_org_id: "org-1",
      });

      const orgs = await getUserOrganizations(client as any, "user-1");
      expect(orgs).toHaveLength(1);
      expect(orgs?.[0].organization.plan_tier).toBe("team");
    });

    it("resolves effective tier via get_org_effective_entitlement without querying dodo_subscriptions and fails closed on RPC error or null", async () => {
      const memberClient = createMockSupabaseClient({
        rpcHandlers: {
          get_org_effective_entitlement: () => ({ data: "team", error: null }),
          get_my_org_entitlements: () => ({
            data: [{ organization_id: "org-1", effective_plan_tier: "team" }],
            error: null,
          }),
        },
      });

      const memberResult = await resolveEffectiveOrgPlanTier(memberClient as any, {
        id: "org-member",
        plan_tier: "scale",
        dodo_subscription_id: "sub_secret_1",
      });
      expect(memberResult).toEqual({ planTier: "team" });
      expect(memberClient.rpc).toHaveBeenCalledWith("get_org_effective_entitlement", {
        p_org_id: "org-member",
      });
      expect(
        memberClient.from.mock.calls.some(([table]) => table === "dodo_subscriptions")
      ).toBe(false);

      const errorClient = createMockSupabaseClient({
        rpcHandlers: {
          get_org_effective_entitlement: () => ({
            data: null,
            error: { message: "rpc unavailable" },
          }),
        },
      });
      const errorResult = await resolveEffectiveOrgPlanTier(errorClient as any, {
        id: "org-member",
        plan_tier: "scale",
        dodo_subscription_id: "sub_secret_1",
      });
      expect(errorResult.planTier).toBe("starter");
      expect(errorResult.error).toEqual({ message: "rpc unavailable" });

      const nullClient = createMockSupabaseClient({
        rpcHandlers: {
          get_org_effective_entitlement: () => ({ data: null, error: null }),
        },
      });
      const nullResult = await resolveEffectiveOrgPlanTier(nullClient as any, {
        id: "org-member",
        plan_tier: "scale",
        dodo_subscription_id: "sub_secret_1",
      });
      expect(nullResult).toEqual({ planTier: "starter" });
    });

    it("supports checkQuota and requireOrgFeature for ordinary members when dodo_subscriptions is restricted", async () => {
      const client = createMockSupabaseClient({
        tables: {
          organizations: [
            {
              id: "org-member",
              plan_tier: "team",
              dodo_subscription_id: "sub_restricted",
            },
          ],
        },
        rpcHandlers: {
          get_org_effective_entitlement: () => ({ data: "team", error: null }),
          get_org_monthly_simulation_count: () => ({ data: 12, error: null }),
        },
      });

      const quotaRes = await checkQuota(client as any, {
        type: "monthly_simulations",
        organizationId: "org-member",
      });
      expect(quotaRes.ok).toBe(true);
      expect(quotaRes.planTier).toBe("team");
      expect(quotaRes.limit).toBe(200);

      const featureRes = await requireOrgFeature(
        client as any,
        "org-member",
        "detailed_ai_feedback"
      );
      expect(featureRes.ok).toBe(true);
      expect(featureRes.planTier).toBe("team");
      expect(client.from.mock.calls.some(([table]) => table === "dodo_subscriptions")).toBe(
        false
      );
    });
  });
});

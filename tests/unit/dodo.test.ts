import { describe, it, expect, vi, beforeEach } from "vitest";
import { testDodoConnection } from "@/lib/dodo/connection";
import { getDodoClient } from "@/lib/dodo/client";
import {
  resolveOrganizationId,
  resolveTierFromProduct,
  handlePaymentSucceeded,
  handlePaymentFailed,
  handleSubscriptionActive,
  handleSubscriptionRenewed,
  handleSubscriptionCancelled,
  handleSubscriptionPlanChanged,
  handleSubscriptionUpdated,
  handleSubscriptionOnHold,
} from "@/lib/dodo/webhook-handlers";
import { createMockQueryBuilder } from "../utils/mock-supabase";

describe("Dodo Payments Client & Connection", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("detects placeholder API key safely without throwing", async () => {
    const result = await testDodoConnection();
    expect(result.ok).toBe(false);
    expect(result.status).toBe("placeholder");
    expect(result.environment).toBe("test_mode");
  });

  it("throws clear error from getDodoClient when key is placeholder", () => {
    expect(() => getDodoClient()).toThrow(
      /DODO_PAYMENTS_API_KEY is not configured or is still using placeholder/
    );
  });
});

describe("Dodo Webhook Handlers - DB error propagation", () => {
  it("throws when resolveOrganizationId encounters a Supabase error", async () => {
    const supabase: any = {
      from: vi.fn(() =>
        createMockQueryBuilder(null, { message: "connection timeout" })
      ),
    };

    await expect(
      resolveOrganizationId(supabase, { metadataOrgId: "org-1" })
    ).rejects.toThrow(/Failed to resolve organization by metadata ID org-1: connection timeout/);
  });

  it("returns null without throwing when resolveOrganizationId finds no matching rows", async () => {
    const supabase: any = {
      from: vi.fn(() => createMockQueryBuilder(null, null)),
    };

    await expect(
      resolveOrganizationId(supabase, {
        metadataOrgId: "missing-org",
        subscriptionId: "missing-sub",
        customerId: "missing-cus",
      })
    ).resolves.toBeNull();
  });

  it("throws on dodo_payments upsert error in handlePaymentSucceeded and handlePaymentFailed", async () => {
    const createClientWithPaymentUpsertError = () => ({
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          return createMockQueryBuilder({ id: "org-1", dodo_customer_id: "cus-1" }, null);
        }
        if (table === "dodo_payments") {
          return createMockQueryBuilder(null, { message: "write failed" });
        }
        return createMockQueryBuilder(null, null);
      }),
    });

    await expect(
      handlePaymentSucceeded(createClientWithPaymentUpsertError() as any, {
        data: { payment_id: "pay_1", metadata: { organization_id: "org-1" } },
      })
    ).rejects.toThrow(/Failed to record payment pay_1.*write failed/);

    await expect(
      handlePaymentFailed(createClientWithPaymentUpsertError() as any, {
        data: { payment_id: "pay_2", metadata: { organization_id: "org-1" } },
      })
    ).rejects.toThrow(/Failed to record failed payment pay_2.*write failed/);
  });

  it("throws instead of returning org_update_failed when organizations.update fails in handleSubscriptionActive", async () => {
    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          const builder = createMockQueryBuilder({ id: "org-1", plan_tier: "starter" }, null);
          builder.update = vi.fn(() =>
            createMockQueryBuilder(null, { message: "deadlock detected" })
          );
          return builder;
        }
        return createMockQueryBuilder(null, null);
      }),
    };

    await expect(
      handleSubscriptionActive(supabase, {
        data: {
          subscription_id: "sub_1",
          customer: { customer_id: "cus_1" },
          product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
          metadata: { organization_id: "org-1" },
        },
      })
    ).rejects.toThrow(/Failed to update organization org-1 tier on subscription activation: deadlock detected/);
  });

  it("throws on DB errors in subscription lifecycle handlers and reconciliation", async () => {
    const makeSubUpdateErrorClient = () => ({
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          return createMockQueryBuilder({ id: "org-1" }, null);
        }
        if (table === "dodo_subscriptions") {
          const builder = createMockQueryBuilder(
            { id: "sub_1", organization_id: "org-1", plan_tier: "team", status: "active" },
            null
          );
          builder.update = vi.fn(() =>
            createMockQueryBuilder(null, { message: "sub update error" })
          );
          builder.upsert = vi.fn(() =>
            createMockQueryBuilder(null, { message: "sub update error" })
          );
          return builder;
        }
        return createMockQueryBuilder(null, null);
      }),
    });

    const payload = {
      data: {
        subscription_id: "sub_1",
        product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
        status: "active",
        metadata: { organization_id: "org-1" },
      },
    };

    await expect(
      handleSubscriptionRenewed(makeSubUpdateErrorClient() as any, payload)
    ).rejects.toThrow(/sub update error/);
    await expect(
      handleSubscriptionCancelled(makeSubUpdateErrorClient() as any, payload)
    ).rejects.toThrow(/sub update error/);
    await expect(
      handleSubscriptionPlanChanged(makeSubUpdateErrorClient() as any, payload)
    ).rejects.toThrow(/sub update error/);
    await expect(
      handleSubscriptionUpdated(makeSubUpdateErrorClient() as any, payload)
    ).rejects.toThrow(/sub update error/);
    await expect(
      handleSubscriptionOnHold(makeSubUpdateErrorClient() as any, payload)
    ).rejects.toThrow(/sub update error/);
  });
});

describe("Dodo Webhook Handlers - ordering, upsert fallback, and plan reconciliation", () => {
  it("ignores stale webhook events older than persisted last_webhook_timestamp without mutating state", async () => {
    const subUpdate = vi.fn(() => createMockQueryBuilder(null, null));
    const subUpsert = vi.fn(() => createMockQueryBuilder(null, null));
    const orgUpdate = vi.fn(() => createMockQueryBuilder(null, null));

    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          const builder = createMockQueryBuilder({ id: "org-1", plan_tier: "scale" }, null);
          builder.update = orgUpdate;
          return builder;
        }
        if (table === "dodo_subscriptions") {
          const builder = createMockQueryBuilder(
            {
              id: "sub_1",
              organization_id: "org-1",
              plan_tier: "scale",
              status: "active",
              last_webhook_timestamp: "2026-11-27T12:00:00.000Z",
            },
            null
          );
          builder.update = subUpdate;
          builder.upsert = subUpsert;
          return builder;
        }
        return createMockQueryBuilder(null, null);
      }),
    };

    const staleOptions = { eventTimestamp: "2026-11-27T11:59:00.000Z" };

    const activeRes = await handleSubscriptionActive(
      supabase,
      {
        data: {
          subscription_id: "sub_1",
          customer: { customer_id: "cus_1" },
          product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
          metadata: { organization_id: "org-1" },
        },
      },
      staleOptions
    );
    expect(activeRes).toEqual({
      handled: true,
      action: "stale_event_ignored",
      organizationId: "org-1",
    });

    const cancelRes = await handleSubscriptionCancelled(
      supabase,
      {
        data: {
          subscription_id: "sub_1",
          metadata: { organization_id: "org-1" },
        },
      },
      staleOptions
    );
    expect(cancelRes).toEqual({
      handled: true,
      action: "stale_event_ignored",
      organizationId: "org-1",
    });

    const planRes = await handleSubscriptionPlanChanged(
      supabase,
      {
        data: {
          subscription_id: "sub_1",
          product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
          metadata: { organization_id: "org-1" },
        },
      },
      staleOptions
    );
    expect(planRes).toEqual({
      handled: true,
      action: "stale_event_ignored",
      organizationId: "org-1",
    });

    expect(subUpdate).not.toHaveBeenCalled();
    expect(subUpsert).not.toHaveBeenCalled();
    expect(orgUpdate).not.toHaveBeenCalled();
  });

  it("upserts missing dodo_subscriptions row when out-of-order cancel/update/on_hold arrives first", async () => {
    const subUpserts: any[] = [];
    const subUpdates: any[] = [];
    const orgUpdates: any[] = [];

    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          const builder = createMockQueryBuilder(
            { id: "org-1", plan_tier: "starter", dodo_customer_id: "cus_org_1" },
            null
          );
          builder.update = vi.fn((payload: any) => {
            orgUpdates.push(payload);
            return createMockQueryBuilder(payload, null);
          });
          return builder;
        }
        if (table === "dodo_subscriptions") {
          const builder = createMockQueryBuilder([], null);
          builder.upsert = vi.fn((payload: any) => {
            subUpserts.push(payload);
            return createMockQueryBuilder(payload, null);
          });
          builder.update = vi.fn((payload: any) => {
            subUpdates.push(payload);
            return createMockQueryBuilder(payload, null);
          });
          return builder;
        }
        return createMockQueryBuilder(null, null);
      }),
    };

    const futureEnd = new Date(Date.now() + 7 * 86400000).toISOString();
    const res = await handleSubscriptionCancelled(
      supabase,
      {
        data: {
          subscription_id: "sub_missing_1",
          product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
          next_billing_date: futureEnd,
          metadata: { organization_id: "org-1" },
        },
      },
      { eventTimestamp: "2026-11-27T12:05:00.000Z" }
    );

    expect(res).toEqual({
      handled: true,
      action: "subscription_cancelled",
      organizationId: "org-1",
    });
    expect(subUpdates).toHaveLength(0);
    expect(subUpserts).toHaveLength(1);
    expect(subUpserts[0]).toMatchObject({
      id: "sub_missing_1",
      organization_id: "org-1",
      customer_id: "cus_org_1",
      status: "cancelled",
      plan_tier: "team",
      cancel_at_period_end: true,
      last_webhook_timestamp: "2026-11-27T12:05:00.000Z",
    });
    expect(orgUpdates).toHaveLength(1);
    expect(orgUpdates[0]).toMatchObject({
      plan_tier: "team",
      dodo_subscription_id: "sub_missing_1",
    });
  });

  it("reconciles highest entitling tier in handleSubscriptionPlanChanged instead of blindly overwriting", async () => {
    const orgUpdates: any[] = [];
    const subsRows = [
      {
        id: "sub_scale_1",
        organization_id: "org-1",
        plan_tier: "scale",
        status: "active",
        updated_at: "2026-11-27T10:00:00.000Z",
      },
      {
        id: "sub_secondary",
        organization_id: "org-1",
        plan_tier: "team",
        status: "active",
        updated_at: "2026-11-27T09:00:00.000Z",
      },
    ];

    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          const builder = createMockQueryBuilder({ id: "org-1", plan_tier: "scale" }, null);
          builder.update = vi.fn((payload: any) => {
            orgUpdates.push(payload);
            return createMockQueryBuilder(payload, null);
          });
          return builder;
        }
        if (table === "dodo_subscriptions") {
          const builder = createMockQueryBuilder(subsRows, null);
          builder.maybeSingle = vi.fn(async () => ({
            data: subsRows[1],
            error: null,
          }));
          return builder;
        }
        return createMockQueryBuilder(null, null);
      }),
    };

    const res = await handleSubscriptionPlanChanged(
      supabase,
      {
        data: {
          subscription_id: "sub_secondary",
          product_id: "pdt_0NrCqCpQLfiaQSDlhGxoC", // Solo
          metadata: { organization_id: "org-1" },
        },
      },
      { eventTimestamp: "2026-11-27T12:10:00.000Z" }
    );

    expect(res).toEqual({
      handled: true,
      action: "plan_changed",
      organizationId: "org-1",
    });
    expect(orgUpdates).toHaveLength(1);
    expect(orgUpdates[0]).toMatchObject({
      plan_tier: "scale",
      dodo_subscription_id: "sub_scale_1",
    });
  });

  it("returns null from resolveTierFromProduct for unknown product IDs without falling back or defaulting to solo", () => {
    expect(resolveTierFromProduct("pdt_0NrCqCpQLfiaQSDlhGxoC")).toBe("solo");
    expect(resolveTierFromProduct("pdt_0NrCqCw137x2o5PtfWW3E")).toBe("team");
    expect(resolveTierFromProduct("pdt_0NrCqD1GfGTlFxBTIfmdg")).toBe("scale");

    // Unknown product ID must return null even if fallbackTier is supplied
    expect(resolveTierFromProduct("pdt_unknown_123")).toBeNull();
    expect(resolveTierFromProduct("pdt_unknown_123", "scale")).toBeNull();

    // Missing product ID only uses valid fallbackTier and never defaults to solo
    expect(resolveTierFromProduct(null, null)).toBeNull();
    expect(resolveTierFromProduct(undefined, "invalid_tier")).toBeNull();
    expect(resolveTierFromProduct(null, "pro")).toBe("team");
    expect(resolveTierFromProduct(null, "team")).toBe("team");
  });

  it("rejects unknown product_id across subscription handlers without mutating DB state", async () => {
    const subUpsert = vi.fn(() => createMockQueryBuilder(null, null));
    const subUpdate = vi.fn(() => createMockQueryBuilder(null, null));
    const orgUpdate = vi.fn(() => createMockQueryBuilder(null, null));

    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          const builder = createMockQueryBuilder(
            { id: "org-1", plan_tier: "starter", dodo_customer_id: "cus_1" },
            null
          );
          builder.update = orgUpdate;
          return builder;
        }
        if (table === "dodo_subscriptions") {
          const builder = createMockQueryBuilder(
            { id: "sub_1", organization_id: "org-1", plan_tier: "team", status: "active" },
            null
          );
          builder.upsert = subUpsert;
          builder.update = subUpdate;
          return builder;
        }
        return createMockQueryBuilder(null, null);
      }),
    };

    const payload = {
      data: {
        subscription_id: "sub_1",
        customer: { customer_id: "cus_1" },
        product_id: "pdt_unknown_rogue",
        status: "active",
        metadata: { organization_id: "org-1", target_tier: "scale" },
      },
    };

    expect(await handleSubscriptionActive(supabase, payload)).toEqual({
      handled: false,
      action: "unknown_product_id",
      organizationId: "org-1",
    });
    expect(await handleSubscriptionPlanChanged(supabase, payload)).toEqual({
      handled: false,
      action: "unknown_product_id",
      organizationId: "org-1",
    });
    expect(await handleSubscriptionUpdated(supabase, payload)).toEqual({
      handled: false,
      action: "unknown_product_id",
      organizationId: "org-1",
    });
    expect(await handleSubscriptionRenewed(supabase, payload)).toEqual({
      handled: false,
      action: "unknown_product_id",
      organizationId: "org-1",
    });

    expect(subUpsert).not.toHaveBeenCalled();
    expect(subUpdate).not.toHaveBeenCalled();
    expect(orgUpdate).not.toHaveBeenCalled();
  });

  it("rejects out-of-order renewal/update when subscription row is missing and no tier can be resolved", async () => {
    const subUpsert = vi.fn(() => createMockQueryBuilder(null, null));
    const orgUpdate = vi.fn(() => createMockQueryBuilder(null, null));

    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          const builder = createMockQueryBuilder(
            { id: "org-1", plan_tier: "starter", dodo_customer_id: "cus_1" },
            null
          );
          builder.update = orgUpdate;
          return builder;
        }
        if (table === "dodo_subscriptions") {
          const builder = createMockQueryBuilder(null, null);
          builder.upsert = subUpsert;
          return builder;
        }
        return createMockQueryBuilder(null, null);
      }),
    };

    const res = await handleSubscriptionRenewed(supabase, {
      data: {
        subscription_id: "sub_missing_no_product",
        customer: { customer_id: "cus_1" },
        metadata: { organization_id: "org-1" },
      },
    });

    expect(res).toEqual({
      handled: false,
      action: "unknown_product_id",
      organizationId: "org-1",
    });
    expect(subUpsert).not.toHaveBeenCalled();
    expect(orgUpdate).not.toHaveBeenCalled();
  });
});

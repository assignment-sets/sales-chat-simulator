import { describe, it, expect, vi, beforeEach } from "vitest";
import { testDodoConnection } from "@/lib/dodo/connection";
import { getDodoClient } from "@/lib/dodo/client";
import {
  assertCustomerBelongsToOrg,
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

  it("throws instead of returning org_update_failed when apply_dodo_subscription_event fails in handleSubscriptionActive", async () => {
    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          return createMockQueryBuilder({ id: "org-1", plan_tier: "starter" }, null);
        }
        return createMockQueryBuilder(null, null);
      }),
      rpc: vi.fn(async () => ({
        data: null,
        error: { message: "deadlock detected" },
      })),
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
    ).rejects.toThrow(/Failed to apply subscription activation sub_1: deadlock detected/);
  });

  it("throws on DB errors in subscription lifecycle handlers and reconciliation", async () => {
    const makeSubUpdateErrorClient = () => ({
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          return createMockQueryBuilder({ id: "org-1" }, null);
        }
        if (table === "dodo_subscriptions") {
          return createMockQueryBuilder(
            { id: "sub_1", organization_id: "org-1", plan_tier: "team", status: "active" },
            null
          );
        }
        return createMockQueryBuilder(null, null);
      }),
      rpc: vi.fn(async () => ({
        data: null,
        error: { message: "sub update error" },
      })),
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
  it("maps 'stale' result from apply_dodo_subscription_event to stale_event_ignored", async () => {
    const rpcCalls: any[] = [];

    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          return createMockQueryBuilder({ id: "org-1", plan_tier: "scale" }, null);
        }
        if (table === "dodo_subscriptions") {
          return createMockQueryBuilder(
            {
              id: "sub_1",
              organization_id: "org-1",
              plan_tier: "scale",
              status: "active",
            },
            null
          );
        }
        return createMockQueryBuilder(null, null);
      }),
      rpc: vi.fn(async (fnName: string, params: any) => {
        rpcCalls.push({ fnName, params });
        return { data: "stale", error: null };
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

    expect(rpcCalls).toHaveLength(3);
    expect(rpcCalls.every((c) => c.params.event_at === staleOptions.eventTimestamp)).toBe(true);
  });

  it("passes initial_subscription when out-of-order cancel arrives before subscription row exists", async () => {
    const rpcCalls: any[] = [];

    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          return createMockQueryBuilder(
            { id: "org-1", plan_tier: "starter", dodo_customer_id: "cus_org_1" },
            null
          );
        }
        if (table === "dodo_subscriptions") {
          return createMockQueryBuilder([], null);
        }
        return createMockQueryBuilder(null, null);
      }),
      rpc: vi.fn(async (fnName: string, params: any) => {
        rpcCalls.push({ fnName, params });
        return { data: "applied", error: null };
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
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].fnName).toBe("apply_dodo_subscription_event");
    expect(rpcCalls[0].params.event_at).toBe("2026-11-27T12:05:00.000Z");
    expect(rpcCalls[0].params.initial_subscription).toMatchObject({
      id: "sub_missing_1",
      organization_id: "org-1",
      customer_id: "cus_org_1",
      status: "cancelled",
      plan_tier: "team",
      cancel_at_period_end: true,
    });
  });

  it("calls apply_dodo_subscription_event in handleSubscriptionPlanChanged with updated plan_tier", async () => {
    const rpcCalls: any[] = [];
    const existingSub = {
      id: "sub_secondary",
      organization_id: "org-1",
      plan_tier: "team",
      status: "active",
    };

    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          return createMockQueryBuilder({ id: "org-1", plan_tier: "scale" }, null);
        }
        if (table === "dodo_subscriptions") {
          return createMockQueryBuilder(existingSub, null);
        }
        return createMockQueryBuilder(null, null);
      }),
      rpc: vi.fn(async (fnName: string, params: any) => {
        rpcCalls.push({ fnName, params });
        return { data: "applied", error: null };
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
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].params).toMatchObject({
      target_org_id: "org-1",
      target_subscription_id: "sub_secondary",
      event_at: "2026-11-27T12:10:00.000Z",
      subscription_changes: expect.objectContaining({
        plan_tier: "solo",
      }),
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
      rpc: vi.fn().mockResolvedValue({ data: "subscription_missing", error: null }),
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
    expect(supabase.rpc.mock.calls[0][1]).not.toHaveProperty("initial_subscription");
  });
});

describe("Dodo Webhook Handlers - customer isolation", () => {
  it("returns null from resolveOrganizationId when metadataOrgId conflicts with subscriptionId", async () => {
    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          return createMockQueryBuilder({ id: "org-1" }, null);
        }
        if (table === "dodo_subscriptions") {
          return createMockQueryBuilder({ organization_id: "org-2" }, null);
        }
        return createMockQueryBuilder(null, null);
      }),
    };

    await expect(
      resolveOrganizationId(supabase, {
        metadataOrgId: "org-1",
        subscriptionId: "sub_belongs_to_org_2",
      })
    ).resolves.toBeNull();
  });

  it("returns null from resolveOrganizationId when customerId maps to multiple organizations", async () => {
    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          return createMockQueryBuilder([{ id: "org-1" }, { id: "org-2" }], null);
        }
        return createMockQueryBuilder(null, null);
      }),
    };

    await expect(
      resolveOrganizationId(supabase, {
        customerId: "cus_ambiguous",
      })
    ).resolves.toBeNull();
  });

  it("assertCustomerBelongsToOrg detects conflicting customer on target org or foreign org", async () => {
    const targetConflictClient: any = {
      from: vi.fn(() =>
        createMockQueryBuilder({ id: "org-1", dodo_customer_id: "cus_existing" }, null)
      ),
    };
    await expect(
      assertCustomerBelongsToOrg(targetConflictClient, "org-1", "cus_new")
    ).resolves.toEqual({ ok: false, reason: "organization_has_different_customer" });

    const foreignOrgClient: any = {
      from: vi.fn(() => {
        const builder = createMockQueryBuilder(
          [
            { id: "org-1", dodo_customer_id: null },
            { id: "org-2", dodo_customer_id: "cus_shared" },
          ],
          null
        );
        builder.maybeSingle = vi.fn(async () => ({
          data: { id: "org-1", dodo_customer_id: null },
          error: null,
        }));
        return builder;
      }),
    };
    await expect(
      assertCustomerBelongsToOrg(foreignOrgClient, "org-1", "cus_shared")
    ).resolves.toEqual({ ok: false, reason: "customer_assigned_to_other_org" });
  });

  it("skips linking dodo_customer_id in handlePaymentSucceeded on customer conflict", async () => {
    const orgUpdate = vi.fn(() => createMockQueryBuilder(null, null));
    const paymentUpsert = vi.fn(() => createMockQueryBuilder(null, null));

    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          const builder = createMockQueryBuilder(
            [
              { id: "org-1", dodo_customer_id: null },
              { id: "org-2", dodo_customer_id: "cus_shared" },
            ],
            null
          );
          builder.maybeSingle = vi.fn(async () => ({
            data: { id: "org-1", dodo_customer_id: null },
            error: null,
          }));
          builder.update = orgUpdate;
          return builder;
        }
        if (table === "dodo_payments") {
          const builder = createMockQueryBuilder(null, null);
          builder.upsert = paymentUpsert;
          return builder;
        }
        return createMockQueryBuilder(null, null);
      }),
    };

    const res = await handlePaymentSucceeded(supabase, {
      data: {
        payment_id: "pay_conflict_1",
        total_amount: 2900,
        currency: "USD",
        customer: { customer_id: "cus_shared" },
        metadata: { organization_id: "org-1" },
      },
    });

    expect(res).toEqual({
      handled: true,
      action: "payment_recorded_customer_conflict",
      organizationId: "org-1",
    });
    expect(paymentUpsert).toHaveBeenCalled();
    expect(orgUpdate).not.toHaveBeenCalled();
  });

  it("aborts subscription activation in handleSubscriptionActive on customer conflict", async () => {
    const rpcMock = vi.fn();

    const supabase: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          const builder = createMockQueryBuilder(
            { id: "org-1", dodo_customer_id: "cus_org1" },
            null
          );
          return builder;
        }
        return createMockQueryBuilder(null, null);
      }),
      rpc: rpcMock,
    };

    const res = await handleSubscriptionActive(supabase, {
      data: {
        subscription_id: "sub_conflict_1",
        customer: { customer_id: "cus_other" },
        product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
        metadata: { organization_id: "org-1" },
      },
    });

    expect(res).toEqual({
      handled: true,
      action: "customer_org_conflict_skipped",
      organizationId: "org-1",
    });
    expect(rpcMock).not.toHaveBeenCalled();
  });
});

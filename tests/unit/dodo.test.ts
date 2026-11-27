import { describe, it, expect, vi, beforeEach } from "vitest";
import { testDodoConnection } from "@/lib/dodo/connection";
import { getDodoClient } from "@/lib/dodo/client";
import {
  resolveOrganizationId,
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
          const builder = createMockQueryBuilder(null, null);
          builder.update = vi.fn(() =>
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

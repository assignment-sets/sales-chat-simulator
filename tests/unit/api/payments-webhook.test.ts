import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/payments/webhook/route";
import { NextRequest } from "next/server";
import { createMockQueryBuilder, createMockSupabaseClient, testState } from "../../utils/mock-supabase";
import * as dodoClientModule from "@/lib/dodo/client";
import * as redisModule from "@/lib/redis";
import * as cacheModule from "@/lib/cache";
import * as webhookHandlersModule from "@/lib/dodo/webhook-handlers";

describe("POST /api/payments/webhook", () => {
  let mockDodoClient: any;
  let mockRedis: any;

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.DODO_PAYMENTS_WEBHOOK_KEY = "whsec_test_secret_123456789";

    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "starter", dodo_customer_id: null }],
        dodo_payments: [],
        dodo_subscriptions: [],
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient = {
      webhooks: {
        unwrap: vi.fn(),
      },
    };
    vi.spyOn(dodoClientModule, "getDodoClient").mockReturnValue(mockDodoClient as any);

    mockRedis = {
      set: vi.fn().mockResolvedValue("OK"),
      del: vi.fn().mockResolvedValue(1),
    };
    vi.spyOn(redisModule, "getRedisClient").mockReturnValue(mockRedis as any);
  });

  function createRequest(body: string, headers: Record<string, string> = {}) {
    return new NextRequest("http://localhost:3000/api/payments/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": "msg_test_123",
        "webhook-signature": "v1,signature_abc",
        "webhook-timestamp": "1730700000",
        ...headers,
      },
      body,
    });
  }

  it("returns 500 if DODO_PAYMENTS_WEBHOOK_KEY is unconfigured", async () => {
    const original = process.env.DODO_PAYMENTS_WEBHOOK_KEY;
    delete process.env.DODO_PAYMENTS_WEBHOOK_KEY;
    try {
      const req = createRequest(JSON.stringify({ type: "payment.succeeded" }));
      const res = await POST(req);
      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.error).toContain("Webhook signature key unconfigured");
    } finally {
      process.env.DODO_PAYMENTS_WEBHOOK_KEY = original;
    }
  });

  it("returns 401 if webhook headers are missing", async () => {
    const req = new NextRequest("http://localhost:3000/api/payments/webhook", {
      method: "POST",
      body: JSON.stringify({ type: "payment.succeeded" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toContain("Missing required webhook signature headers");
  });

  it("returns 401 if signature verification fails", async () => {
    mockDodoClient.webhooks.unwrap.mockImplementation(() => {
      throw new Error("Invalid signature");
    });

    const req = createRequest(JSON.stringify({ type: "payment.succeeded" }));
    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Invalid webhook signature");
  });

  it("returns 200 duplicate skipped if idempotency key was already set in Redis", async () => {
    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "payment.succeeded",
      data: { payment_id: "pay_dup_123" },
    });
    mockRedis.set.mockResolvedValue(null); // nx failed

    const req = createRequest(JSON.stringify({ type: "payment.succeeded" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.duplicate).toBe(true);
  });

  it("handles payment.succeeded: inserts dodo_payments and links organization customer", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "starter", dodo_customer_id: null }],
        dodo_payments: [],
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "payment.succeeded",
      data: {
        payment_id: "pay_test_999",
        subscription_id: "sub_test_888",
        total_amount: 2900,
        currency: "USD",
        customer: { customer_id: "cus_dodo_111", email: "user@test.com" },
        product_cart: [{ product_id: "pdt_0NrCqCw137x2o5PtfWW3E", quantity: 1 }],
        invoice_id: "inv_test_123",
        invoice_url: "https://receipts.dodopayments.com/inv_test_123.pdf",
        metadata: { organization_id: "org-1" },
        created_at: new Date().toISOString(),
      },
    });

    const req = createRequest(JSON.stringify({ type: "payment.succeeded" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.received).toBe(true);
    expect(json.result.handled).toBe(true);
    expect(json.result.action).toBe("payment_recorded");
    expect(json.result.organizationId).toBe("org-1");

    // Verify audit fields captured in dodo_payments
    const dodoPaymentsBuilder = mockAdmin.from.mock.results.find(
      (_, idx) => mockAdmin.from.mock.calls[idx][0] === "dodo_payments"
    )?.value;
    expect(dodoPaymentsBuilder?.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "pay_test_999",
        customer_id: "cus_dodo_111",
        product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
        invoice_id: "inv_test_123",
        receipt_url: "https://receipts.dodopayments.com/inv_test_123.pdf",
        status: "succeeded",
      }),
      { onConflict: "id" }
    );
  });

  it("handles payment.failed: records failed status in dodo_payments with audit fields", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "starter", dodo_customer_id: null }],
        dodo_payments: [],
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "payment.failed",
      data: {
        payment_id: "pay_failed_999",
        subscription_id: "sub_test_888",
        total_amount: 2900,
        currency: "USD",
        customer: { customer_id: "cus_dodo_111" },
        product_cart: [{ product_id: "pdt_0NrCqCw137x2o5PtfWW3E", quantity: 1 }],
        invoice_id: "inv_failed_123",
        metadata: { organization_id: "org-1" },
      },
    });

    const req = createRequest(JSON.stringify({ type: "payment.failed" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.action).toBe("failed_payment_recorded");

    const dodoPaymentsBuilder = mockAdmin.from.mock.results.find(
      (_, idx) => mockAdmin.from.mock.calls[idx][0] === "dodo_payments"
    )?.value;
    expect(dodoPaymentsBuilder?.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "pay_failed_999",
        customer_id: "cus_dodo_111",
        product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
        invoice_id: "inv_failed_123",
        status: "failed",
      }),
      { onConflict: "id" }
    );
  });

  it("handles subscription.active: upgrades organization plan_tier and records subscription", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "starter" }],
        dodo_subscriptions: [],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.active",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_active_777",
        customer: { customer_id: "cus_dodo_111" },
        product_id: "pdt_0NrCqCw137x2o5PtfWW3E", // Team product ID
        status: "active",
        next_billing_date: new Date(Date.now() + 30 * 86400000).toISOString(),
        metadata: { organization_id: "org-1", target_tier: "team" },
      },
    });

    const req = createRequest(JSON.stringify({ type: "subscription.active" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.handled).toBe(true);
    expect(json.result.action).toBe("subscription_activated");
    expect(json.result.organizationId).toBe("org-1");
  });

  it("handles subscription.renewed: extends current_period_end", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "team" }],
        dodo_subscriptions: [{ id: "sub_active_777", organization_id: "org-1", status: "active" }],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.renewed",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_active_777",
        customer: { customer_id: "cus_dodo_111" },
        next_billing_date: new Date(Date.now() + 60 * 86400000).toISOString(),
        metadata: { organization_id: "org-1" },
      },
    });

    const req = createRequest(JSON.stringify({ type: "subscription.renewed" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.action).toBe("subscription_renewed");
  });

  it("handles subscription.cancelled: sets cancel_at_period_end", async () => {
    const futureDate = new Date(Date.now() + 15 * 86400000).toISOString();
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "team" }],
        dodo_subscriptions: [{ id: "sub_active_777", organization_id: "org-1", status: "active" }],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.cancelled",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_active_777",
        next_billing_date: futureDate,
        metadata: { organization_id: "org-1" },
      },
    });

    const req = createRequest(JSON.stringify({ type: "subscription.cancelled" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.action).toBe("subscription_cancelled");
  });

  it("handles subscription.plan_changed: immediately transitions tier to new product", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "team" }],
        dodo_subscriptions: [{ id: "sub_active_777", organization_id: "org-1", plan_tier: "team", status: "active" }],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.plan_changed",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_active_777",
        product_id: "pdt_0NrCqD1GfGTlFxBTIfmdg", // Scale product ID
        metadata: { organization_id: "org-1" },
      },
    });

    const req = createRequest(JSON.stringify({ type: "subscription.plan_changed" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.action).toBe("plan_changed");
  });

  it("handles subscription.active with tier hierarchy: does not demote organization if higher tier is active", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [
          {
            id: "org-1",
            name: "Test Org",
            plan_tier: "scale",
            dodo_subscription_id: "sub_scale_active",
          },
        ],
        dodo_subscriptions: [
          {
            id: "sub_scale_active",
            organization_id: "org-1",
            plan_tier: "scale",
            status: "active",
          },
        ],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied_secondary", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    // Incoming activation for a lower Solo subscription
    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.active",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_solo_rogue",
        customer: { customer_id: "cus_dodo_111" },
        product_id: "pdt_0NrCqCpQLfiaQSDlhGxoC", // Solo
        metadata: { organization_id: "org-1", target_tier: "solo" },
      },
    });

    const req = createRequest(JSON.stringify({ type: "subscription.active" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.action).toBe("subscription_activated_secondary");
  });

  it("handles subscription.updated: syncs status and billing dates", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "team" }],
        dodo_subscriptions: [
          { id: "sub_active_777", organization_id: "org-1", plan_tier: "team", status: "active" },
        ],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.updated",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_active_777",
        status: "active",
        product_id: "pdt_0NrCqD1GfGTlFxBTIfmdg", // Scale
        next_billing_date: "2026-12-04T10:00:00Z",
        metadata: { organization_id: "org-1" },
      },
    });

    const req = createRequest(JSON.stringify({ type: "subscription.updated" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.action).toBe("subscription_updated");
  });

  it("handles subscription.expired: invokes apply_dodo_subscription_event with expired status", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [
          {
            id: "org-1",
            name: "Test Org",
            plan_tier: "scale",
            dodo_subscription_id: "sub_exp_1",
          },
        ],
        dodo_subscriptions: [
          {
            id: "sub_exp_1",
            organization_id: "org-1",
            plan_tier: "scale",
            status: "cancelled",
            cancel_at_period_end: true,
          },
        ],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.expired",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_exp_1",
        metadata: { organization_id: "org-1" },
      },
    });

    const req = createRequest(JSON.stringify({ type: "subscription.expired" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.action).toBe("subscription_expired");
    expect(mockAdmin.rpc).toHaveBeenCalledWith(
      "apply_dodo_subscription_event",
      expect.objectContaining({
        target_org_id: "org-1",
        target_subscription_id: "sub_exp_1",
        subscription_changes: expect.objectContaining({ status: "expired" }),
      })
    );
  });

  it("handles subscription.on_hold: invokes apply_dodo_subscription_event with on_hold status", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [
          {
            id: "org-1",
            name: "Test Org",
            plan_tier: "team",
            dodo_subscription_id: "sub_hold_1",
          },
        ],
        dodo_subscriptions: [
          {
            id: "sub_hold_1",
            organization_id: "org-1",
            plan_tier: "team",
            status: "active",
          },
        ],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.on_hold",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_hold_1",
        metadata: { organization_id: "org-1" },
      },
    });

    const req = createRequest(JSON.stringify({ type: "subscription.on_hold" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.action).toBe("subscription_on_hold");
    expect(mockAdmin.rpc).toHaveBeenCalledWith(
      "apply_dodo_subscription_event",
      expect.objectContaining({
        target_org_id: "org-1",
        target_subscription_id: "sub_hold_1",
        subscription_changes: expect.objectContaining({ status: "on_hold" }),
      })
    );
  });

  it("handles subscription.failed: invokes apply_dodo_subscription_event with failed status", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [
          {
            id: "org-1",
            name: "Test Org",
            plan_tier: "solo",
            dodo_subscription_id: "sub_fail_1",
          },
        ],
        dodo_subscriptions: [
          {
            id: "sub_fail_1",
            organization_id: "org-1",
            plan_tier: "solo",
            status: "pending",
          },
        ],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.failed",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_fail_1",
        metadata: { organization_id: "org-1" },
      },
    });

    const req = createRequest(JSON.stringify({ type: "subscription.failed" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.action).toBe("subscription_failed");
    expect(mockAdmin.rpc).toHaveBeenCalledWith(
      "apply_dodo_subscription_event",
      expect.objectContaining({
        target_org_id: "org-1",
        target_subscription_id: "sub_fail_1",
        subscription_changes: expect.objectContaining({ status: "failed" }),
      })
    );
  });

  it("handles subscription.paused and subscription.unpaused transitions", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [
          {
            id: "org-1",
            name: "Test Org",
            plan_tier: "team",
            dodo_subscription_id: "sub_pause_1",
          },
        ],
        dodo_subscriptions: [
          {
            id: "sub_pause_1",
            organization_id: "org-1",
            plan_tier: "team",
            status: "active",
          },
        ],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.paused",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_pause_1",
        metadata: { organization_id: "org-1" },
      },
    });

    const pauseRes = await POST(createRequest(JSON.stringify({ type: "subscription.paused" })));
    expect(pauseRes.status).toBe(200);
    expect((await pauseRes.json()).result.action).toBe("subscription_paused");

    const unpauseAdmin = createMockSupabaseClient({
      tables: {
        organizations: [
          {
            id: "org-1",
            name: "Test Org",
            plan_tier: "starter",
            dodo_subscription_id: null,
          },
        ],
        dodo_subscriptions: [
          {
            id: "sub_pause_1",
            organization_id: "org-1",
            plan_tier: "team",
            status: "paused",
          },
        ],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = unpauseAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.unpaused",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_pause_1",
        status: "active",
        product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
        metadata: { organization_id: "org-1" },
      },
    });

    const unpauseRes = await POST(createRequest(JSON.stringify({ type: "subscription.unpaused" })));
    expect(unpauseRes.status).toBe(200);
    expect((await unpauseRes.json()).result.action).toBe("subscription_unpaused");
    expect(unpauseAdmin.rpc).toHaveBeenCalledWith(
      "apply_dodo_subscription_event",
      expect.objectContaining({
        target_org_id: "org-1",
        target_subscription_id: "sub_pause_1",
        subscription_changes: expect.objectContaining({ status: "active" }),
      })
    );
  });

  it("handles subscription.updated with non-active status via apply_dodo_subscription_event", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [
          {
            id: "org-1",
            name: "Test Org",
            plan_tier: "scale",
            dodo_subscription_id: "sub_active_777",
          },
        ],
        dodo_subscriptions: [
          { id: "sub_active_777", organization_id: "org-1", plan_tier: "scale", status: "active" },
        ],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.updated",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_active_777",
        status: "expired",
        product_id: "pdt_0NrCqD1GfGTlFxBTIfmdg",
        metadata: { organization_id: "org-1" },
      },
    });

    const res = await POST(createRequest(JSON.stringify({ type: "subscription.updated" })));
    expect(res.status).toBe(200);
    expect(mockAdmin.rpc).toHaveBeenCalledWith(
      "apply_dodo_subscription_event",
      expect.objectContaining({
        target_org_id: "org-1",
        target_subscription_id: "sub_active_777",
        subscription_changes: expect.objectContaining({ status: "expired" }),
      })
    );
  });

  it("handles subscription.past_due: passes grace end to apply_dodo_subscription_event", async () => {
    const futureGrace = new Date(Date.now() + 2 * 86400000).toISOString();
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [
          { id: "org-1", name: "Test Org", plan_tier: "team", dodo_subscription_id: "sub_pd_1" },
        ],
        dodo_subscriptions: [
          { id: "sub_pd_1", organization_id: "org-1", plan_tier: "team", status: "active" },
        ],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.past_due",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_pd_1",
        past_due_ends_at: futureGrace,
        metadata: { organization_id: "org-1" },
      },
    });

    const res = await POST(createRequest(JSON.stringify({ type: "subscription.past_due" })));
    expect(res.status).toBe(200);
    expect((await res.json()).result.action).toBe("subscription_past_due");
    expect(mockAdmin.rpc).toHaveBeenCalledWith(
      "apply_dodo_subscription_event",
      expect.objectContaining({
        target_org_id: "org-1",
        target_subscription_id: "sub_pd_1",
        subscription_changes: expect.objectContaining({
          status: "past_due",
          current_period_end: futureGrace,
        }),
      })
    );
  });

  it("ignores unhandled event types gracefully with 200 and ignored: true", async () => {
    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "dispute.opened",
      data: { dispute_id: "disp_123" },
    });

    const req = createRequest(JSON.stringify({ type: "dispute.opened" }));
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.received).toBe(true);
    expect(json.ignored).toBe(true);
    expect(mockRedis.del).not.toHaveBeenCalled();
  });

  it("releases Redis idempotency lock and returns 500 when createAdminSupabaseClient returns null", async () => {
    testState.adminClient = null;
    testState.activeClient = null;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "payment.succeeded",
      data: { payment_id: "pay_no_db" },
    });

    const res = await POST(
      createRequest(JSON.stringify({ type: "payment.succeeded" }), {
        "webhook-id": "msg_no_admin_1",
      })
    );

    expect(res.status).toBe(500);
    expect(mockRedis.set).toHaveBeenCalledWith(
      "dodo:webhook:idempotency:msg_no_admin_1",
      "1",
      { nx: true, ex: 60 * 60 * 72 }
    );
    expect(mockRedis.del).toHaveBeenCalledWith("dodo:webhook:idempotency:msg_no_admin_1");
  });

  it("releases Redis idempotency lock when a handler throws and allows subsequent retry to succeed while skipping later duplicates", async () => {
    const store = new Map<string, string>();
    mockRedis.set.mockImplementation(async (key: string, val: string, opts?: { nx?: boolean }) => {
      if (opts?.nx && store.has(key)) return null;
      store.set(key, val);
      return "OK";
    });
    mockRedis.del.mockImplementation(async (key: string) => {
      return store.delete(key) ? 1 : 0;
    });

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.active",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_retry_1",
        customer: { customer_id: "cus_retry_1" },
        product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
        metadata: { organization_id: "org-1" },
      },
    });

    vi.spyOn(webhookHandlersModule, "handleSubscriptionActive").mockRejectedValueOnce(
      new Error("Transient DB error")
    );

    // 1st attempt: throws -> 500, lock released
    const firstRes = await POST(
      createRequest(JSON.stringify({ type: "subscription.active" }), {
        "webhook-id": "msg_retry_throw_1",
      })
    );
    expect(firstRes.status).toBe(500);
    expect(mockRedis.del).toHaveBeenCalledWith("dodo:webhook:idempotency:msg_retry_throw_1");
    expect(store.has("dodo:webhook:idempotency:msg_retry_throw_1")).toBe(false);

    // 2nd attempt (Dodo retry): lock acquired again, succeeds -> 200, lock kept
    testState.adminClient = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "starter" }],
        dodo_subscriptions: [],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    const retryRes = await POST(
      createRequest(JSON.stringify({ type: "subscription.active" }), {
        "webhook-id": "msg_retry_throw_1",
      })
    );
    expect(retryRes.status).toBe(200);
    const retryJson = await retryRes.json();
    expect(retryJson.received).toBe(true);
    expect(retryJson.duplicate).toBeUndefined();
    expect(retryJson.result.handled).toBe(true);
    expect(store.has("dodo:webhook:idempotency:msg_retry_throw_1")).toBe(true);

    // 3rd attempt (duplicate after 200): skipped as duplicate
    const dupRes = await POST(
      createRequest(JSON.stringify({ type: "subscription.active" }), {
        "webhook-id": "msg_retry_throw_1",
      })
    );
    expect(dupRes.status).toBe(200);
    const dupJson = await dupRes.json();
    expect(dupJson.duplicate).toBe(true);
  });

  it("releases Redis idempotency lock and returns 500 when Supabase DB write returns { error }, allowing Dodo retry to succeed", async () => {
    const store = new Map<string, string>();
    mockRedis.set.mockImplementation(async (key: string, val: string, opts?: { nx?: boolean }) => {
      if (opts?.nx && store.has(key)) return null;
      store.set(key, val);
      return "OK";
    });
    mockRedis.del.mockImplementation(async (key: string) => {
      return store.delete(key) ? 1 : 0;
    });

    // Simulate dodo_payments.upsert failing on first delivery
    const failingAdmin: any = {
      from: vi.fn((table: string) => {
        if (table === "organizations") {
          return createMockQueryBuilder({ id: "org-1", dodo_customer_id: "cus_1" }, null);
        }
        if (table === "dodo_payments") {
          return createMockQueryBuilder(null, { message: "db connection reset" });
        }
        return createMockQueryBuilder(null, null);
      }),
    };
    testState.adminClient = failingAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "payment.succeeded",
      data: {
        payment_id: "pay_db_err_1",
        total_amount: 2900,
        currency: "USD",
        customer: { customer_id: "cus_1" },
        metadata: { organization_id: "org-1" },
      },
    });

    const failRes = await POST(
      createRequest(JSON.stringify({ type: "payment.succeeded" }), {
        "webhook-id": "msg_db_err_1",
      })
    );
    expect(failRes.status).toBe(500);
    expect(mockRedis.del).toHaveBeenCalledWith("dodo:webhook:idempotency:msg_db_err_1");
    expect(store.has("dodo:webhook:idempotency:msg_db_err_1")).toBe(false);

    // Retry with healthy Supabase client succeeds
    testState.adminClient = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "starter", dodo_customer_id: null }],
        dodo_payments: [],
      },
    });

    const retryRes = await POST(
      createRequest(JSON.stringify({ type: "payment.succeeded" }), {
        "webhook-id": "msg_db_err_1",
      })
    );
    expect(retryRes.status).toBe(200);
    const retryJson = await retryRes.json();
    expect(retryJson.result.handled).toBe(true);
    expect(retryJson.result.action).toBe("payment_recorded");

    // Duplicate delivery after 200 is skipped
    const dupRes = await POST(
      createRequest(JSON.stringify({ type: "payment.succeeded" }), {
        "webhook-id": "msg_db_err_1",
      })
    );
    expect(dupRes.status).toBe(200);
    expect((await dupRes.json()).duplicate).toBe(true);
  });

  it("releases Redis idempotency lock and returns 500 when handler returns retryable { handled: false } failure", async () => {
    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.active",
      timestamp: new Date().toISOString(),
      data: { subscription_id: "sub_fail_ret" },
    });

    vi.spyOn(webhookHandlersModule, "handleSubscriptionActive").mockResolvedValueOnce({
      handled: false,
      action: "org_update_failed",
      error: "transient failure",
    });

    const res = await POST(
      createRequest(JSON.stringify({ type: "subscription.active" }), {
        "webhook-id": "msg_retryable_false_1",
      })
    );
    expect(res.status).toBe(500);
    expect(mockRedis.del).toHaveBeenCalledWith("dodo:webhook:idempotency:msg_retryable_false_1");
  });

  it("keeps Redis idempotency lock and returns 200 for non-retryable unresolved_organization", async () => {
    testState.adminClient = createMockSupabaseClient({
      tables: {
        organizations: [],
        dodo_subscriptions: [],
      },
    });

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "payment.succeeded",
      data: {
        payment_id: "pay_orphan_1",
        metadata: { organization_id: "non-existent-org" },
      },
    });

    const res = await POST(
      createRequest(JSON.stringify({ type: "payment.succeeded" }), {
        "webhook-id": "msg_orphan_1",
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.handled).toBe(false);
    expect(json.result.action).toBe("unresolved_organization");
    expect(mockRedis.del).not.toHaveBeenCalled();
  });

  it("still returns 500 without throwing if redis.del fails while releasing lock", async () => {
    testState.adminClient = null;
    testState.activeClient = null;
    mockRedis.del.mockRejectedValueOnce(new Error("Redis unavailable"));

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "payment.succeeded",
      data: { payment_id: "pay_del_fail" },
    });

    const res = await POST(
      createRequest(JSON.stringify({ type: "payment.succeeded" }), {
        "webhook-id": "msg_del_fail_1",
      })
    );
    expect(res.status).toBe(500);
    expect(mockRedis.del).toHaveBeenCalledWith("dodo:webhook:idempotency:msg_del_fail_1");
  });

  it("passes normalized event.timestamp and invalidates org tier cache on handled events", async () => {
    const invalidateSpy = vi.spyOn(cacheModule, "invalidateOrgTier").mockResolvedValue(undefined);
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "starter" }],
        dodo_subscriptions: [],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    const eventIso = "2024-11-27T12:00:00.123456Z";
    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.active",
      timestamp: eventIso,
      data: {
        subscription_id: "sub_cache_1",
        customer: { customer_id: "cus_cache_1" },
        product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
        metadata: { organization_id: "org-1" },
      },
    });

    const res = await POST(
      createRequest(JSON.stringify({ type: "subscription.active" }), {
        "webhook-id": "msg_cache_1",
        "webhook-timestamp": "1732708860",
      })
    );
    expect(res.status).toBe(200);
    expect(invalidateSpy).toHaveBeenCalledWith("org-1");
    expect(mockAdmin.rpc).toHaveBeenCalledWith(
      "apply_dodo_subscription_event",
      expect.objectContaining({
        target_subscription_id: "sub_cache_1",
        event_at: eventIso,
      })
    );
  });

  it("swallows invalidateOrgTier errors so committed billing updates still return 200", async () => {
    vi.spyOn(cacheModule, "invalidateOrgTier").mockRejectedValueOnce(
      new Error("Upstash unavailable")
    );
    testState.adminClient = createMockSupabaseClient({
      tables: {
        organizations: [{ id: "org-1", name: "Test Org", plan_tier: "starter" }],
        dodo_subscriptions: [],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.active",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_cache_err",
        customer: { customer_id: "cus_1" },
        product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
        metadata: { organization_id: "org-1" },
      },
    });

    const res = await POST(
      createRequest(JSON.stringify({ type: "subscription.active" }), {
        "webhook-id": "msg_cache_err_1",
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.handled).toBe(true);
  });

  it("ignores stale out-of-order subscription events via event.timestamp", async () => {
    const invalidateSpy = vi.spyOn(cacheModule, "invalidateOrgTier").mockResolvedValue(undefined);
    const olderIso = "2026-11-27T11:55:00.000Z";
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [
          { id: "org-1", name: "Test Org", plan_tier: "scale", dodo_subscription_id: "sub_ord_1" },
        ],
        dodo_subscriptions: [
          {
            id: "sub_ord_1",
            organization_id: "org-1",
            plan_tier: "scale",
            status: "active",
          },
        ],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "stale", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.on_hold",
      timestamp: olderIso,
      data: {
        subscription_id: "sub_ord_1",
        metadata: { organization_id: "org-1" },
      },
    });

    const res = await POST(
      createRequest(JSON.stringify({ type: "subscription.on_hold" }), {
        "webhook-id": "msg_stale_1",
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result).toEqual({
      handled: true,
      action: "stale_event_ignored",
      organizationId: "org-1",
    });

    const orgUpdateCalls = mockAdmin.from.mock.results
      .filter((_, idx) => mockAdmin.from.mock.calls[idx][0] === "organizations")
      .map((r) => r.value.update.mock.calls.length);
    expect(orgUpdateCalls.every((n) => n === 0)).toBe(true);
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("rejects subscription events with no valid signed occurrence timestamp", async () => {
    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.active",
      timestamp: "invalid",
      data: { subscription_id: "sub_bad_timestamp" },
    });

    const res = await POST(createRequest(JSON.stringify({ type: "subscription.active" })));

    expect(res.status).toBe(400);
    expect(mockRedis.set).not.toHaveBeenCalled();
  });

  it("skips linking customer without failing webhook when subscription.active has customer conflict", async () => {
    const mockAdmin = createMockSupabaseClient({
      tables: {
        organizations: [
          { id: "org-1", name: "Test Org", plan_tier: "starter", dodo_customer_id: "cus_existing" },
        ],
        dodo_subscriptions: [],
      },
      rpcHandlers: {
        apply_dodo_subscription_event: () => ({ data: "applied", error: null }),
      },
    });
    testState.adminClient = mockAdmin;

    mockDodoClient.webhooks.unwrap.mockReturnValue({
      type: "subscription.active",
      timestamp: new Date().toISOString(),
      data: {
        subscription_id: "sub_conflict_1",
        customer: { customer_id: "cus_foreign" },
        product_id: "pdt_0NrCqCw137x2o5PtfWW3E",
        metadata: { organization_id: "org-1" },
      },
    });

    const res = await POST(
      createRequest(JSON.stringify({ type: "subscription.active" }), {
        "webhook-id": "msg_cus_conflict_1",
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result).toEqual({
      handled: true,
      action: "customer_org_conflict_skipped",
      organizationId: "org-1",
    });
    expect(mockAdmin.rpc).not.toHaveBeenCalled();
  });
});

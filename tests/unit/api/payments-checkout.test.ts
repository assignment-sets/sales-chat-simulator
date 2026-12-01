import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { POST } from "@/app/api/payments/checkout/route";
import { NextRequest } from "next/server";
import {
  createMockSupabaseClient,
  mockCookieStore,
  setupMockAuth,
  testState,
  type MockUserContext,
} from "../../utils/mock-supabase";
import * as tenantModule from "@/lib/tenant";
import * as rateLimitModule from "@/lib/rate-limit";
import * as dodoClientModule from "@/lib/dodo/client";
import * as adminModule from "@/utils/supabase/admin";
import { DODO_PRODUCTS } from "@/lib/dodo/products";

const ORG_1 = "11111111-1111-4111-8111-111111111111";
const ORG_2 = "22222222-2222-4222-8222-222222222222";

describe("POST /api/payments/checkout", () => {
  let mockDodoClient: any;

  beforeEach(() => {
    vi.restoreAllMocks();

    mockDodoClient = {
      checkoutSessions: {
        create: vi.fn().mockResolvedValue({
          session_id: "cks_test_12345",
          checkout_url: "https://test.checkout.dodopayments.com/buy/cks_test_12345",
        }),
      },
    };
    vi.spyOn(dodoClientModule, "getDodoClient").mockReturnValue(mockDodoClient as any);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function setupCheckoutAuth(opts: MockUserContext = {}) {
    const base = setupMockAuth({ orgId: ORG_1, ...opts });
    const org = base.organization!;
    const membershipRow = {
      ...base.membership,
      organization: org,
    };
    return setupMockAuth({
      orgId: ORG_1,
      ...opts,
      tables: {
        organizations: [org],
        ...opts.tables,
        organization_members: opts.tables?.organization_members ?? [membershipRow],
      },
    });
  }

  function createRequest(body: Record<string, unknown>, omitOrgId = false) {
    const payload = omitOrgId ? body : { organization_id: ORG_1, ...body };
    return new NextRequest("http://localhost:3000/api/payments/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  it("returns 401 unauthorized when user is not authenticated", async () => {
    setupMockAuth(null);

    const req = createRequest({ tier: "team" });
    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Authentication required");
  });

  it("returns 429 when checkout rate limit is exceeded", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "owner" });
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
        status: 429,
        headers: { "Retry-After": "60" },
      }) as any,
    });

    const req = createRequest({ tier: "team" });
    const res = await POST(req);
    expect(res.status).toBe(429);
  });

  it("returns 400 bad request on invalid JSON body", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "owner" });

    const req = new NextRequest("http://localhost:3000/api/payments/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{invalid-json",
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Invalid JSON body");
  });

  it("returns 400 when organization_id is missing or not a valid UUID", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "owner" });

    const req = createRequest({ tier: "team" }, true);
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("organization_id is required");
  });

  it("returns 403 when user does not have access to requested organization_id", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "owner" });

    const req = createRequest({ organization_id: ORG_2, tier: "team" });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("You no longer have access to the selected workspace");
  });

  it("returns 409 when active workspace cookie differs from requested organization_id", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "owner" });
    mockCookieStore.get.mockImplementation((name: string) =>
      name === tenantModule.ACTIVE_ORG_COOKIE_NAME ? { value: ORG_2 } : undefined
    );

    const req = createRequest({ tier: "team" });
    const res = await POST(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toContain("Active workspace changed in another tab");
  });

  it("returns 403 forbidden when user is only a member", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "member" });

    const req = createRequest({ tier: "team" });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("Only workspace owners and administrators");
  });

  it("avoids opening a checkout when the workspace reservation is rejected", async () => {
    setupCheckoutAuth({
      userId: "user-1",
      role: "owner",
      rpcHandlers: {
        reserve_workspace_checkout: () => ({ data: null, error: { code: "42501" } }),
      },
    });

    const result = await POST(createRequest({ tier: "team" }));

    expect(result.status).toBe(403);
    expect(mockDodoClient.checkoutSessions.create).not.toHaveBeenCalled();
  });

  it("returns 400 bad request on missing or invalid tier", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "owner" });

    // Starter tier cannot be purchased through checkout
    const req1 = createRequest({ tier: "starter" });
    const res1 = await POST(req1);
    expect(res1.status).toBe(400);
    const json1 = await res1.json();
    expect(json1.error).toContain("Paid subscriptions must be one of: solo, team, scale");

    // Invalid tier string
    const req2 = createRequest({ tier: "enterprise" });
    const res2 = await POST(req2);
    expect(res2.status).toBe(400);
  });

  it("returns 400 bad request when workspace already has an active subscription", async () => {
    setupCheckoutAuth({
      userId: "user-1",
      role: "owner",
      tables: {
        dodo_subscriptions: [
          {
            id: "sub_active_scale",
            organization_id: ORG_1,
            status: "active",
            plan_tier: "scale",
          },
        ],
      },
    });

    const req = createRequest({ tier: "solo" });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Workspace already has an active scale subscription");
    expect(mockDodoClient.checkoutSessions.create).not.toHaveBeenCalled();
  });

  it("returns 400 bad request on unsupported currency", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "owner" });

    const req = createRequest({ tier: "team", currency: "EUR" });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Supported currencies are USD and INR");
  });

  it("creates checkout session for new customer with USD default and always_create_new_customer flag", async () => {
    const { user, organization } = setupCheckoutAuth({
      userId: "user-1",
      email: "jane@saleschat.io",
      role: "owner",
    });

    const req = createRequest({ tier: "team" });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.checkoutUrl).toBe("https://test.checkout.dodopayments.com/buy/cks_test_12345");
    expect(json.sessionId).toBe("cks_test_12345");

    expect(mockDodoClient.checkoutSessions.create).toHaveBeenCalledWith({
      product_cart: [{ product_id: DODO_PRODUCTS.team.productId, quantity: 1 }],
      customer: {
        email: user!.email,
        name: "Test User",
      },
      billing_currency: "USD",
      feature_flags: {
        allow_currency_selection: true,
        always_create_new_customer: true,
      },
      metadata: {
        organization_id: organization!.id,
        user_id: user!.id,
        target_tier: "team",
      },
      return_url: "http://localhost:3000/dashboard",
    });
  });

  it("creates checkout session for existing customer with INR and localized address", async () => {
    const { user, organization } = setupCheckoutAuth({
      userId: "user-1",
      email: "raj@saleschat.io",
      role: "admin",
      dodoCustomerId: "cus_existing_dodo_888",
    });

    const req = createRequest({
      tier: "solo",
      currency: "INR",
      returnUrl: "/settings?tab=billing",
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.checkoutUrl).toBe("https://test.checkout.dodopayments.com/buy/cks_test_12345");

    expect(mockDodoClient.checkoutSessions.create).toHaveBeenCalledWith({
      product_cart: [{ product_id: DODO_PRODUCTS.solo.productId, quantity: 1 }],
      customer: {
        customer_id: "cus_existing_dodo_888",
      },
      billing_currency: "INR",
      billing_address: {
        country: "IN",
      },
      feature_flags: {
        allow_currency_selection: true,
      },
      metadata: {
        organization_id: organization!.id,
        user_id: user!.id,
        target_tier: "solo",
      },
      return_url: "http://localhost:3000/settings?tab=billing",
    });
  });

  it("returns 409 conflict when organization's dodo_customer_id is shared with another workspace", async () => {
    setupCheckoutAuth({
      userId: "user-1",
      role: "owner",
      dodoCustomerId: "cus_shared_123",
    });

    testState.adminClient = createMockSupabaseClient({
      tables: {
        organizations: [
          { id: ORG_1, dodo_customer_id: "cus_shared_123" },
          { id: ORG_2, dodo_customer_id: "cus_shared_123" },
        ],
      },
    });

    const req = createRequest({ tier: "team" });
    const res = await POST(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toContain("conflicts with another workspace");
    expect(mockDodoClient.checkoutSessions.create).not.toHaveBeenCalled();
  });

  it("returns 500 when admin client is unavailable during existing customer verification", async () => {
    setupCheckoutAuth({
      userId: "user-1",
      role: "owner",
      dodoCustomerId: "cus_existing_dodo_888",
    });
    vi.spyOn(adminModule, "createAdminSupabaseClient").mockReturnValue(null);

    const req = createRequest({ tier: "team" });
    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(mockDodoClient.checkoutSessions.create).not.toHaveBeenCalled();
  });

  it("sanitizes malicious open redirect return_url by reverting to default", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "owner" });

    const req = createRequest({
      tier: "scale",
      returnUrl: "https://evil-phishing-site.com/steal-creds",
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    expect(mockDodoClient.checkoutSessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        return_url: "http://localhost:3000/dashboard",
      })
    );
  });

  it("rejects protocol-relative, backslash, and non-https non-local return_url values", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "owner" });

    for (const badReturnUrl of [
      "//evil.com/steal",
      "/\\evil.com/steal",
      "http://chat2sell.in/dashboard",
      "javascript:alert(1)",
    ]) {
      mockDodoClient.checkoutSessions.create.mockClear();
      const res = await POST(createRequest({ tier: "team", returnUrl: badReturnUrl }));
      expect(res.status).toBe(200);
      expect(mockDodoClient.checkoutSessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          return_url: "http://localhost:3000/dashboard",
        })
      );
    }
  });

  it("matches strictly against NEXT_PUBLIC_APP_URL origin when configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.com");
    setupCheckoutAuth({ userId: "user-1", role: "owner" });

    const allowedRes = await POST(
      createRequest({ tier: "team", returnUrl: "https://app.example.com/billing?ok=1" })
    );
    expect(allowedRes.status).toBe(200);
    expect(mockDodoClient.checkoutSessions.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        return_url: "https://app.example.com/billing?ok=1",
      })
    );

    const rejectedRes = await POST(
      createRequest({ tier: "team", returnUrl: "https://chat2sell.in/dashboard" })
    );
    expect(rejectedRes.status).toBe(200);
    expect(mockDodoClient.checkoutSessions.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        return_url: "https://app.example.com/dashboard",
      })
    );
  });

  it("rejects localhost, 127.0.0.1, and non-https return_url values in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://chat2sell.in");
    setupCheckoutAuth({ userId: "user-1", role: "owner" });

    for (const badProdUrl of [
      "http://localhost:3000/dashboard",
      "https://localhost:3000/dashboard",
      "http://127.0.0.1:3000/dashboard",
      "https://127.0.0.1:3000/dashboard",
      "http://chat2sell.in/dashboard",
      "https://evil.com/dashboard",
    ]) {
      mockDodoClient.checkoutSessions.create.mockClear();
      const res = await POST(createRequest({ tier: "team", returnUrl: badProdUrl }));
      expect(res.status).toBe(200);
      expect(mockDodoClient.checkoutSessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          return_url: "https://chat2sell.in/dashboard",
        })
      );
    }

    mockDodoClient.checkoutSessions.create.mockClear();
    const validProdRes = await POST(
      createRequest({ tier: "team", returnUrl: "https://chat2sell.in/settings?tab=billing" })
    );
    expect(validProdRes.status).toBe(200);
    expect(mockDodoClient.checkoutSessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        return_url: "https://chat2sell.in/settings?tab=billing",
      })
    );
  });

  it("returns 500 sanitized error when Dodo Payments SDK fails", async () => {
    setupCheckoutAuth({ userId: "user-1", role: "owner" });

    mockDodoClient.checkoutSessions.create.mockRejectedValue(
      new Error("Dodo Payments upstream network timeout: 504")
    );

    const req = createRequest({ tier: "team" });
    const res = await POST(req);
    expect(res.status).toBe(500);
    const json = await res.json();

    // Sensitive upstream error message must not be leaked to the client
    expect(json.error).toBe("Failed to initiate checkout session. Please try again later.");
    expect(json.error).not.toContain("Dodo Payments upstream");
  });
});

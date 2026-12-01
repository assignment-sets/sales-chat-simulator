import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET, POST } from "@/app/api/chats/route";
import { mockCookieStore, setupMockAuth } from "../../utils/mock-supabase";
import * as entitlementsModule from "@/lib/entitlements";
import * as cacheModule from "@/lib/cache";
import * as rateLimitModule from "@/lib/rate-limit";
import * as tenantModule from "@/lib/tenant";

const TEST_ORG_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG_ID = "22222222-2222-4222-8222-222222222222";

describe("GET /api/chats", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 unauthorized when there is no authenticated user", async () => {
    setupMockAuth(null);
    const req = new Request("http://localhost:3000/api/chats");
    const res = await GET(req);

    expect(res.status).toBe(401);
  });

  it("returns 429 when chats.list rate limit is exceeded", async () => {
    setupMockAuth({ userId: "user-rl-1", role: "member", orgId: "org-1" });
    const rlSpy = vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Too many requests" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      }) as any,
    });

    const req = new Request("http://localhost:3000/api/chats");
    const res = await GET(req);

    expect(res.status).toBe(429);
    expect(rlSpy).toHaveBeenCalledWith("chats.list", "u:user-rl-1");
  });

  it("returns personal simulations for member role", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-rep-1",
      role: "member",
      orgId: "org-1",
    });

    const mockChats = [
      { id: "c1", product_name: "Sales AI", user_id: "user-rep-1", organization_id: "org-1" },
    ];
    const mockBuilder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: mockChats, error: null }),
    };
    mockClient.from = vi.fn(() => mockBuilder) as any;

    const req = new Request("http://localhost:3000/api/chats");
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.chats).toHaveLength(1);
    expect(json.role).toBe("member");
    expect(json.scope).toBe("personal");
    expect(mockBuilder.neq).toHaveBeenCalledWith("status", "ARCHIVED");
    expect(mockBuilder.limit).toHaveBeenCalledWith(100);
  });

  it("returns team simulations when scope=team and caller is owner or admin", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-admin-1",
      role: "admin",
      planTier: "team",
      orgId: "org-1",
    });

    const mockTeamChats = [
      { id: "c1", product_name: "Sales AI", user_id: "rep-1", organization_id: "org-1" },
      { id: "c2", product_name: "Sales AI", user_id: "rep-2", organization_id: "org-1" },
    ];
    const mockBuilder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: mockTeamChats, error: null }),
    };
    mockClient.from = vi.fn(() => mockBuilder) as any;

    const req = new Request("http://localhost:3000/api/chats?scope=team");
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.chats).toHaveLength(2);
    expect(json.role).toBe("admin");
    expect(json.scope).toBe("team");
    expect(mockBuilder.neq).toHaveBeenCalledWith("status", "ARCHIVED");
    expect(mockBuilder.limit).toHaveBeenCalledWith(100);
  });

  it("filters chats by explicit status when requested (e.g. ?status=ARCHIVED)", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-1",
      role: "member",
      orgId: "org-1",
    });

    const mockBuilder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    mockClient.from = vi.fn(() => mockBuilder) as any;

    const req = new Request("http://localhost:3000/api/chats?status=ARCHIVED");
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(mockBuilder.eq).toHaveBeenCalledWith("status", "ARCHIVED");
    expect(mockBuilder.neq).not.toHaveBeenCalled();
    expect(mockBuilder.limit).toHaveBeenCalledWith(100);
  });

  it("returns all chats without status filter when ?status=ALL", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-1",
      role: "member",
      orgId: "org-1",
    });

    const mockBuilder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    mockClient.from = vi.fn(() => mockBuilder) as any;

    const req = new Request("http://localhost:3000/api/chats?status=ALL");
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(mockBuilder.neq).not.toHaveBeenCalled();
    // eq should only be called for org and user scoping, not for status
    expect(mockBuilder.eq).not.toHaveBeenCalledWith("status", "ALL");
    expect(mockBuilder.limit).toHaveBeenCalledWith(100);
  });

  it("applies search filter matching product_name and product_description via ?q or ?search", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-1",
      role: "member",
      orgId: "org-1",
    });

    const mockBuilder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    mockClient.from = vi.fn(() => mockBuilder) as any;

    const req = new Request("http://localhost:3000/api/chats?q=enterprise%20crm");
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(mockBuilder.or).toHaveBeenCalledWith(
      "product_name.ilike.%enterprise crm%,product_description.ilike.%enterprise crm%"
    );
    expect(mockBuilder.limit).toHaveBeenCalledWith(100);
  });

  it("caps search to 100 chars and escapes SQL ILIKE special characters (\\, %, _)", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-1",
      role: "member",
      orgId: "org-1",
    });

    const mockBuilder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    mockClient.from = vi.fn(() => mockBuilder) as any;

    const rawSearch = "50% off_sale\\deal," + "x".repeat(120);
    const req = new Request(
      `http://localhost:3000/api/chats?search=${encodeURIComponent(rawSearch)}`
    );
    const res = await GET(req);

    expect(res.status).toBe(200);
    // First 100 chars of rawSearch: "50% off_sale\\deal," (18 chars) + 82 "x"s.
    // "," is stripped, then %, _, \ are escaped:
    const expectedEscaped = "50\\% off\\_sale\\\\deal" + "x".repeat(82);
    expect(mockBuilder.or).toHaveBeenCalledWith(
      `product_name.ilike.%${expectedEscaped}%,product_description.ilike.%${expectedEscaped}%`
    );
    expect(mockBuilder.limit).toHaveBeenCalledWith(100);
  });
});

describe("POST /api/chats", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  function setupPostAuth(opts: Parameters<typeof setupMockAuth>[0] = {}) {
    const auth = setupMockAuth({ orgId: TEST_ORG_ID, ...opts });
    if (auth.activeContext && auth.mockClient) {
      const org = auth.activeContext.organization;
      const membershipRow = {
        ...auth.membership,
        organization: org,
      };
      const origFrom = auth.mockClient.from;
      auth.mockClient.from = vi.fn((table: string) => {
        if (table === "organization_members") {
          return origFrom("organization_members");
        }
        return origFrom(table);
      }) as any;
      // Ensure organization_members includes nested organization for getUserOrganizations
      const baseSetup = setupMockAuth({
        orgId: TEST_ORG_ID,
        ...opts,
        tables: {
          ...opts?.tables,
          organization_members: opts?.tables?.organization_members ?? [membershipRow],
        },
      });
      return baseSetup;
    }
    return auth;
  }

  it("returns 429 when simulation creation rate limit is exceeded", async () => {
    setupPostAuth({ userId: "user-rl-post" });
    const rlSpy = vi.spyOn(rateLimitModule, "enforceRateLimits").mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Too many requests" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      }) as any,
    });

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: TEST_ORG_ID,
        product_name: "Enterprise Cloud",
        product_description: "Infrastructure management",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(429);
    expect(rlSpy).toHaveBeenCalledWith(
      ["chats.create.user", "u:user-rl-post"],
      ["chats.create.user.daily", "u:user-rl-post"]
    );
  });

  it("returns 400 when organization_id is missing or invalid", async () => {
    setupPostAuth({ userId: "user-1" });

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_name: "Enterprise Cloud",
        product_description: "Infrastructure management",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("organization_id is required");
  });

  it("returns 403 when user lacks access to the requested organization_id", async () => {
    setupPostAuth({ userId: "user-1" });

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: OTHER_ORG_ID,
        product_name: "Enterprise Cloud",
        product_description: "Infrastructure management",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("You no longer have access to the selected workspace");
  });

  it("returns 409 when active workspace cookie differs from requested organization_id", async () => {
    setupPostAuth({ userId: "user-1" });
    mockCookieStore.get.mockImplementation((name: string) =>
      name === tenantModule.ACTIVE_ORG_COOKIE_NAME ? { value: OTHER_ORG_ID } : undefined
    );

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: TEST_ORG_ID,
        product_name: "Enterprise Cloud",
        product_description: "Infrastructure management",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toContain("Active workspace changed in another tab");
  });

  it("returns 400 bad request if payload is missing required fields", async () => {
    setupPostAuth({ userId: "user-1" });

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organization_id: TEST_ORG_ID, product_name: "" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("product_name and product_description are required");
  });

  it("returns 400 bad request if product_name exceeds 120 characters", async () => {
    setupPostAuth({ userId: "user-1" });

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: TEST_ORG_ID,
        product_name: "A".repeat(125),
        product_description: "Valid description",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("product_name must be 120 characters or fewer");
  });

  it("returns 403 forbidden when monthly simulation quota is exceeded", async () => {
    setupPostAuth({ userId: "user-1", planTier: "starter" });

    vi.spyOn(entitlementsModule, "checkQuota").mockResolvedValue({
      ok: false,
      response: new Response(
        JSON.stringify({ error: "Monthly simulation limit reached" }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      ) as any,
    });

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: TEST_ORG_ID,
        product_name: "Enterprise Cloud",
        product_description: "Infrastructure management",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it("creates simulation via atomic RPC and invalidates cache", async () => {
    const { mockClient } = setupPostAuth({ userId: "user-1" });

    vi.spyOn(entitlementsModule, "checkQuota").mockResolvedValue({ ok: true });
    const invalidateSpy = vi.spyOn(cacheModule, "invalidate").mockResolvedValue();

    const createdChat = {
      id: "new-chat-1",
      product_name: "Enterprise Cloud",
      product_description: "Infrastructure management",
      status: "ACTIVE",
    };

    mockClient.rpc = vi.fn(async (fnName: string) => {
      if (fnName === "can_write_organization") return { data: true, error: null };
      if (fnName === "create_chat_with_quota") {
        return { data: createdChat, error: null };
      }
      return { data: null, error: null };
    });

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: TEST_ORG_ID,
        product_name: "Enterprise Cloud",
        product_description: "Infrastructure management",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.chat.id).toBe("new-chat-1");
    expect(invalidateSpy).toHaveBeenCalled();
  });

  it("falls back to direct insert ONLY when RPC returns PGRST202", async () => {
    const { mockClient, activeContext } = setupPostAuth({ userId: "user-1" });

    vi.spyOn(tenantModule, "resolveExplicitOrganization").mockResolvedValue({
      ok: true,
      organization: activeContext!.organization,
      role: activeContext!.role,
      allOrganizations: activeContext!.allOrganizations,
    });
    vi.spyOn(entitlementsModule, "checkQuota").mockResolvedValue({ ok: true });
    const invalidateSpy = vi.spyOn(cacheModule, "invalidate").mockResolvedValue();

    mockClient.rpc = vi.fn(async (fnName: string) => fnName === "can_write_organization" ? { data: true, error: null } : ({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function" },
    }));

    const insertedChat = {
      id: "fallback-chat-1",
      product_name: "Enterprise Cloud",
      product_description: "Infrastructure management",
      status: "ACTIVE",
    };

    const insertBuilder = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: insertedChat, error: null }),
    };
    mockClient.from = vi.fn(() => insertBuilder) as any;

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: TEST_ORG_ID,
        product_name: "Enterprise Cloud",
        product_description: "Infrastructure management",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.chat.id).toBe("fallback-chat-1");
    expect(insertBuilder.insert).toHaveBeenCalled();
    expect(invalidateSpy).toHaveBeenCalled();
  });

  it("maps QuotaExceeded RPC error to 403 forbidden without falling back to direct insert", async () => {
    const { mockClient, activeContext } = setupPostAuth({ userId: "user-1" });

    vi.spyOn(tenantModule, "resolveExplicitOrganization").mockResolvedValue({
      ok: true,
      organization: activeContext!.organization,
      role: activeContext!.role,
      allOrganizations: activeContext!.allOrganizations,
    });
    vi.spyOn(entitlementsModule, "checkQuota").mockResolvedValue({ ok: true });
    const dbFromSpy = vi.spyOn(mockClient, "from");

    mockClient.rpc = vi.fn(async (fnName: string) => fnName === "can_write_organization" ? { data: true, error: null } : ({
      data: null,
      error: {
        code: "P0001",
        message: "QuotaExceeded: Monthly simulation limit reached (10/10 on starter plan).",
      },
    }));

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: TEST_ORG_ID,
        product_name: "Enterprise Cloud",
        product_description: "Infrastructure management",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("Monthly simulation limit reached");
    expect(dbFromSpy).not.toHaveBeenCalled();
  });

  it("returns 500 internalError for non-PGRST202 RPC failures without falling back to direct insert", async () => {
    const { mockClient, activeContext } = setupPostAuth({ userId: "user-1" });

    vi.spyOn(tenantModule, "resolveExplicitOrganization").mockResolvedValue({
      ok: true,
      organization: activeContext!.organization,
      role: activeContext!.role,
      allOrganizations: activeContext!.allOrganizations,
    });
    vi.spyOn(entitlementsModule, "checkQuota").mockResolvedValue({ ok: true });
    const dbFromSpy = vi.spyOn(mockClient, "from");

    mockClient.rpc = vi.fn(async (fnName: string) => fnName === "can_write_organization" ? { data: true, error: null } : ({
      data: null,
      error: {
        code: "42501",
        message: "permission denied for table organizations",
      },
    }));

    const req = new Request("http://localhost:3000/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: TEST_ORG_ID,
        product_name: "Enterprise Cloud",
        product_description: "Infrastructure management",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe("Failed to create simulation");
    expect(dbFromSpy).not.toHaveBeenCalled();
  });
});

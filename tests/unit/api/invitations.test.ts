import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET, POST } from "@/app/api/invitations/[token]/route";
import { setupMockAuth, testState } from "../../utils/mock-supabase";
import * as rateLimitModule from "@/lib/rate-limit";
import * as cacheModule from "@/lib/cache";
import { INVITATION_INTENT_COOKIE_NAME } from "@/lib/tenant";
import { cookies } from "next/headers";

describe("GET /api/invitations/[token]", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 400 bad request when token is empty or whitespace", async () => {
    setupMockAuth(null);
    const req = new Request("http://localhost:3000/api/invitations/%20");
    const res = await GET(req, { params: Promise.resolve({ token: "   " }) });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Invitation token is required");
  });

  it("returns 404 not found when invitation does not exist or has expired", async () => {
    const { mockClient } = setupMockAuth(null);
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });

    mockClient.rpc = vi.fn(async (fnName: string) => {
      if (fnName === "get_invitation_by_token") {
        return { data: null, error: null };
      }
      return { data: null, error: null };
    });

    const req = new Request("http://localhost:3000/api/invitations/invalid-token");
    const res = await GET(req, { params: Promise.resolve({ token: "invalid-token" }) });

    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.error).toContain("Invitation not found");
  });

  it("returns 500 when database RPC throws an error", async () => {
    const { mockClient } = setupMockAuth(null);
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });

    mockClient.rpc = vi.fn(async (fnName: string) => {
      if (fnName === "get_invitation_by_token") {
        return { data: null, error: { message: "DB query failure" } };
      }
      return { data: null, error: null };
    });

    const req = new Request("http://localhost:3000/api/invitations/test-token");
    const res = await GET(req, { params: Promise.resolve({ token: "test-token" }) });

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toContain("Failed to fetch invitation details");
  });

  it("returns invitation details and current user status when valid", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-123",
      email: "colleague@example.com",
      tables: { organization_members: [] },
    });
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });

    const mockInvite = {
      id: "inv-1",
      email: "colleague@example.com",
      role: "member",
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 86400000).toISOString(),
      is_expired: false,
      organization: {
        id: "org-123",
        name: "Acme Corp",
        slug: "acme-corp",
      },
    };

    mockClient.rpc = vi.fn(async (fnName: string, params: any) => {
      if (fnName === "get_invitation_by_token") {
        expect(params.invite_token).toBe("valid-token-123");
        return { data: mockInvite, error: null };
      }
      return { data: null, error: null };
    });

    const req = new Request("http://localhost:3000/api/invitations/valid-token-123");
    const res = await GET(req, { params: Promise.resolve({ token: "valid-token-123" }) });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.invitation).toEqual(mockInvite);
    expect(json.current_user).toEqual({
      id: "user-123",
      email: "colleague@example.com",
    });
    expect(json.is_already_member).toBe(false);

    const intentCookie = res.cookies.get(INVITATION_INTENT_COOKIE_NAME);
    expect(intentCookie).toBeDefined();
    expect(intentCookie?.value).toBe("valid-token-123");
    expect(intentCookie?.httpOnly).toBe(true);
    expect(intentCookie?.sameSite).toBe("lax");
    expect(intentCookie?.path).toBe("/");
    expect(intentCookie?.maxAge).toBe(7200);
  });

  it("returns 500 when admin client is unavailable for get_invitation_by_token", async () => {
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });
    testState.adminClient = null;
    testState.activeClient = null;

    const req = new Request("http://localhost:3000/api/invitations/valid-token-123");
    const res = await GET(req, { params: Promise.resolve({ token: "valid-token-123" }) });

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toContain("Failed to fetch invitation details");
  });

  it("uses admin client (not user SSR client) to invoke get_invitation_by_token and skips intent cookie when expired", async () => {
    const { mockClient } = setupMockAuth(null);
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });

    const ssrRpc = vi.fn();
    mockClient.rpc = ssrRpc;

    const expiredInvite = {
      id: "inv-exp",
      email: "colleague@example.com",
      role: "member",
      created_at: new Date(Date.now() - 86400000 * 10).toISOString(),
      expires_at: new Date(Date.now() - 86400000).toISOString(),
      is_expired: true,
      organization: {
        id: "org-123",
        name: "Acme Corp",
        slug: "acme-corp",
      },
    };

    const adminRpc = vi.fn(async () => ({ data: expiredInvite, error: null }));
    testState.adminClient = { rpc: adminRpc };

    const req = new Request("http://localhost:3000/api/invitations/exp-token");
    const res = await GET(req, { params: Promise.resolve({ token: " exp-token " }) });

    expect(res.status).toBe(200);
    expect(adminRpc).toHaveBeenCalledWith("get_invitation_by_token", {
      invite_token: "exp-token",
    });
    expect(ssrRpc).not.toHaveBeenCalled();
    expect(res.cookies.get(INVITATION_INTENT_COOKIE_NAME)).toBeUndefined();
  });

  it("detects when authenticated user is already a member of the organization", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-123",
      email: "colleague@example.com",
    });
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });

    const mockInvite = {
      id: "inv-1",
      email: "colleague@example.com",
      role: "member",
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 86400000).toISOString(),
      is_expired: false,
      organization: {
        id: "org-123",
        name: "Acme Corp",
        slug: "acme-corp",
      },
    };

    mockClient.rpc = vi.fn(async (fnName: string) => {
      if (fnName === "get_invitation_by_token") {
        return { data: mockInvite, error: null };
      }
      return { data: null, error: null };
    });

    mockClient.from = vi.fn((table: string) => {
      if (table === "organization_members") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({
            data: { id: "existing-member-id" },
            error: null,
          }),
        } as any;
      }
      return {} as any;
    });

    const req = new Request("http://localhost:3000/api/invitations/valid-token-123");
    const res = await GET(req, { params: Promise.resolve({ token: "valid-token-123" }) });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.is_already_member).toBe(true);
    expect(res.cookies.get(INVITATION_INTENT_COOKIE_NAME)).toBeUndefined();
  });

  it("prefers x-vercel-forwarded-for, then x-real-ip, then rightmost x-forwarded-for for rate limit IP", async () => {
    const { mockClient } = setupMockAuth(null);
    mockClient.rpc = vi.fn(async () => ({ data: null, error: null }));
    const rlSpy = vi
      .spyOn(rateLimitModule, "enforceRateLimit")
      .mockResolvedValue({ ok: true });

    await GET(
      new Request("http://localhost:3000/api/invitations/tok-1", {
        headers: {
          "x-vercel-forwarded-for": "198.51.100.10, 10.0.0.1",
          "x-real-ip": "198.51.100.20",
          "x-forwarded-for": "1.2.3.4, 198.51.100.30",
        },
      }),
      { params: Promise.resolve({ token: "tok-1" }) }
    );
    expect(rlSpy).toHaveBeenLastCalledWith("invitations.view", "ip:198.51.100.10");

    await GET(
      new Request("http://localhost:3000/api/invitations/tok-1", {
        headers: {
          "x-real-ip": "198.51.100.20",
          "x-forwarded-for": "1.2.3.4, 198.51.100.30",
        },
      }),
      { params: Promise.resolve({ token: "tok-1" }) }
    );
    expect(rlSpy).toHaveBeenLastCalledWith("invitations.view", "ip:198.51.100.20");

    await GET(
      new Request("http://localhost:3000/api/invitations/tok-1", {
        headers: {
          "x-forwarded-for": "1.2.3.4, 198.51.100.30",
        },
      }),
      { params: Promise.resolve({ token: "tok-1" }) }
    );
    expect(rlSpy).toHaveBeenLastCalledWith("invitations.view", "ip:198.51.100.30");
  });
});

describe("POST /api/invitations/[token]", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 unauthorized when user is not logged in", async () => {
    setupMockAuth(null);
    const req = new Request("http://localhost:3000/api/invitations/tok-1", {
      method: "POST",
    });
    const res = await POST(req, { params: Promise.resolve({ token: "tok-1" }) });

    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toContain("Please sign in");
  });

  it("returns 400 bad request when invitation has expired", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-123",
      email: "user@example.com",
    });
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });

    mockClient.rpc = vi.fn(async (fnName: string) => {
      if (fnName === "accept_organization_invitation") {
        return { data: null, error: { message: "Invitation has expired" } };
      }
      return { data: null, error: null };
    });

    const req = new Request("http://localhost:3000/api/invitations/tok-expired", {
      method: "POST",
    });
    const res = await POST(req, { params: Promise.resolve({ token: "tok-expired" }) });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("This invitation has expired");
  });

  it("rejects existing members without changing their active workspace or cached membership", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-123",
      email: "user@example.com",
    });
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });
    const invalidateSpy = vi.spyOn(cacheModule, "invalidateOrgMembers").mockResolvedValue();
    const mockCookieStore = {
      set: vi.fn(),
      get: vi.fn(),
      delete: vi.fn(),
      getAll: vi.fn(),
    };
    vi.mocked(cookies).mockResolvedValue(mockCookieStore as any);
    mockClient.rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "INVITATION_ALREADY_MEMBER" },
    });

    const res = await POST(
      new Request("http://localhost:3000/api/invitations/old-admin-token", { method: "POST" }),
      { params: Promise.resolve({ token: "old-admin-token" }) }
    );

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "You are already a member of this organization" });
    expect(mockCookieStore.set).not.toHaveBeenCalled();
    expect(mockCookieStore.delete).not.toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("returns 403 forbidden when user signs in with a mismatched email", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-123",
      email: "wrong@example.com",
    });
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });

    mockClient.rpc = vi.fn(async (fnName: string) => {
      if (fnName === "accept_organization_invitation") {
        return {
          data: null,
          error: {
            code: "42501",
            message: "This invitation was issued for a different email address",
          },
        };
      }
      return { data: null, error: null };
    });

    const req = new Request("http://localhost:3000/api/invitations/tok-mismatch", {
      method: "POST",
    });
    const res = await POST(req, { params: Promise.resolve({ token: "tok-mismatch" }) });

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe("This invitation was issued for a different email address");
    expect(json.error).not.toContain("right@example.com");
  });

  it("returns 403 forbidden when accept_organization_invitation rejects an unverified email", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-123",
      email: "unverified@example.com",
    });
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });

    mockClient.rpc = vi.fn(async (fnName: string) => {
      if (fnName === "accept_organization_invitation") {
        return {
          data: null,
          error: {
            code: "42501",
            message: "Email address must be verified before accepting an invitation",
          },
        };
      }
      return { data: null, error: null };
    });

    const req = new Request("http://localhost:3000/api/invitations/tok-unverified", {
      method: "POST",
    });
    const res = await POST(req, { params: Promise.resolve({ token: "tok-unverified" }) });

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("Email address must be verified before accepting an invitation");
  });

  it("successfully accepts invitation, sets active org cookie, and invalidates cache", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-123",
      email: "right@example.com",
    });
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });
    const invalidateSpy = vi.spyOn(cacheModule, "invalidateOrgMembers").mockResolvedValue();

    const mockCookieStore = {
      set: vi.fn(),
      get: vi.fn(),
      delete: vi.fn(),
      getAll: vi.fn(),
    };
    (cookies as any).mockResolvedValue(mockCookieStore);

    const mockAccepted = {
      status: "accepted",
      organization_id: "org-joined-123",
      role: "admin",
    };

    mockClient.rpc = vi.fn(async (fnName: string, params: any) => {
      if (fnName === "accept_organization_invitation") {
        expect(params.invite_token).toBe("valid-token");
        return { data: mockAccepted, error: null };
      }
      return { data: null, error: null };
    });

    const req = new Request("http://localhost:3000/api/invitations/valid-token", {
      method: "POST",
    });
    const res = await POST(req, { params: Promise.resolve({ token: "valid-token" }) });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.organization_id).toBe("org-joined-123");
    expect(json.role).toBe("admin");

    expect(mockCookieStore.set).toHaveBeenCalledWith(
      "saleschat_active_org_id",
      "org-joined-123",
      expect.objectContaining({ path: "/" })
    );
    expect(invalidateSpy).toHaveBeenCalledWith("org-joined-123", "user-123");
  });
});

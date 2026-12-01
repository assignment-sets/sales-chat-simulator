import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/account/delete/route";
import { setupMockAuth, mockCookieStore } from "../../utils/mock-supabase";
import * as adminSupabaseModule from "@/utils/supabase/admin";
import * as rateLimitModule from "@/lib/rate-limit";
import * as cacheModule from "@/lib/cache";
import { rateLimited } from "@/lib/api-response";
import { ACTIVE_ORG_COOKIE_NAME, INVITATION_INTENT_COOKIE_NAME } from "@/lib/tenant";

describe("POST /api/account/delete (GDPR Art. 17 Account Deletion)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  function attachAdminBanMock(
    mockClient: ReturnType<typeof setupMockAuth>["mockClient"],
    impl?: (id: string, attrs: any) => Promise<any>
  ) {
    (mockClient.auth.admin as any).updateUserById = vi.fn(
      impl || (async () => ({ data: { user: {} }, error: null }))
    );
    return (mockClient.auth.admin as any).updateUserById;
  }

  it("returns 401 unauthorized when there is no authenticated user", async () => {
    setupMockAuth(null);
    const req = new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 429 when rate limit policy account.delete.user is exceeded", async () => {
    setupMockAuth({ userId: "user-rate-limited" });

    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({
      ok: false,
      response: rateLimited(3600000, 5, 0),
    });

    const req = new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(429);
  });

  it("returns 400 bad request if confirmation string is not 'DELETE'", async () => {
    setupMockAuth({ userId: "user-1" });

    const req = new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "delete" }), // lowercase should fail
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Confirmation string 'DELETE' is required");
  });

  it("fails fast with 500 before any DB or cache operations when adminClient is unavailable", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-no-admin",
      email: "noadmin@saleschat.io",
    });

    vi.spyOn(adminSupabaseModule, "createAdminSupabaseClient").mockReturnValueOnce(
      null
    );
    const invalidateSpy = vi.spyOn(cacheModule, "invalidate").mockResolvedValue();
    const fromSpy = vi.spyOn(mockClient, "from");
    const rpcSpy = vi.spyOn(mockClient, "rpc");

    const req = new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(fromSpy).not.toHaveBeenCalled();
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("blocks deletion if user is the sole owner of an organization with other active members", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-sole-owner",
      email: "owner@saleschat.io",
      role: "owner",
      rpcHandlers: {
        preview_account_deletion: () => ({
          data: null,
          error: { message: "SOLE_OWNER_CONFLICT:Alpha Team" },
        }),
      },
    });
    const banSpy = attachAdminBanMock(mockClient);

    const invalidateSpy = vi.spyOn(cacheModule, "invalidate").mockResolvedValue();

    const req = new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe(
      "You are the sole owner of organization 'Alpha Team'. Please transfer ownership to another team member or remove all members before deleting your account."
    );
    expect(banSpy).not.toHaveBeenCalled();
    expect(mockClient.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("blocks account deletion while its sole workspace has unresolved billing", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-with-billing",
      rpcHandlers: {
        preview_account_deletion: () => ({
          data: null,
          error: { message: "WorkspaceBillingConflict:Solo Workspace" },
        }),
      },
    });
    const banSpy = attachAdminBanMock(mockClient);

    const response = await POST(new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    }));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining("Solo Workspace") });
    expect(mockClient.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(banSpy).not.toHaveBeenCalled();
  });

  it("fails safely when the account deletion preview migration is missing", async () => {
    const { mockClient } = setupMockAuth({ userId: "user-before-migration" });
    const banSpy = attachAdminBanMock(mockClient);

    const response = await POST(new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    }));

    expect(response.status).toBe(500);
    expect(mockClient.rpc).toHaveBeenCalledWith("preview_account_deletion", {
      target_user_id: "user-before-migration",
    });
    expect(mockClient.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(banSpy).not.toHaveBeenCalled();
  });

  it("retries transient deleteUser failures up to 3 attempts and succeeds", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-retry-success",
      email: "retry@saleschat.io",
      rpcHandlers: {
        preview_account_deletion: () => ({
          data: { all_org_ids: [], sole_org_ids: [], user_chats: [] },
          error: null,
        }),
      },
    });
    attachAdminBanMock(mockClient);
    mockClient.auth.admin.deleteUser = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: "Transient 502" } })
      .mockResolvedValueOnce({ data: null, error: { message: "Transient 503" } })
      .mockResolvedValueOnce({ data: {}, error: null });

    const req = new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockClient.auth.admin.deleteUser).toHaveBeenCalledTimes(3);
  });

  it("returns 500 if deleteUser fails across all 3 attempts", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-retry-exhausted",
      email: "exhausted@saleschat.io",
      rpcHandlers: {
        preview_account_deletion: () => ({
          data: { all_org_ids: [], sole_org_ids: [], user_chats: [] },
          error: null,
        }),
      },
    });
    const banSpy = attachAdminBanMock(mockClient);
    const invalidateSpy = vi.spyOn(cacheModule, "invalidate").mockResolvedValue();
    mockClient.auth.admin.deleteUser = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: "Persistent GoTrue failure" } });

    const req = new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(mockClient.auth.admin.deleteUser).toHaveBeenCalledTimes(3);
    expect(banSpy).not.toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("previews deletion, deletes the auth user transactionally, invalidates cache, and clears cookies", async () => {
    let rpcParams: any = null;
    const callOrder: string[] = [];
    const { mockClient } = setupMockAuth({
      userId: "user-delete-success",
      email: "delete-me@saleschat.io",
      rpcHandlers: {
        preview_account_deletion: (params) => {
          callOrder.push("preview_account_deletion");
          rpcParams = params;
          return {
            data: {
              all_org_ids: ["org-solo", "org-team"],
              sole_org_ids: ["org-solo"],
              user_chats: [
                { id: "chat-solo-1", organization_id: "org-solo" },
                { id: "chat-team-1", organization_id: "org-team" },
              ],
            },
            error: null,
          };
        },
      },
    });
    const banSpy = attachAdminBanMock(mockClient, async () => {
      callOrder.push("updateUserById");
      return { data: { user: {} }, error: null };
    });
    mockClient.auth.admin.deleteUser = vi.fn(async () => {
      callOrder.push("deleteUser");
      return { data: {}, error: null };
    });

    const invalidateSpy = vi.spyOn(cacheModule, "invalidate").mockResolvedValue();

    const req = new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);

    expect(callOrder).toEqual(["preview_account_deletion", "deleteUser"]);
    expect(banSpy).not.toHaveBeenCalled();
    expect(rpcParams).toEqual({ target_user_id: "user-delete-success" });

    // 3. Verify admin deleteUser called
    expect(mockClient.auth.admin.deleteUser).toHaveBeenCalledWith(
      "user-delete-success"
    );

    // 4. Verify session was signed out and both cookies cleared
    expect(mockClient.auth.signOut).toHaveBeenCalled();
    expect(mockCookieStore.delete).toHaveBeenCalledWith(ACTIVE_ORG_COOKIE_NAME);
    expect(mockCookieStore.delete).toHaveBeenCalledWith(INVITATION_INTENT_COOKIE_NAME);

    // 5. Verify cache invalidation occurred with appropriate keys
    expect(invalidateSpy).toHaveBeenCalled();
    const invalidatedKeys = invalidateSpy.mock.calls[0];
    expect(invalidatedKeys).toEqual(
      expect.arrayContaining([
        expect.stringContaining("org-solo"),
        expect.stringContaining("org-team"),
        expect.stringContaining("chat-solo-1"),
        expect.stringContaining("chat-team-1"),
      ])
    );
  });
});

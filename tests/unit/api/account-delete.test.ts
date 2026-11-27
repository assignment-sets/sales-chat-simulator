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
        prepare_account_deletion: () => ({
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
    expect(banSpy).toHaveBeenNthCalledWith(1, "user-sole-owner", {
      ban_duration: "876000h",
    });
    expect(banSpy).toHaveBeenNthCalledWith(2, "user-sole-owner", {
      ban_duration: "none",
    });
    expect(mockClient.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("aborts with 500 before prepare_account_deletion RPC if banning the user fails", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-ban-fails",
      email: "banfail@saleschat.io",
    });
    const banSpy = attachAdminBanMock(mockClient, async () => ({
      data: null,
      error: { message: "GoTrue ban failure" },
    }));
    const rpcSpy = vi.spyOn(mockClient, "rpc");

    const req = new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(banSpy).toHaveBeenCalledWith("user-ban-fails", {
      ban_duration: "876000h",
    });
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(mockClient.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("retries transient deleteUser failures up to 3 attempts and succeeds", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-retry-success",
      email: "retry@saleschat.io",
      rpcHandlers: {
        prepare_account_deletion: () => ({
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
        prepare_account_deletion: () => ({
          data: { all_org_ids: [], sole_org_ids: [], user_chats: [] },
          error: null,
        }),
      },
    });
    attachAdminBanMock(mockClient);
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
  });

  it("bans user first, atomically prepares deletion via RPC, deletes auth user, invalidates cache, and clears cookies", async () => {
    let rpcParams: any = null;
    const callOrder: string[] = [];
    const { mockClient } = setupMockAuth({
      userId: "user-delete-success",
      email: "delete-me@saleschat.io",
      rpcHandlers: {
        prepare_account_deletion: (params) => {
          callOrder.push("prepare_account_deletion");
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

    // 1. Verify ban happened before prepare_account_deletion, and deleteUser happened after
    expect(callOrder).toEqual([
      "updateUserById",
      "prepare_account_deletion",
      "deleteUser",
    ]);
    expect(banSpy).toHaveBeenCalledWith("user-delete-success", {
      ban_duration: "876000h",
    });

    // 2. Verify atomic RPC was called with user id and email
    expect(rpcParams).toEqual({
      target_user_id: "user-delete-success",
      target_email: "delete-me@saleschat.io",
    });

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

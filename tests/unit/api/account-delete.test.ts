import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/account/delete/route";
import { setupMockAuth, mockCookieStore } from "../../utils/mock-supabase";
import * as adminSupabaseModule from "@/utils/supabase/admin";
import * as rateLimitModule from "@/lib/rate-limit";
import * as cacheModule from "@/lib/cache";
import { rateLimited } from "@/lib/api-response";
import { ACTIVE_ORG_COOKIE_NAME } from "@/lib/tenant";

describe("POST /api/account/delete (GDPR Art. 17 Account Deletion)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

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
    expect(mockClient.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("atomically prepares deletion via RPC, deletes auth user, invalidates cache, and clears ACTIVE_ORG_COOKIE_NAME", async () => {
    let rpcParams: any = null;
    const { mockClient } = setupMockAuth({
      userId: "user-delete-success",
      email: "delete-me@saleschat.io",
      rpcHandlers: {
        prepare_account_deletion: (params) => {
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

    const invalidateSpy = vi.spyOn(cacheModule, "invalidate").mockResolvedValue();

    const req = new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);

    // 1. Verify atomic RPC was called with user id and email
    expect(rpcParams).toEqual({
      target_user_id: "user-delete-success",
      target_email: "delete-me@saleschat.io",
    });

    // 2. Verify admin deleteUser called
    expect(mockClient.auth.admin.deleteUser).toHaveBeenCalledWith(
      "user-delete-success"
    );

    // 3. Verify session was signed out and ACTIVE_ORG_COOKIE_NAME cleared
    expect(mockClient.auth.signOut).toHaveBeenCalled();
    expect(mockCookieStore.delete).toHaveBeenCalledWith(ACTIVE_ORG_COOKIE_NAME);

    // 4. Verify cache invalidation occurred with appropriate keys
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

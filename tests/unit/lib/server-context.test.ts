import { describe, expect, it, vi } from "vitest";
import { getRequestOrgContext, getRequestSession } from "@/lib/server-context";
import { getActiveOrganization } from "@/lib/tenant";
import { setupMockAuth, testState } from "../../utils/mock-supabase";

describe("lib/server-context", () => {
  it("returns { user: null, activeContext: null } and does not call getActiveOrganization when unauthenticated", async () => {
    const { mockClient } = setupMockAuth(null);

    const result = await getRequestOrgContext();

    expect(result.supabase).toBe(mockClient);
    expect(result.user).toBeNull();
    expect(result.userName).toBeUndefined();
    expect(result.authError).toBeTruthy();
    expect(result.activeContext).toBeNull();
    expect(getActiveOrganization).not.toHaveBeenCalled();
  });

  it("treats authError as unauthenticated even if user object is present", async () => {
    const { mockClient } = setupMockAuth({ userId: "user-err" });
    mockClient.auth.getUser.mockResolvedValueOnce({
      data: {
        user: {
          id: "user-err",
          email: "err@saleschat.io",
          user_metadata: { full_name: "Err User" },
        },
      },
      error: { message: "JWT expired" },
    });

    const result = await getRequestOrgContext();

    expect(result.user).toBeNull();
    expect(result.userName).toBeUndefined();
    expect(result.authError).toEqual({ message: "JWT expired" });
    expect(result.activeContext).toBeNull();
    expect(getActiveOrganization).not.toHaveBeenCalled();
  });

  it("resolves user, userName (full_name -> name -> undefined), and activeContext for authenticated requests", async () => {
    // 1. full_name takes precedence over name
    const { mockClient: clientFull, activeContext: ctxFull } = setupMockAuth({
      userId: "user-1",
      email: "full@saleschat.io",
      orgId: "org-1",
    });
    clientFull.auth.getUser.mockResolvedValueOnce({
      data: {
        user: {
          id: "user-1",
          email: "full@saleschat.io",
          user_metadata: { full_name: "Ada Lovelace", name: "Ada" } as Record<string, unknown>,
        },
      },
      error: null,
    } as never);

    const resFull = await getRequestOrgContext();
    expect(resFull.supabase).toBe(clientFull);
    expect(resFull.user?.id).toBe("user-1");
    expect(resFull.userName).toBe("Ada Lovelace");
    expect(resFull.authError).toBeNull();
    expect(resFull.activeContext).toBe(ctxFull);
    expect(getActiveOrganization).toHaveBeenCalledWith(
      clientFull,
      "user-1",
      "full@saleschat.io",
      "Ada Lovelace"
    );

    // 2. Falls back to name when full_name is missing
    vi.mocked(getActiveOrganization).mockClear();
    const { mockClient: clientName, activeContext: ctxName } = setupMockAuth({
      userId: "user-2",
      email: "name@saleschat.io",
      orgId: "org-2",
    });
    clientName.auth.getUser.mockResolvedValueOnce({
      data: {
        user: {
          id: "user-2",
          email: "name@saleschat.io",
          user_metadata: { name: "Grace Hopper" } as Record<string, unknown>,
        },
      },
      error: null,
    } as never);

    const resName = await getRequestOrgContext();
    expect(resName.user?.id).toBe("user-2");
    expect(resName.userName).toBe("Grace Hopper");
    expect(resName.activeContext).toBe(ctxName);
    expect(getActiveOrganization).toHaveBeenCalledWith(
      clientName,
      "user-2",
      "name@saleschat.io",
      "Grace Hopper"
    );

    // 3. Falls back to undefined when neither full_name nor name is set
    vi.mocked(getActiveOrganization).mockClear();
    const { mockClient: clientNone, activeContext: ctxNone } = setupMockAuth({
      userId: "user-3",
      email: "anon@saleschat.io",
      orgId: "org-3",
    });
    clientNone.auth.getUser.mockResolvedValueOnce({
      data: {
        user: {
          id: "user-3",
          email: "anon@saleschat.io",
          user_metadata: {} as Record<string, unknown>,
        },
      },
      error: null,
    } as never);

    const resNone = await getRequestOrgContext();
    expect(resNone.user?.id).toBe("user-3");
    expect(resNone.userName).toBeUndefined();
    expect(resNone.activeContext).toBe(ctxNone);
    expect(getActiveOrganization).toHaveBeenCalledWith(
      clientNone,
      "user-3",
      "anon@saleschat.io",
      undefined
    );
  });

  describe("sequential test isolation without stale state leakage", () => {
    it("resolves tenant A in test 1", async () => {
      setupMockAuth({
        userId: "user-alpha",
        email: "alpha@saleschat.io",
        orgId: "org-alpha",
        orgName: "Alpha Corp",
        role: "owner",
      });

      const session = await getRequestSession();
      const ctx = await getRequestOrgContext();

      expect(session.user?.id).toBe("user-alpha");
      expect(ctx.user?.id).toBe("user-alpha");
      expect(ctx.activeContext?.organization.id).toBe("org-alpha");
      expect(ctx.activeContext?.organization.name).toBe("Alpha Corp");
    });

    it("resolves tenant B in test 2 without leaking tenant A", async () => {
      setupMockAuth({
        userId: "user-beta",
        email: "beta@saleschat.io",
        orgId: "org-beta",
        orgName: "Beta LLC",
        role: "member",
      });

      const session = await getRequestSession();
      const ctx = await getRequestOrgContext();

      expect(session.user?.id).toBe("user-beta");
      expect(ctx.user?.id).toBe("user-beta");
      expect(ctx.activeContext?.organization.id).toBe("org-beta");
      expect(ctx.activeContext?.organization.name).toBe("Beta LLC");
      expect(ctx.activeContext?.role).toBe("member");
    });

    it("resolves unauthenticated in test 3 without leaking tenant B", async () => {
      setupMockAuth(null);
      expect(testState.activeContext).toBeNull();

      const ctx = await getRequestOrgContext();

      expect(ctx.user).toBeNull();
      expect(ctx.activeContext).toBeNull();
      expect(getActiveOrganization).not.toHaveBeenCalled();
    });
  });
});

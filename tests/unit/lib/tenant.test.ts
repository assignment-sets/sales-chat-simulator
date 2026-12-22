import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  ACTIVE_ORG_COOKIE_NAME,
  getUserOrganizations,
  resolveExplicitOrganization,
} from "@/lib/tenant";
import { createMockQueryBuilder, createMockSupabaseClient, mockCookieStore } from "../../utils/mock-supabase";

const ORG_1 = "11111111-1111-4111-8111-111111111111";
const ORG_2 = "22222222-2222-4222-8222-222222222222";
const ORG_3 = "33333333-3333-4333-8333-333333333333";

function makeMembershipRow(overrides: {
  id?: string;
  orgId: string;
  name?: string;
  role?: "owner" | "admin" | "member";
  planTier?: string;
  subId?: string | null;
}) {
  return {
    id: overrides.id ?? `mem-${overrides.orgId}`,
    organization_id: overrides.orgId,
    user_id: "user-1",
    role: overrides.role ?? "member",
    created_at: "2026-05-01T00:00:00Z",
    organization: {
      id: overrides.orgId,
      name: overrides.name ?? "Workspace",
      slug: "workspace",
      plan_tier: overrides.planTier ?? "starter",
      dodo_customer_id: null,
      dodo_subscription_id: overrides.subId ?? null,
      created_at: "2026-05-01T00:00:00Z",
      updated_at: "2026-05-01T00:00:00Z",
    },
  };
}

describe("lib/tenant.ts", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockCookieStore.get.mockReset();
  });

  describe("getUserOrganizations", () => {
    it("resolves effective paid tiers via get_my_org_entitlements RPC without querying dodo_subscriptions", async () => {
      const client = createMockSupabaseClient({
        tables: {
          organization_members: [
            makeMembershipRow({
              orgId: ORG_1,
              role: "member",
              planTier: "scale",
              subId: "sub_scale_1",
            }),
            makeMembershipRow({
              orgId: ORG_2,
              role: "owner",
              planTier: "starter",
              subId: null,
            }),
          ],
        },
        rpcHandlers: {
          get_my_org_entitlements: () => ({
            data: [{ organization_id: ORG_1, effective_plan_tier: "team" }],
            error: null,
          }),
        },
      });

      const memberships = await getUserOrganizations(client as any, "user-1");

      expect(memberships).toHaveLength(2);
      expect(memberships?.[0].organization.plan_tier).toBe("team");
      expect(memberships?.[1].organization.plan_tier).toBe("starter");
      expect(client.rpc).toHaveBeenCalledWith("get_my_org_entitlements");
      expect(
        client.from.mock.calls.some(([table]) => table === "dodo_subscriptions")
      ).toBe(false);
    });

    it("fails closed to 'starter' when get_my_org_entitlements errors or omits a paid workspace", async () => {
      const errorClient = createMockSupabaseClient({
        tables: {
          organization_members: [
            makeMembershipRow({
              orgId: ORG_1,
              role: "member",
              planTier: "scale",
              subId: "sub_scale_1",
            }),
          ],
        },
        rpcHandlers: {
          get_my_org_entitlements: () => ({
            data: null,
            error: { message: "permission denied" },
          }),
        },
      });

      const errorOrgs = await getUserOrganizations(errorClient as any, "user-1");
      expect(errorOrgs?.[0].organization.plan_tier).toBe("starter");

      const omittedClient = createMockSupabaseClient({
        tables: {
          organization_members: [
            makeMembershipRow({
              orgId: ORG_1,
              role: "member",
              planTier: "team",
              subId: "sub_team_1",
            }),
          ],
        },
        rpcHandlers: {
          get_my_org_entitlements: () => ({
            data: [{ organization_id: ORG_2, effective_plan_tier: "scale" }],
            error: null,
          }),
        },
      });

      const omittedOrgs = await getUserOrganizations(omittedClient as any, "user-1");
      expect(omittedOrgs?.[0].organization.plan_tier).toBe("starter");
    });
  });

  it("does not provision a workspace when the membership lookup fails", async () => {
    const { getActiveOrganization } = await vi.importActual<typeof import("@/lib/tenant")>("@/lib/tenant");
    const client = createMockSupabaseClient();
    client.from.mockReturnValueOnce(createMockQueryBuilder(null, { message: "Database unavailable" }));

    await expect(getActiveOrganization(client as any, "user-1")).resolves.toBeNull();
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("uses a workspace provisioned by a concurrent first request", async () => {
    const { getActiveOrganization } = await vi.importActual<typeof import("@/lib/tenant")>("@/lib/tenant");
    const client = createMockSupabaseClient({
      tables: { organization_members: [makeMembershipRow({ orgId: ORG_1, role: "owner" })] },
      rpcHandlers: { ensure_default_organization: () => ({ data: false, error: null }) },
    });
    client.from.mockReturnValueOnce(createMockQueryBuilder([]));

    const context = await getActiveOrganization(client as any, "user-1", "rep@example.test");

    expect(client.rpc).toHaveBeenCalledWith("ensure_default_organization", { org_name: "Rep's Workspace" });
    expect(context?.organization.id).toBe(ORG_1);
  });

  it("retries once and resolves when post-provision lookup temporarily returns empty", async () => {
    vi.useFakeTimers();
    try {
      const { getActiveOrganization } = await vi.importActual<typeof import("@/lib/tenant")>("@/lib/tenant");
      const client = createMockSupabaseClient({
        tables: { organization_members: [makeMembershipRow({ orgId: ORG_1, role: "owner" })] },
        rpcHandlers: { ensure_default_organization: () => ({ data: true, error: null }) },
      });
      client.from
        .mockReturnValueOnce(createMockQueryBuilder([]))
        .mockReturnValueOnce(createMockQueryBuilder([]));

      const promise = getActiveOrganization(client as any, "user-1", "rep@example.test");
      await vi.advanceTimersByTimeAsync(150);
      const context = await promise;

      expect(client.rpc).toHaveBeenCalledWith("ensure_default_organization", { org_name: "Rep's Workspace" });
      expect(client.from).toHaveBeenCalledTimes(3);
      expect(context?.organization.id).toBe(ORG_1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("logs stage details when provisioning RPC or post-provision fetch fails", async () => {
    vi.useFakeTimers();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { getActiveOrganization } = await vi.importActual<typeof import("@/lib/tenant")>("@/lib/tenant");

      const rpcFailClient = createMockSupabaseClient({
        rpcHandlers: {
          ensure_default_organization: () => ({ data: null, error: { code: "P0001", message: "boom" } }),
        },
      });
      rpcFailClient.from.mockReturnValueOnce(createMockQueryBuilder([]));
      await expect(getActiveOrganization(rpcFailClient as any, "user-1")).resolves.toBeNull();
      expect(errorSpy).toHaveBeenCalledWith(
        "Failed to provision default organization",
        expect.objectContaining({ stage: "provision_rpc", userId: "user-1", code: "P0001" })
      );

      errorSpy.mockClear();
      const emptyPostClient = createMockSupabaseClient({
        tables: { organization_members: [] },
        rpcHandlers: { ensure_default_organization: () => ({ data: true, error: null }) },
      });
      const promise = getActiveOrganization(emptyPostClient as any, "user-2");
      await vi.advanceTimersByTimeAsync(150);
      await expect(promise).resolves.toBeNull();
      expect(errorSpy).toHaveBeenCalledWith(
        "Active workspace resolution failed",
        expect.objectContaining({ stage: "post_provision_fetch", userId: "user-2", result: "empty" })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  describe("resolveExplicitOrganization", () => {
    it("returns 400 when organization_id is missing, empty, or not a valid UUID", async () => {
      const client = createMockSupabaseClient();

      for (const badId of [undefined, null, "", "   ", "org-1", 123]) {
        const res = await resolveExplicitOrganization(client as any, "user-1", badId);
        expect(res).toEqual({
          ok: false,
          status: 400,
          error: "organization_id is required",
        });
      }
      expect(client.from).not.toHaveBeenCalled();
    });

    it("returns 403 without falling back to another org when membership is missing or revoked", async () => {
      const client = createMockSupabaseClient({
        tables: {
          organization_members: [
            makeMembershipRow({ orgId: ORG_1, role: "owner", name: "Primary" }),
          ],
        },
      });

      const res = await resolveExplicitOrganization(client as any, "user-1", ORG_3);
      expect(res).toEqual({
        ok: false,
        status: 403,
        error: "You no longer have access to the selected workspace. Please refresh.",
      });
    });

    it("returns 409 when active workspace cookie differs from requested organization_id", async () => {
      const client = createMockSupabaseClient({
        tables: {
          organization_members: [
            makeMembershipRow({ orgId: ORG_1, role: "owner", name: "Org One" }),
            makeMembershipRow({ orgId: ORG_2, role: "admin", name: "Org Two" }),
          ],
        },
      });

      mockCookieStore.get.mockImplementation((name: string) =>
        name === ACTIVE_ORG_COOKIE_NAME ? { value: ORG_2 } : undefined
      );

      const res = await resolveExplicitOrganization(client as any, "user-1", ORG_1);
      expect(res).toEqual({
        ok: false,
        status: 409,
        error: "Active workspace changed in another tab. Please refresh and try again.",
      });
    });

    it("returns ok: true when requested organization_id matches membership and cookie", async () => {
      const client = createMockSupabaseClient({
        tables: {
          organization_members: [
            makeMembershipRow({ orgId: ORG_1, role: "owner", name: "Org One" }),
            makeMembershipRow({ orgId: ORG_2, role: "admin", name: "Org Two" }),
          ],
        },
      });

      mockCookieStore.get.mockImplementation((name: string) =>
        name === ACTIVE_ORG_COOKIE_NAME ? { value: ORG_2 } : undefined
      );

      const res = await resolveExplicitOrganization(client as any, "user-1", ORG_2);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.organization.id).toBe(ORG_2);
        expect(res.role).toBe("admin");
        expect(res.allOrganizations).toHaveLength(2);
      }
    });
  });
});

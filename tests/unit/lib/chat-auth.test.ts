import { describe, it, expect } from "vitest";
import { validateChatAccess } from "@/lib/chat-auth";
import { createMockSupabaseClient } from "../../utils/mock-supabase";

describe("chat-auth.ts (Multi-Tenant Simulation Access Control)", () => {
  it("returns 404 notFound when the chat does not exist", async () => {
    const client = createMockSupabaseClient({
      tables: {
        chats: [],
      },
    });

    const result = await validateChatAccess(client as any, "missing-chat", "user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(404);
      const json = await result.response.json();
      expect(json.error).toContain("Chat not found");
    }
  });

  it("returns 404 notFound when user is not a member of the chat's organization", async () => {
    const client = createMockSupabaseClient({
      tables: {
        chats: [
          {
            id: "chat-1",
            organization_id: "org-foreign",
            user_id: "user-9",
            product_name: "Cold Email Tool",
            product_description: "B2B SaaS",
          },
        ],
        organization_members: [], // no membership in org-foreign
      },
    });

    const result = await validateChatAccess(client as any, "chat-1", "user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(404);
    }
  });

  it("returns 404 notFound when user is a 'member' but chat belongs to another user in the org", async () => {
    const client = createMockSupabaseClient({
      tables: {
        chats: [
          {
            id: "chat-1",
            organization_id: "org-1",
            user_id: "peer-user-2",
            product_name: "Cold Email Tool",
            product_description: "B2B SaaS",
          },
        ],
        organization_members: [{ organization_id: "org-1", user_id: "user-1", role: "member" }],
      },
    });

    const result = await validateChatAccess(client as any, "chat-1", "user-1");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(404);
    }
  });

  it("allows access (ok: true) when user is a 'member' and owns the simulation", async () => {
    const chatRecord = {
      id: "chat-1",
      organization_id: "org-1",
      user_id: "user-1",
      product_name: "Cold Email Tool",
      product_description: "B2B SaaS",
    };

    const client = createMockSupabaseClient({
      tables: {
        chats: [chatRecord],
        organization_members: [{ organization_id: "org-1", user_id: "user-1", role: "member" }],
      },
    });

    const result = await validateChatAccess(client as any, "chat-1", "user-1");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.chat.id).toBe("chat-1");
      expect(result.role).toBe("member");
    }
  });

  it("allows access (ok: true) when caller is an 'admin' or 'owner' even if another user created it", async () => {
    const chatRecord = {
      id: "chat-1",
      organization_id: "org-1",
      user_id: "junior-rep-5",
      product_name: "Enterprise ERP",
      product_description: "Heavy B2B",
    };

    const client = createMockSupabaseClient({
      tables: {
        chats: [chatRecord],
        organizations: [{ id: "org-1", plan_tier: "team" }],
        organization_members: [{ organization_id: "org-1", user_id: "manager-admin", role: "admin" }],
      },
    });

    const result = await validateChatAccess(client as any, "chat-1", "manager-admin");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.chat.id).toBe("chat-1");
      expect(result.role).toBe("admin");
    }
  });
  it.each(["starter", "solo", "unknown", null])("denies non-entitled %s access to a null-author chat", async (planTier) => {
    const client = createMockSupabaseClient({ tables: {
      chats: [{ id: "chat-1", organization_id: "org-1", user_id: null }],
      organization_members: [{ role: "admin" }],
      organizations: [{ id: "org-1", plan_tier: planTier }],
    } });
    const result = await validateChatAccess(client as any, "chat-1", "manager");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(404);
  });

  it("retains legacy pro entitlement normalization", async () => {
    const client = createMockSupabaseClient({ tables: {
      chats: [{ id: "chat-1", organization_id: "org-1", user_id: "rep" }],
      organization_members: [{ role: "admin" }],
      organizations: [{ id: "org-1", plan_tier: "pro" }],
    } });
    expect((await validateChatAccess(client as any, "chat-1", "manager")).ok).toBe(true);
  });

  it("denies access when chat belongs to a different organization than expectedOrgId", async () => {
    const client = createMockSupabaseClient({
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "user-1" }],
        organization_members: [{ organization_id: "org-1", user_id: "user-1", role: "member" }],
      },
    });

    const result = await validateChatAccess(client as any, "chat-1", "user-1", {
      expectedOrgId: "org-2",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(404);
    }
  });

  it("denies access when expectedOrgId is set and chat has null organization_id", async () => {
    const client = createMockSupabaseClient({
      tables: {
        chats: [{ id: "chat-legacy", organization_id: null, user_id: "user-1" }],
      },
    });

    const result = await validateChatAccess(client as any, "chat-legacy", "user-1", {
      expectedOrgId: "org-1",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(404);
    }
  });

  it("allows access when expectedOrgId matches chat organization_id", async () => {
    const client = createMockSupabaseClient({
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "user-1" }],
        organization_members: [{ organization_id: "org-1", user_id: "user-1", role: "member" }],
      },
    });

    const result = await validateChatAccess(client as any, "chat-1", "user-1", {
      expectedOrgId: "org-1",
    });
    expect(result.ok).toBe(true);
    expect(client.from.mock.calls.some(([table]) => table === "organization_members")).toBe(true);
  });

  it("skips organization_members query when verifiedMembership matches chat.organization_id", async () => {
    const client = createMockSupabaseClient({
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "user-1" }],
        organization_members: [],
      },
    });

    const result = await validateChatAccess(client as any, "chat-1", "user-1", {
      expectedOrgId: "org-1",
      verifiedMembership: { orgId: "org-1", role: "member" },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.role).toBe("member");
    }
    expect(client.from.mock.calls.some(([table]) => table === "organization_members")).toBe(false);
  });

  it("enforces authorOnly and role/entitlement checks when verifiedMembership matches", async () => {
    const memberClient = createMockSupabaseClient({
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "peer-user" }],
      },
    });
    const memberResult = await validateChatAccess(memberClient as any, "chat-1", "user-1", {
      verifiedMembership: { orgId: "org-1", role: "member" },
    });
    expect(memberResult.ok).toBe(false);
    if (!memberResult.ok) expect(memberResult.response.status).toBe(404);
    expect(memberClient.from.mock.calls.some(([table]) => table === "organization_members")).toBe(false);

    const authorOnlyClient = createMockSupabaseClient({
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "peer-user" }],
        organizations: [{ id: "org-1", plan_tier: "team" }],
      },
    });
    const authorOnlyResult = await validateChatAccess(authorOnlyClient as any, "chat-1", "admin-1", {
      authorOnly: true,
      verifiedMembership: { orgId: "org-1", role: "admin" },
    });
    expect(authorOnlyResult.ok).toBe(false);
    if (!authorOnlyResult.ok) expect(authorOnlyResult.response.status).toBe(404);
    expect(authorOnlyClient.from.mock.calls.some(([table]) => table === "organization_members")).toBe(false);

    const starterAdminClient = createMockSupabaseClient({
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "peer-user" }],
        organizations: [{ id: "org-1", plan_tier: "starter" }],
      },
    });
    const starterAdminResult = await validateChatAccess(starterAdminClient as any, "chat-1", "admin-1", {
      verifiedMembership: { orgId: "org-1", role: "admin" },
    });
    expect(starterAdminResult.ok).toBe(false);
    if (!starterAdminResult.ok) expect(starterAdminResult.response.status).toBe(404);
    expect(starterAdminClient.from.mock.calls.some(([table]) => table === "organization_members")).toBe(false);

    const teamAdminClient = createMockSupabaseClient({
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "peer-user" }],
        organizations: [{ id: "org-1", plan_tier: "team" }],
      },
    });
    const teamAdminResult = await validateChatAccess(teamAdminClient as any, "chat-1", "admin-1", {
      verifiedMembership: { orgId: "org-1", role: "admin" },
    });
    expect(teamAdminResult.ok).toBe(true);
    if (teamAdminResult.ok) expect(teamAdminResult.role).toBe("admin");
    expect(teamAdminClient.from.mock.calls.some(([table]) => table === "organization_members")).toBe(false);
  });

  it("queries organization_members when verifiedMembership has a different orgId", async () => {
    const deniedClient = createMockSupabaseClient({
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "peer-user" }],
        organization_members: [],
      },
    });
    const deniedResult = await validateChatAccess(deniedClient as any, "chat-1", "user-1", {
      verifiedMembership: { orgId: "org-2", role: "owner" },
    });
    expect(deniedResult.ok).toBe(false);
    if (!deniedResult.ok) expect(deniedResult.response.status).toBe(404);
    expect(deniedClient.from.mock.calls.some(([table]) => table === "organization_members")).toBe(true);

    const memberClient = createMockSupabaseClient({
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "user-1" }],
        organization_members: [{ organization_id: "org-1", user_id: "user-1", role: "member" }],
      },
    });
    const memberResult = await validateChatAccess(memberClient as any, "chat-1", "user-1", {
      verifiedMembership: { orgId: "org-2", role: "owner" },
    });
    expect(memberResult.ok).toBe(true);
    if (memberResult.ok) expect(memberResult.role).toBe("member");
    expect(memberClient.from.mock.calls.some(([table]) => table === "organization_members")).toBe(true);
  });

});

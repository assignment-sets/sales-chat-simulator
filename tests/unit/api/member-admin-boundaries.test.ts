import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST, DELETE } from "@/app/api/organizations/[id]/members/route";
import { POST as resend } from "@/app/api/organizations/[id]/invitations/[inviteId]/resend/route";
import { setupMockAuth } from "../../utils/mock-supabase";

const context = { params: Promise.resolve({ id: "org-1" }) };
describe("owner-only admin management", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("denies admin invitations before quota checks or RPC execution", async () => {
    const { mockClient } = setupMockAuth({ role: "admin", orgId: "org-1" });
    const response = await POST(new Request("http://localhost/api/organizations/org-1/members", {
      method: "POST", body: JSON.stringify({ email: "new@example.test", role: "admin" }),
    }), context);
    expect(response.status).toBe(403);
    expect(mockClient.rpc).not.toHaveBeenCalled();
    expect(mockClient.from).not.toHaveBeenCalled();
  });

  it("maps forbidden RPC target changes to a sanitized 403", async () => {
    setupMockAuth({ role: "admin", orgId: "org-1", planTier: "team",
      rpcHandlers: { invite_or_add_org_member: () => ({ error: { code: "42501", message: "Sensitive target details" } }) },
    });
    const response = await POST(new Request("http://localhost/api/organizations/org-1/members", {
      method: "POST", body: JSON.stringify({ email: "peer@example.test", role: "member" }),
    }), context);
    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).not.toContain("Sensitive target details");
  });

  it("denies removing a peer admin", async () => {
    const { mockClient } = setupMockAuth({ userId: "caller", role: "admin", orgId: "org-1",
      tables: { organization_members: [{ id: "peer", user_id: "other", role: "admin" }] },
    });
    const response = await DELETE(new Request("http://localhost/api/organizations/org-1/members?memberId=peer", { method: "DELETE" }), context);
    expect(response.status).toBe(403);
    expect(mockClient.from).toHaveBeenCalledTimes(1);
  });

  it("preserves admin self-leaving", async () => {
    setupMockAuth({ userId: "caller", role: "admin", orgId: "org-1",
      tables: { organization_members: [{ id: "self", user_id: "caller", role: "admin" }] },
    });
    const response = await DELETE(new Request("http://localhost/api/organizations/org-1/members?memberId=self", { method: "DELETE" }), context);
    expect(response.status).toBe(200);
  });

  it("denies revoking an owner-issued admin invitation", async () => {
    setupMockAuth({ role: "admin", orgId: "org-1",
      tables: { organization_invitations: [{ id: "inv-1", role: "admin" }] },
    });
    const response = await DELETE(new Request("http://localhost/api/organizations/org-1/members?inviteId=inv-1", { method: "DELETE" }), context);
    expect(response.status).toBe(403);
  });

  it("maps forbidden invitation resends to 403", async () => {
    setupMockAuth({ role: "admin", orgId: "org-1",
      rpcHandlers: { resend_organization_invitation: () => ({ error: { code: "42501", message: "Private details" } }) },
    });
    const response = await resend(new Request("http://localhost/api/organizations/org-1/invitations/inv-1/resend", { method: "POST" }), {
      params: Promise.resolve({ id: "org-1", inviteId: "inv-1" }),
    });
    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).not.toContain("Private details");
  });
  it("preserves owner invitations for admins", async () => {
    setupMockAuth({ role: "owner", orgId: "org-1", planTier: "team",
      rpcHandlers: { invite_or_add_org_member: () => ({ data: { status: "invited", role: "admin" } }) },
    });
    const response = await POST(new Request("http://localhost/api/organizations/org-1/members", {
      method: "POST", body: JSON.stringify({ email: "new@example.test", role: "admin" }),
    }), context);
    expect(response.status).toBe(201);
  });

  it("allows an owner to revoke admin invitations", async () => {
    setupMockAuth({ role: "owner", orgId: "org-1",
      tables: { organization_invitations: [{ id: "inv-1", role: "admin" }] },
    });
    const response = await DELETE(new Request("http://localhost/api/organizations/org-1/members?inviteId=inv-1", { method: "DELETE" }), context);
    expect(response.status).toBe(200);
  });

});

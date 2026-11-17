import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "@/app/api/account/export/route";
import { setupMockAuth } from "../../utils/mock-supabase";
import * as rateLimitModule from "@/lib/rate-limit";
import { rateLimited } from "@/lib/api-response";

describe("GET /api/account/export (GDPR Art. 20 Data Portability)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 unauthorized when there is no authenticated user", async () => {
    setupMockAuth(null);
    const res = await GET();
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toContain("Authentication required");
  });

  it("returns 429 when rate limit policy account.export.user is exceeded", async () => {
    setupMockAuth({ userId: "user-rate-limited" });

    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({
      ok: false,
      response: rateLimited(3600000, 5, 0),
    });

    const res = await GET();
    expect(res.status).toBe(429);
  });

  it("returns complete machine-readable structured JSON document with attachment header", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-gdpr-1",
      email: "alex@enterprise.com",
    });

    const mockOrg = {
      id: "org-100",
      name: "Enterprise Sales Corp",
      slug: "enterprise-sales",
      plan_tier: "enterprise",
      created_at: "2026-01-01T00:00:00Z",
    };

    const mockMemberRows = [
      {
        organization_id: "org-100",
        role: "owner",
        created_at: "2026-01-01T00:00:00Z",
        organizations: mockOrg,
      },
    ];

    const mockChats = [
      {
        id: "chat-1",
        organization_id: "org-100",
        product_name: "Cloud Platform",
        product_description: "Cloud compute and storage",
        status: "WON",
        score: 5,
        evaluation_outcome: "deal_won",
        tokens_used: 1250,
        ai_feedback: "Great value proposition articulation.",
        created_at: "2026-02-01T10:00:00Z",
        updated_at: "2026-02-01T10:15:00Z",
      },
    ];

    const mockMessages = [
      {
        id: "msg-1",
        chat_id: "chat-1",
        role: "user",
        content: "Hello! Our platform cuts compute bills by 30%.",
        prompt_tokens: 10,
        completion_tokens: 15,
        total_tokens: 25,
        created_at: "2026-02-01T10:01:00Z",
      },
      {
        id: "msg-2",
        chat_id: "chat-1",
        role: "assistant",
        content: "Interesting, but migration sounds too painful for our ops team.",
        prompt_tokens: 25,
        completion_tokens: 30,
        total_tokens: 55,
        created_at: "2026-02-01T10:02:00Z",
      },
    ];

    const mockSentInvitations = [
      {
        id: "inv-1",
        organization_id: "org-100",
        email: "colleague@enterprise.com",
        role: "member",
        created_at: "2026-02-15T09:00:00Z",
      },
    ];

    const mockReceivedInvitations = [
      {
        id: "inv-2",
        organization_id: "org-200",
        email: "alex@enterprise.com",
        role: "admin",
        created_at: "2026-02-20T11:00:00Z",
      },
    ];

    const invitationSelects: string[] = [];

    mockClient.from = vi.fn((table: string) => {
      if (table === "organization_members") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({ data: mockMemberRows, error: null }),
        };
      }
      if (table === "chats") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: mockChats, error: null }),
        };
      }
      if (table === "messages") {
        return {
          select: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: mockMessages, error: null }),
        };
      }
      if (table === "organization_invitations") {
        const builder: any = {
          select: vi.fn((cols: string) => {
            invitationSelects.push(cols);
            return builder;
          }),
          eq: vi.fn((field: string) => {
            if (field === "invited_by") {
              return builder;
            }
            return Promise.resolve({ data: mockReceivedInvitations, error: null });
          }),
          in: vi.fn().mockResolvedValue({ data: mockSentInvitations, error: null }),
        };
        return builder;
      }
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
    }) as any;

    const res = await GET();
    expect(res.status).toBe(200);

    // Verify attachment header and format
    const contentDisposition = res.headers.get("content-disposition");
    expect(contentDisposition).toContain('attachment; filename="chat2sell-data-export-user-gdpr-1-');
    expect(contentDisposition).toContain('.json"');

    const json = await res.json();
    expect(json.version).toBe("1.0");
    expect(json.user.id).toBe("user-gdpr-1");
    expect(json.user.email).toBe("alex@enterprise.com");
    expect(json.organizations).toHaveLength(1);
    expect(json.organizations[0].name).toBe("Enterprise Sales Corp");
    expect(json.simulations).toHaveLength(1);
    expect(json.simulations[0].productName).toBe("Cloud Platform");
    expect(json.simulations[0].messages).toHaveLength(2);
    expect(json.invitations.sent).toHaveLength(1);
    expect(json.invitations.received).toHaveLength(1);
    expect(json.invitations.received[0]).not.toHaveProperty("invited_by");
    expect(invitationSelects.every((cols) => !cols.includes("invited_by"))).toBe(true);
  });

  it("omits sent invitations when caller is only a regular member (e.g., after demotion)", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-demoted",
      email: "demoted@enterprise.com",
    });

    const eqCalls: string[] = [];

    mockClient.from = vi.fn((table: string) => {
      if (table === "organization_members") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({
            data: [
              {
                organization_id: "org-100",
                role: "member",
                created_at: "2026-01-01T00:00:00Z",
                organizations: {
                  id: "org-100",
                  name: "Enterprise Sales Corp",
                  slug: "enterprise-sales",
                  plan_tier: "team",
                  created_at: "2026-01-01T00:00:00Z",
                },
              },
            ],
            error: null,
          }),
        };
      }
      if (table === "chats") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }
      if (table === "organization_invitations") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn((field: string) => {
            eqCalls.push(field);
            return Promise.resolve({ data: [], error: null });
          }),
        };
      }
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
    }) as any;

    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.invitations.sent).toEqual([]);
    expect(eqCalls).not.toContain("invited_by");
    expect(eqCalls).toContain("email");
  });

  it("scopes sent invitations strictly to organizations where caller is owner or admin", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-mixed",
      email: "mixed@enterprise.com",
    });

    const inCalls: Array<{ field: string; values: string[] }> = [];

    mockClient.from = vi.fn((table: string) => {
      if (table === "organization_members") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({
            data: [
              {
                organization_id: "org-admin",
                role: "admin",
                created_at: "2026-01-01T00:00:00Z",
                organizations: { id: "org-admin", name: "Admin Org", slug: "admin-org", plan_tier: "team", created_at: "2026-01-01T00:00:00Z" },
              },
              {
                organization_id: "org-demoted",
                role: "member",
                created_at: "2026-01-01T00:00:00Z",
                organizations: { id: "org-demoted", name: "Demoted Org", slug: "demoted-org", plan_tier: "team", created_at: "2026-01-01T00:00:00Z" },
              },
            ],
            error: null,
          }),
        };
      }
      if (table === "chats") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }
      if (table === "organization_invitations") {
        const builder: any = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn((field: string) => {
            if (field === "invited_by") {
              return builder;
            }
            return Promise.resolve({ data: [], error: null });
          }),
          in: vi.fn((field: string, values: string[]) => {
            inCalls.push({ field, values });
            return Promise.resolve({
              data: [
                {
                  id: "inv-admin",
                  organization_id: "org-admin",
                  email: "new@admin-org.com",
                  role: "member",
                  created_at: "2026-02-15T09:00:00Z",
                },
              ],
              error: null,
            });
          }),
        };
        return builder;
      }
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
    }) as any;

    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(inCalls).toEqual([{ field: "organization_id", values: ["org-admin"] }]);
    expect(json.invitations.sent).toHaveLength(1);
    expect(json.invitations.sent[0].organization_id).toBe("org-admin");
  });
});

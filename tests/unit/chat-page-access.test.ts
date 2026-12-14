import { describe, expect, it, vi } from "vitest";
import ChatDetailPage from "@/app/chats/[id]/page";
import { setupMockAuth } from "../utils/mock-supabase";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/components/chat/ChatRoom", () => ({ ChatRoom: () => null }));

describe("chat page authorization", () => {
  it.each(["starter", "solo", "team", "scale"] as const)("blocks %s cross-author access to the interactive page", async (planTier) => {
    const { mockClient } = setupMockAuth({
      userId: "manager", role: "admin", orgId: "org-1", planTier,
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "rep" }],
        organization_members: [{ role: "admin" }],
        organizations: [{ id: "org-1", plan_tier: planTier }],
      },
    });
    await expect(ChatDetailPage({ params: Promise.resolve({ id: "chat-1" }) })).rejects.toThrow("NOT_FOUND");
    expect(mockClient.from.mock.calls.some(([table]) => table === "messages")).toBe(false);
    expect(mockClient.from.mock.calls.some(([table]) => table === "organization_members")).toBe(false);
    expect(mockClient.rpc.mock.calls.some(([fn]) => fn === "get_org_effective_entitlement")).toBe(false);
  });

  it.each(["starter", "solo", "team", "scale"] as const)("renders own history on %s without redundant membership or entitlement queries", async (planTier) => {
    const { mockClient } = setupMockAuth({
      userId: "rep",
      role: "member",
      orgId: "org-1",
      planTier,
      tables: {
        chats: [
          {
            id: "chat-1",
            product_name: "Pitch Simulator",
            product_description: "B2B SaaS",
            status: "ACTIVE",
            score: 4,
            evaluation_outcome: "in_progress",
            ai_feedback: "Good opening",
            evaluation_summary: { private: "audit" },
            tokens_used: 420,
            organization_id: "org-1",
            user_id: "rep",
            organization: { plan_tier: planTier, dodo_subscription_id: "sub_secret_123" },
          },
        ],
        organization_members: [{ role: "member" }],
        messages: [{ id: "m1", role: "user", content: "My history" }],
      },
    });
    const result = await ChatDetailPage({ params: Promise.resolve({ id: "chat-1" }) });
    expect(result.props.initialMessages[0].content).toBe("My history");
    expect(result.props.planTier).toBe(planTier);
    expect(result.props.chat).toEqual({
      id: "chat-1",
      product_name: "Pitch Simulator",
      product_description: "B2B SaaS",
      status: "ACTIVE",
      score: 4,
      evaluation_outcome: "in_progress",
      ai_feedback: "Good opening",
    });
    expect(result.props.chat).not.toHaveProperty("organization");
    expect(result.props.chat).not.toHaveProperty("organization_id");
    expect(result.props.chat).not.toHaveProperty("user_id");
    expect(result.props.chat).not.toHaveProperty("evaluation_summary");
    expect(result.props.chat).not.toHaveProperty("tokens_used");

    const queriedTables = mockClient.from.mock.calls.map(([table]) => table);
    expect(queriedTables).toEqual(["chats", "messages"]);
    expect(mockClient.from.mock.calls.some(([table]) => table === "organization_members")).toBe(false);
    expect(mockClient.rpc.mock.calls.some(([fn]) => fn === "get_org_effective_entitlement")).toBe(false);

    const chatsBuilder = mockClient.from.mock.results[0]?.value;
    expect(chatsBuilder.select).toHaveBeenCalledWith(
      expect.not.stringContaining("evaluation_summary")
    );
    expect(chatsBuilder.select).toHaveBeenCalledWith(
      expect.not.stringContaining("organizations")
    );
  });

  it("blocks access when chat belongs to a different organization than active workspace", async () => {
    const { mockClient } = setupMockAuth({
      userId: "rep",
      role: "member",
      orgId: "org-2",
      planTier: "team",
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "rep" }],
        organization_members: [{ organization_id: "org-1", user_id: "rep", role: "member" }],
      },
    });
    await expect(ChatDetailPage({ params: Promise.resolve({ id: "chat-1" }) })).rejects.toThrow("NOT_FOUND");
    expect(mockClient.from.mock.calls.some(([table]) => table === "messages")).toBe(false);
    expect(mockClient.from.mock.calls.some(([table]) => table === "organization_members")).toBe(false);
  });

  it("does not render a chat for an unauthenticated request", async () => {
    const { mockClient } = setupMockAuth(null);
    await expect(ChatDetailPage({ params: Promise.resolve({ id: "chat-1" }) })).rejects.toThrow("NOT_FOUND");
    expect(mockClient.from).not.toHaveBeenCalled();
  });
});

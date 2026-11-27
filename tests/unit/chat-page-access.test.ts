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
  });

  it.each(["starter", "solo", "team", "scale"] as const)("renders own history on %s", async (planTier) => {
    setupMockAuth({ userId: "rep", role: "member", orgId: "org-1", planTier,
      tables: {
        chats: [{ id: "chat-1", organization_id: "org-1", user_id: "rep", organization: { plan_tier: planTier } }],
        organization_members: [{ role: "member" }],
        messages: [{ id: "m1", role: "user", content: "My history" }],
      },
    });
    const result = await ChatDetailPage({ params: Promise.resolve({ id: "chat-1" }) });
    expect(result.props.initialMessages[0].content).toBe("My history");
    expect(result.props.planTier).toBe(planTier);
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
  });

  it("does not render a chat for an unauthenticated request", async () => {
    const { mockClient } = setupMockAuth(null);
    await expect(ChatDetailPage({ params: Promise.resolve({ id: "chat-1" }) })).rejects.toThrow("NOT_FOUND");
    expect(mockClient.from).not.toHaveBeenCalled();
  });
});

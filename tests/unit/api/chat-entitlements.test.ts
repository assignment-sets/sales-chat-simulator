import { describe, expect, it, vi } from "vitest";
import { GET as listChats } from "@/app/api/chats/route";
import { GET as getChat, PATCH, DELETE } from "@/app/api/chats/[id]/route";
import { GET as getMessages, POST as postMessage } from "@/app/api/chats/[id]/messages/route";
import { POST as reply } from "@/app/api/chats/[id]/reply/route";
import { POST as feedback } from "@/app/api/chats/[id]/feedback/route";
import { validateChatAccess } from "@/lib/chat-auth";
import { setupMockAuth } from "../../utils/mock-supabase";

vi.mock("@/lib/groq", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/groq")>()),
  groq: { chat: { completions: { create: vi.fn() } } },
}));

const context = { params: Promise.resolve({ id: "chat-1" }) };
function setup(planTier: "starter" | "solo" | "team" | "scale", role: "owner" | "admin" | "member", author = "rep") {
  return setupMockAuth({
    userId: "caller", role, orgId: "org-1", planTier,
    tables: {
      chats: [{ id: "chat-1", organization_id: "org-1", user_id: author, status: "ACTIVE" }],
      organization_members: [{ organization_id: "org-1", user_id: "caller", role }],
      organizations: [{ id: "org-1", plan_tier: planTier }],
      messages: [{ id: "message-1", content: "Private transcript" }],
    },
  });
}

describe("team oversight entitlement across general chat endpoints", () => {
  for (const tier of ["starter", "solo"] as const) {
    for (const role of ["owner", "admin"] as const) {
      it(`${tier} ${role} cannot list teammates' simulations`, async () => {
        const { mockClient } = setup(tier, role);
        const response = await listChats(new Request("http://localhost/api/chats?scope=team&status=ALL"));
        expect(response.status).toBe(403);
        expect(mockClient.from).not.toHaveBeenCalled();
      });

      it(`${tier} ${role} cannot inspect or mutate another author's simulation`, async () => {
        const { mockClient } = setup(tier, role);
        for (const handler of [getChat, getMessages, PATCH, DELETE, postMessage, reply, feedback]) {
          const response = await handler(new Request("http://localhost/api/chats/chat-1"), context);
          expect(response.status).toBe(404);
          expect(await response.json()).not.toHaveProperty("messages");
        }
        expect(mockClient.from.mock.calls.some(([table]) => table === "messages")).toBe(false);
      });
    }
  }

  for (const tier of ["starter", "solo", "team", "scale"] as const) {
    for (const role of ["owner", "admin", "member"] as const) {
      it(`${tier} ${role} retains personal chat access`, async () => {
        const { mockClient } = setup(tier, role, "caller");
        expect((await validateChatAccess(mockClient as any, "chat-1", "caller", { authorOnly: true })).ok).toBe(true);
      });
    }
  }

  for (const tier of ["team", "scale"] as const) {
    for (const role of ["owner", "admin"] as const) {
      const authorActions = [
        ["send a message", postMessage],
        ["generate a reply", reply],
        ["generate feedback", feedback],
      ] as const;
      for (const [action, handler] of authorActions) {
        it(`${tier} ${role} cannot ${action} for a teammate's simulation`, async () => {
          const { mockClient } = setup(tier, role);
          const response = await handler(new Request("http://localhost/api/chats/chat-1", {
            method: "POST",
            body: JSON.stringify({ content: "Practice message" }),
          }), context);

          expect(response.status).toBe(404);
          expect(mockClient.from.mock.calls.map(([table]) => table)).toEqual(["chats", "organization_members"]);
        });
      }

      it(`${tier} ${role} retains teammate transcript access`, async () => {
        setup(tier, role);
        const response = await getChat(new Request("http://localhost/api/chats/chat-1"), context);
        expect(response.status).toBe(200);
        expect((await response.json()).messages[0].content).toBe("Private transcript");
      });
    }
    it(`${tier} member cannot inspect teammates`, async () => {
      const { mockClient } = setup(tier, "member");
      const result = await validateChatAccess(mockClient as any, "chat-1", "caller");
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(404);
    });
  }
});

import * as zlib from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import * as chats from "@/app/api/chats/route";
import * as chatDetail from "@/app/api/chats/[id]/route";
import * as messages from "@/app/api/chats/[id]/messages/route";
import { POST as generateReply } from "@/app/api/chats/[id]/reply/route";
import { POST as generateFeedback } from "@/app/api/chats/[id]/feedback/route";
import { GET as getDashboard } from "@/app/api/dashboard/route";
import { GET as getMemberChats } from "@/app/api/dashboard/members/[userId]/chats/route";
import { GET as getTranscript } from "@/app/api/dashboard/chats/[chatId]/route";
import { mockHttp, SESSION_ACCESS_TOKEN, setSession, SUPABASE_URL } from "./support";

const REP_ID = "00000000-0000-4000-8000-000000000001";
const ADMIN_ID = "00000000-0000-4000-8000-000000000002";
const ORG_ID = "00000000-0000-4000-8000-000000000003";
const CHAT_ID = "00000000-0000-4000-8000-000000000004";
const CREATED_AT = "2026-01-15T09:00:00.000Z";
const CHAT_PATH = `/api/chats/${CHAT_ID}`;
const MESSAGE_PATH = `${CHAT_PATH}/messages`;

function request(path: string, method?: string, body?: object) {
  return new Request(`https://saleschat.test${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

function chatContext() {
  return { params: Promise.resolve({ id: CHAT_ID }) };
}

const practiceChat = {
  id: CHAT_ID,
  user_id: REP_ID,
  organization_id: ORG_ID,
  product_name: "Incident alerts",
  product_description: "Routes urgent alerts to the on-call team",
  status: "ACTIVE",
  score: null as number | null,
  evaluation_outcome: null as string | null,
  ai_feedback: null as string | null,
  tokens_used: 0,
  created_at: CREATED_AT,
  updated_at: CREATED_AT,
};

const pitch = {
  id: "pitch",
  chat_id: CHAT_ID,
  user_id: REP_ID,
  role: "user",
  content: "Would a pilot with the on-call team help?",
  created_at: CREATED_AT,
};

type MockTransport = (request: Request, url: URL) => Response | undefined | Promise<Response | undefined>;

async function readJevRequest(request: Request) {
  if (request.headers.get("content-encoding") !== "zstd") {
    return request.json();
  }

  // The SDK sends zstd only on Node versions that provide it.
  const { zstdDecompressSync } = zlib as typeof zlib & {
    zstdDecompressSync: (input: Buffer) => Buffer;
  };
  const bytes = Buffer.from(await request.arrayBuffer());
  return JSON.parse(zstdDecompressSync(bytes).toString("utf-8"));
}

function workspace({
  role = "member",
  tier = "starter",
  subscriptionStatus,
}: { role?: "owner" | "admin" | "member"; tier?: string; subscriptionStatus?: string } = {}) {
  const user = setSession({
    id: role === "admin" ? ADMIN_ID : REP_ID,
    email: "alex@example.test",
  });
  const organization = {
    id: ORG_ID,
    name: "Field sales",
    slug: "field-sales",
    plan_tier: tier,
    dodo_subscription_id: subscriptionStatus ? "sub_field_sales" : null,
    created_at: CREATED_AT,
    updated_at: CREATED_AT,
  };

  function serve(handler: MockTransport) {
    mockHttp(async (incoming) => {
      const url = new URL(incoming.url);
      const { method } = incoming;
      const filters = url.searchParams;
      if (url.origin === SUPABASE_URL && method === "GET") {
        if (url.pathname === "/auth/v1/user") {
          expect(incoming.headers.get("authorization")).toBe(`Bearer ${SESSION_ACCESS_TOKEN}`);
          return Response.json(user);
        }
        if (url.pathname === "/rest/v1/organization_members") {
          expect(filters.get("user_id")).toBe(`eq.${user.id}`);
          if (filters.get("select") === "role") {
            expect(filters.get("organization_id")).toBe(`eq.${ORG_ID}`);
            return Response.json([{ role }]);
          }
          return Response.json([{ role, user_id: user.id, organization_id: ORG_ID, organization }]);
        }
        if (url.pathname === "/rest/v1/organizations") {
          expect(filters.get("id")).toBe(`eq.${ORG_ID}`);
          return Response.json([organization]);
        }
      }
      if (url.origin === SUPABASE_URL && method === "POST") {
        const effectiveTier = subscriptionStatus && subscriptionStatus !== "active" ? "starter" : tier;
        if (url.pathname === "/rest/v1/rpc/get_my_org_entitlements") {
          return Response.json([{ organization_id: ORG_ID, effective_plan_tier: effectiveTier }]);
        }
        if (url.pathname === "/rest/v1/rpc/get_org_effective_entitlement") {
          expect(await incoming.json()).toEqual({ p_org_id: ORG_ID });
          return Response.json(effectiveTier);
        }
        if (url.pathname === "/rest/v1/rpc/can_write_organization") {
          expect(await incoming.json()).toEqual({ target_org_id: ORG_ID });
          return Response.json(role === "owner" || effectiveTier === "team" || effectiveTier === "scale");
        }
      }
      return handler(incoming, url);
    });
  }

  return { serve };
}

describe("practice simulation lifecycle", () => {
  it("creates a tenant-scoped simulation, saves a turn, and applies archive and resume across routes", async () => {
    const { serve } = workspace({ tier: "team" });
    let savedChat: typeof practiceChat | undefined;
    let savedTurn: typeof pitch | undefined;

    serve(async (incoming, url) => {
      const { method } = incoming;
      const filters = url.searchParams;
      if (url.origin !== SUPABASE_URL) return;
      switch (`${method} ${url.pathname}`) {
        case "POST /rest/v1/rpc/get_org_monthly_simulation_count":
          expect(await incoming.json()).toEqual({ target_org_id: ORG_ID });
          return Response.json(0);
        case "POST /rest/v1/rpc/create_chat_with_quota": {
          const payload = await incoming.json();
          expect(payload.target_org_id).toBe(ORG_ID);
          savedChat = {
            ...practiceChat,
            product_name: payload.target_product_name,
            product_description: payload.target_product_description,
          };
          return Response.json(savedChat);
        }
        case "GET /rest/v1/chats":
          if (filters.has("id")) {
            expect(filters.get("id")).toBe(`eq.${CHAT_ID}`);
          } else {
            expect(filters.get("organization_id")).toBe(`eq.${ORG_ID}`);
            expect(filters.get("user_id")).toBe(`eq.${REP_ID}`);
            expect(filters.get("status")).toBe("neq.ARCHIVED");
            if (savedChat?.status === "ARCHIVED") return Response.json([]);
          }
          return Response.json(savedChat ? [savedChat] : []);
        case "PATCH /rest/v1/chats":
          expect(filters.get("id")).toBe(`eq.${CHAT_ID}`);
          expect(filters.get("user_id")).toBe(`eq.${REP_ID}`);
          savedChat = { ...savedChat, ...(await incoming.json()) };
          return Response.json(savedChat);
        case "DELETE /rest/v1/chats":
          expect(filters.get("id")).toBe(`eq.${CHAT_ID}`);
          expect(filters.get("user_id")).toBe(`eq.${REP_ID}`);
          savedChat = undefined;
          return Response.json([{ id: CHAT_ID }]);
        case "HEAD /rest/v1/messages":
          expect(filters.get("chat_id")).toBe(`eq.${CHAT_ID}`);
          expect(filters.get("role")).toBe("eq.user");
          return new Response(null, { headers: { "Content-Range": "*/0" } });
        case "POST /rest/v1/messages": {
          const payload = await incoming.json();
          expect(payload).toMatchObject({ chat_id: CHAT_ID, role: "user", user_id: REP_ID });
          savedTurn = { ...pitch, ...payload };
          return Response.json(savedTurn, { status: 201 });
        }
        case "GET /rest/v1/messages":
          expect(filters.get("chat_id")).toBe(`eq.${CHAT_ID}`);
          expect(filters.get("user_id")).toBe(`eq.${REP_ID}`);
          return Response.json(savedTurn ? [savedTurn] : []);
      }
    });

    const created = await chats.POST(request("/api/chats", "POST", {
      organization_id: ORG_ID,
      product_name: "  Incident alerts  ",
      product_description: "  Routes urgent alerts to the on-call team  ",
    }));
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ chat: practiceChat });

    const sent = await messages.POST(request(MESSAGE_PATH, "POST", { content: `  ${pitch.content}  ` }), chatContext());
    expect(sent.status).toBe(201);
    expect(await sent.json()).toMatchObject({ message: { id: pitch.id, role: "user", content: pitch.content } });

    const detail = await chatDetail.GET(request(CHAT_PATH), chatContext());
    expect(detail.status).toBe(200);
    expect(await detail.json()).toMatchObject({
      chat: { id: CHAT_ID, product_name: practiceChat.product_name },
      messages: [{ id: pitch.id, content: pitch.content }],
      role: "member",
    });

    const page = await messages.GET(request(`${MESSAGE_PATH}?limit=1`), chatContext());
    expect(page.status).toBe(200);
    expect(await page.json()).toMatchObject({
      messages: [{ id: pitch.id, content: pitch.content }],
      nextCursor: CREATED_AT,
      hasMore: true,
    });

    const archived = await chatDetail.PATCH(request(CHAT_PATH, "PATCH", { action: "archive" }), chatContext());
    expect(archived.status).toBe(200);
    expect(await archived.json()).toMatchObject({ chat: { status: "ARCHIVED" } });

    const blocked = await messages.POST(request(MESSAGE_PATH, "POST", { content: "Another turn" }), chatContext());
    expect(blocked.status).toBe(400);
    expect(await blocked.json()).toEqual({
      error: "Cannot send messages to an archived chat. Resume the chat to continue.",
    });

    const archivedList = await chats.GET(request("/api/chats"));
    expect(archivedList.status).toBe(200);
    expect(await archivedList.json()).toMatchObject({ chats: [], active_organization_id: ORG_ID });

    const resumed = await chatDetail.PATCH(request(CHAT_PATH, "PATCH", { action: "resume" }), chatContext());
    expect(resumed.status).toBe(200);
    expect(await resumed.json()).toMatchObject({ chat: { status: "ACTIVE" } });

    const activeList = await chats.GET(request("/api/chats"));
    expect(activeList.status).toBe(200);
    expect(await activeList.json()).toMatchObject({ chats: [{ id: CHAT_ID, status: "ACTIVE" }], scope: "personal" });

    const deleted = await chatDetail.DELETE(request(CHAT_PATH, "DELETE"), chatContext());
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ success: true });
    expect((await chatDetail.GET(request(CHAT_PATH), chatContext())).status).toBe(404);
  });

  it("rejects creation at the Starter quota before attempting a write", async () => {
    workspace({ role: "owner" }).serve(async (incoming, url) => {
      if (incoming.method === "POST" && url.href === `${SUPABASE_URL}/rest/v1/rpc/get_org_monthly_simulation_count`) {
        expect(await incoming.json()).toEqual({ target_org_id: ORG_ID });
        return Response.json(10);
      }
    });

    const response = await chats.POST(request("/api/chats", "POST", {
      organization_id: ORG_ID,
      product_name: practiceChat.product_name,
      product_description: practiceChat.product_description,
    }));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("Monthly simulation limit reached (10/10 on Starter plan)"),
    });
  });
});

describe("team simulation oversight", () => {
  const otherChatId = "00000000-0000-4000-8000-000000000005";
  const transcriptPath = "/api/dashboard/chats";
  const memberPath = `/api/dashboard/members/${REP_ID}/chats`;

  it("drills from workspace aggregates to a member's transcript and excludes another tenant", async () => {
    const wonChat = { ...practiceChat, status: "WON", score: 4, evaluation_outcome: "deal_won", tokens_used: 30 };
    workspace({ role: "admin", tier: "team", subscriptionStatus: "active" }).serve(async (incoming, url) => {
      if (url.origin !== SUPABASE_URL) return;
      const filters = url.searchParams;
      switch (`${incoming.method} ${url.pathname}`) {
        case "POST /rest/v1/rpc/get_organization_members":
          expect(await incoming.json()).toEqual({ target_org_id: ORG_ID });
          return Response.json([{
            user_id: REP_ID, role: "member", full_name: "Alex Rivera", created_at: CREATED_AT,
          }]);
        case "GET /rest/v1/chats":
          expect(filters.get("organization_id")).toBe(`eq.${ORG_ID}`);
          if (filters.has("user_id")) expect(filters.get("user_id")).toBe(`eq.${REP_ID}`);
          return Response.json(filters.get("id") === `eq.${otherChatId}` ? [] : [wonChat]);
        case "GET /rest/v1/messages":
          expect([`eq.${CHAT_ID}`, `in.(${CHAT_ID})`]).toContain(filters.get("chat_id"));
          return Response.json([pitch]);
      }
    });

    const dashboard = await getDashboard();
    expect(dashboard.status).toBe(200);
    expect(await dashboard.json()).toMatchObject({
      organization: { id: ORG_ID },
      currentUserRole: "admin",
      kpis: { totalSimulations: 1, totalMessages: 1, totalTokens: 30, winRate: 100, avgScore: 4 },
      members: [{ userId: REP_ID, fullName: "Alex Rivera", simulationsCount: 1, messagesCount: 1 }],
    });

    const memberChats = await getMemberChats(request(memberPath), { params: Promise.resolve({ userId: REP_ID }) });
    expect(memberChats.status).toBe(200);
    expect(await memberChats.json()).toMatchObject({
      userId: REP_ID,
      organizationId: ORG_ID,
      simulations: [{ id: CHAT_ID, status: "WON", score: 4 }],
    });

    const transcript = await getTranscript(request(`${transcriptPath}/${CHAT_ID}`), {
      params: Promise.resolve({ chatId: CHAT_ID }),
    });
    expect(transcript.status).toBe(200);
    expect(await transcript.json()).toMatchObject({ chat: { id: CHAT_ID }, messages: [{ id: pitch.id }] });

    const outsider = await getTranscript(request(`${transcriptPath}/${otherChatId}`), {
      params: Promise.resolve({ chatId: otherChatId }),
    });
    expect(outsider.status).toBe(404);
    expect(await outsider.json()).toEqual({ error: "Simulation not found in this organization" });
  });

  it.each([
    { role: "member", subscriptionStatus: "active", error: /restricted to organization owners and admins/ },
    { role: "admin", subscriptionStatus: "expired", error: /require the Pro or Scale plan/ },
  ] as const)("rejects dashboard data for a $role with an $subscriptionStatus subscription", async ({ role, subscriptionStatus, error }) => {
    workspace({ role, tier: "team", subscriptionStatus }).serve(() => undefined);

    const responses = await Promise.all([
      getDashboard(),
      getMemberChats(request(memberPath), { params: Promise.resolve({ userId: REP_ID }) }),
      getTranscript(request(`${transcriptPath}/${CHAT_ID}`), { params: Promise.resolve({ chatId: CHAT_ID }) }),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ error: expect.stringMatching(error) });
    }
  });
});

describe("AI simulation coaching", () => {
  const replyPath = `${CHAT_PATH}/reply`;
  const feedbackPath = `${CHAT_PATH}/feedback`;

  it("denies AI replies for an excess seat before requesting a prospect reply", async () => {
    workspace().serve((incoming, url) => {
      if (incoming.method === "GET" && url.href.startsWith(`${SUPABASE_URL}/rest/v1/chats?`)) {
        return Response.json([practiceChat]);
      }
    });

    const reply = await generateReply(request(replyPath, "POST"), chatContext());

    expect(reply.status).toBe(403);
    expect(await reply.json()).toEqual({ error: "Your seat is read-only in this workspace." });
  });

  it("meters the reply and evaluation, concludes the simulation, and reuses persisted coaching", async () => {
    const { serve } = workspace({ tier: "team" });
    const chat = { ...practiceChat };
    const turns = [pitch];
    const usageLedger: Array<{ total_tokens: number }> = [];
    const replyText = "Yes, let's schedule a pilot next week.";
    const reportChunks = ["### Executive Summary\n", "Agree on a pilot date."];
    let groqRequests = 0;

    serve(async (incoming, url) => {
      const { method } = incoming;
      if (method === "POST" && url.href === "https://api.groq.com/openai/v1/chat/completions") {
        groqRequests += 1;
        const payload = await incoming.json();
        if (payload.stream === true) {
          expect(payload.messages.at(-1).content).toContain("Decision: Deal Won");
          expect(payload.messages.at(-1).content).toContain(replyText);
          const events = [
            ...reportChunks.map((content) => ({ choices: [{ delta: { content } }] })),
            { choices: [], x_groq: { usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 } } },
          ];
          const stream = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("") + "data: [DONE]\n\n";
          return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
        }
        expect(payload.messages.at(-1)).toMatchObject({ role: "user", content: pitch.content });
        expect(payload.response_format).toMatchObject({
          type: "json_schema",
          json_schema: { name: "prospect_reply", strict: false },
        });
        return Response.json({
          choices: [{ message: { content: JSON.stringify({ messages: [replyText] }) } }],
          usage: { prompt_tokens: 18, completion_tokens: 12, total_tokens: 30 },
        });
      }
      if (method === "POST" && url.href === "https://api.typesafe.ai/v1/systemone") {
        const payload = await readJevRequest(incoming);
        expect(payload.state.sales_dialogue).toContain(`Sales Rep: ${pitch.content}`);
        expect(payload.state.sales_dialogue).toContain(`Potential Customer: ${replyText}`);
        expect(payload.state.latest_customer_reply).toContain(replyText);
        return Response.json({
          answers: {
            outcome: {
              choice: "deal_won",
              confidence: 0.95,
              probabilities: { deal_won: 0.95, deal_lost: 0.01, in_progress: 0.04 },
            },
            committed_next_step: { noul: 0.92 },
            has_unresolved_blocker: { noul: 0.08 },
            explicit_rejection: { noul: 0.02 },
            rep_score: { score: 3 },
          },
        });
      }
      if (url.origin !== SUPABASE_URL) return;
      const filters = url.searchParams;
      switch (`${method} ${url.pathname}`) {
        case "GET /rest/v1/chats":
          expect(filters.get("id")).toBe(`eq.${CHAT_ID}`);
          return Response.json([chat]);
        case "GET /rest/v1/messages":
          expect(filters.get("chat_id")).toBe(`eq.${CHAT_ID}`);
          return Response.json(turns);
        case "GET /rest/v1/organization_ai_usage":
          expect(filters.get("organization_id")).toBe(`eq.${ORG_ID}`);
          return Response.json([{ total_tokens: usageLedger.reduce((sum, usage) => sum + usage.total_tokens, 0) }]);
        case "POST /rest/v1/rpc/record_org_ai_usage": {
          const payload = await incoming.json();
          expect(incoming.headers.get("apikey")).toBe("integration-service-key");
          expect(payload.target_org_id).toBe(ORG_ID);
          usageLedger.push(payload);
          return Response.json(null);
        }
        case "POST /rest/v1/rpc/persist_ai_reply_messages": {
          expect(incoming.headers.get("apikey")).toBe("integration-service-key");
          const payload = await incoming.json();
          expect(payload).toMatchObject({
            p_chat_id: CHAT_ID, p_expected_org_id: ORG_ID, p_expected_user_id: REP_ID,
          });
          const rows = payload.p_messages as Array<Pick<typeof pitch, "content" | "created_at">>;
          const persisted = rows.map((row, index) => ({
            ...row, id: `prospect-${index + 1}`, chat_id: CHAT_ID, user_id: REP_ID, role: "assistant",
          }));
          turns.push(...persisted);
          return Response.json(persisted);
        }
        case "POST /rest/v1/rpc/persist_ai_chat_evaluation": {
          expect(incoming.headers.get("apikey")).toBe("integration-service-key");
          const payload = await incoming.json();
          expect(payload).toMatchObject({
            p_chat_id: CHAT_ID, p_expected_org_id: ORG_ID, p_expected_user_id: REP_ID,
          });
          Object.assign(chat, {
            status: payload.p_status, evaluation_outcome: payload.p_evaluation_outcome, score: payload.p_score,
          });
          return Response.json(true);
        }
        case "POST /rest/v1/rpc/persist_ai_chat_feedback": {
          expect(incoming.headers.get("apikey")).toBe("integration-service-key");
          const payload = await incoming.json();
          expect(payload).toMatchObject({
            p_chat_id: CHAT_ID, p_expected_org_id: ORG_ID, p_expected_user_id: REP_ID,
          });
          chat.ai_feedback = payload.p_ai_feedback;
          return Response.json(true);
        }
      }
    });

    const reply = await generateReply(request(replyPath, "POST"), chatContext());
    expect(reply.status).toBe(200);
    expect(await reply.json()).toMatchObject({
      messages: [{ id: "prospect-1", role: "assistant", content: replyText }],
      tokens_used: 30,
      evaluation: { outcome: "deal_won", score: 4 },
    });
    expect(chat).toMatchObject({ status: "WON", evaluation_outcome: "deal_won", score: 4 });
    expect(usageLedger).toMatchObject([{ total_tokens: 30 }, { total_tokens: expect.any(Number) }]);

    expect((await generateReply(request(replyPath, "POST"), chatContext())).status).toBe(400);
    expect(groqRequests).toBe(1);

    const feedback = await generateFeedback(request(feedbackPath, "POST"), chatContext());
    const report = reportChunks.join("");
    expect(feedback.status).toBe(200);
    expect(feedback.headers.get("content-type")).toContain("text/markdown");
    expect(await feedback.text()).toBe(report);

    // The handler persists the completed report after it closes the response stream.
    await vi.waitFor(() => expect(chat.ai_feedback).toBe(report));
    const cached = await generateFeedback(request(feedbackPath, "POST"), chatContext());
    expect(cached.status).toBe(200);
    expect(cached.headers.get("x-cached")).toBe("true");
    expect(await cached.text()).toBe(report);
    expect(groqRequests).toBe(2);
    expect(usageLedger).toHaveLength(3);
    expect(usageLedger.at(-1)).toMatchObject({ total_tokens: 25 });
  });

  it("enforces the monthly AI ceiling before sending a prospect request", async () => {
    workspace({ role: "owner" }).serve((incoming, url) => {
      if (incoming.method !== "GET" || url.origin !== SUPABASE_URL) return;
      if (url.pathname === "/rest/v1/chats") return Response.json([practiceChat]);
      if (url.pathname === "/rest/v1/messages") return Response.json([pitch]);
      if (url.pathname === "/rest/v1/organization_ai_usage") return Response.json([{ total_tokens: 300_000 }]);
    });

    const reply = await generateReply(request(replyPath, "POST"), chatContext());
    expect(reply.status).toBe(403);
    expect(await reply.json()).toMatchObject({
      error: expect.stringContaining("monthly AI usage safety limit"),
    });
  });
});

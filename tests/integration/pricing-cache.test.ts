import { afterEach, expect, it, vi } from "vitest";
import { POST as createChat } from "@/app/api/chats/route";
import PricingPage from "@/app/pricing/page";
import { ACTIVE_ORG_COOKIE_NAME } from "@/lib/tenant";
import { cookieStore, mockHttp, setSession, SUPABASE_URL } from "./support";

afterEach(() => vi.unstubAllEnvs());

it("refreshes pricing usage after a simulation is created and keeps other workspace caches intact", async () => {
  const redisOrigin = "https://redis.saleschat.test";
  vi.stubEnv("CACHE_DISABLED", "false");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", redisOrigin);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "integration-redis-key");
  const user = setSession({ id: "rep-1" });
  const workspaces = [
    { id: "workspace-east", name: "East", plan_tier: "starter", dodo_subscription_id: null },
    { id: "workspace-west", name: "West", plan_tier: "starter", dodo_subscription_id: null },
  ];
  const usage = new Map([["workspace-east", 1], ["workspace-west", 4]]);
  const redis = new Map<string, string>();
  const usageLoads: string[] = [];

  mockHttp(async (request) => {
    const url = new URL(request.url);
    if (url.origin === redisOrigin && url.pathname === "/pipeline" && request.method === "POST") {
      const commands: string[][] = await request.json();
      const replies = commands.map(([command, key, ...args]) => {
        switch (command) {
          case "get":
            return { result: redis.get(key) ?? null };
          case "set":
            redis.set(key, args[0]);
            return { result: "OK" };
          case "del":
            return { result: [key, ...args].filter((entry) => redis.delete(entry)).length };
          default:
            throw new Error(`Unexpected Redis command: ${command}`);
        }
      });
      return Response.json(replies);
    }
    if (url.origin !== SUPABASE_URL) return;
    if (request.method === "GET" && url.pathname === "/auth/v1/user") return Response.json(user);
    if (request.method === "GET" && url.pathname === "/rest/v1/organization_members") {
      expect(url.searchParams.get("user_id")).toBe("eq.rep-1");
      return Response.json(workspaces.map((organization) => ({
        organization_id: organization.id,
        organization,
        role: "owner",
      })));
    }
    if (request.method === "POST" && url.pathname.startsWith("/rest/v1/rpc/")) {
      const body = await request.json();
      const org: string = body.target_org_id;
      expect(usage.has(org)).toBe(true);
      if (url.pathname.endsWith("/get_org_monthly_simulation_count")) {
        usageLoads.push(org);
        return Response.json(usage.get(org));
      }
      if (url.pathname.endsWith("/get_org_seat_count")) return Response.json(1);
      if (url.pathname.endsWith("/create_chat_with_quota")) {
        expect(org).toBe("workspace-east");
        usage.set(org, (usage.get(org) ?? 0) + 1);
        return Response.json({ id: "chat-1", organization_id: org, product_name: body.target_product_name });
      }
    }
  });

  cookieStore.set(ACTIVE_ORG_COOKIE_NAME, "workspace-east");
  expect((await PricingPage()).props).toMatchObject({ organizationName: "East", simulationsUsedThisMonth: 1 });

  cookieStore.set(ACTIVE_ORG_COOKIE_NAME, "workspace-west");
  expect((await PricingPage()).props).toMatchObject({ organizationName: "West", simulationsUsedThisMonth: 4 });

  cookieStore.set(ACTIVE_ORG_COOKIE_NAME, "workspace-east");
  expect((await PricingPage()).props).toMatchObject({ organizationName: "East", simulationsUsedThisMonth: 1 });
  expect(usageLoads).toEqual(["workspace-east", "workspace-west"]);

  const response = await createChat(new Request("https://saleschat.test/api/chats", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ product_name: "Intro call", product_description: "Practice the opening pitch" }),
  }));
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({ chat: { id: "chat-1", organization_id: "workspace-east" } });
  expect((await PricingPage()).props).toMatchObject({ organizationName: "East", simulationsUsedThisMonth: 2 });

  cookieStore.set(ACTIVE_ORG_COOKIE_NAME, "workspace-west");
  expect((await PricingPage()).props).toMatchObject({ organizationName: "West", simulationsUsedThisMonth: 4 });
  expect(usageLoads).toEqual(["workspace-east", "workspace-west", "workspace-east", "workspace-east"]);
});

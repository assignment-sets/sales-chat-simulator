import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as switchWorkspace } from "@/app/api/organizations/switch/route";
import { ACTIVE_ORG_COOKIE_NAME } from "@/lib/tenant";
import { proxy } from "@/proxy";
import { cookieStore, mockHttp, SESSION_ACCESS_TOKEN, setSession, SUPABASE_URL } from "./support";

const appOrigin = "https://saleschat.test";

function switchRequest(origin: string) {
  return new NextRequest(`${appOrigin}/api/organizations/switch`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: cookieStore.toString(),
      origin,
    },
    body: JSON.stringify({ organization_id: "workspace-team" }),
  });
}

afterEach(() => vi.unstubAllEnvs());

describe("workspace switch request boundary", () => {
  it("blocks a cross-origin mutation before refreshing an authenticated session", async () => {
    setSession({ id: "rep-1" });
    cookieStore.set(ACTIVE_ORG_COOKIE_NAME, "workspace-personal");

    const response = await proxy(switchRequest("https://other-site.test"));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "FORBIDDEN" } });
    expect(cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value).toBe("workspace-personal");
  });

  it("passes a same-origin request through session validation and switches to a workspace the user belongs to", async () => {
    const user = setSession({ id: "rep-1" });
    let userLookups = 0;
    mockHttp((request) => {
      const url = new URL(request.url);
      if (url.origin !== SUPABASE_URL || request.method !== "GET") return;
      expect(request.headers.get("authorization")).toBe(`Bearer ${SESSION_ACCESS_TOKEN}`);
      if (url.pathname === "/auth/v1/user") {
        userLookups++;
        return Response.json(user);
      }
      if (url.pathname === "/rest/v1/organization_members") {
        expect(url.searchParams.get("user_id")).toBe("eq.rep-1");
        expect(url.searchParams.get("organization_id")).toBe("eq.workspace-team");
        return Response.json([{ role: "member" }]);
      }
    });
    const request = switchRequest(appOrigin);

    const proxyResponse = await proxy(request);
    expect(proxyResponse.headers.get("x-middleware-next")).toBe("1");
    expect(userLookups).toBe(0);
    const response = await switchWorkspace(request);
    expect(userLookups).toBe(1);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ active_organization_id: "workspace-team", role: "member" });
    expect(cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value).toBe("workspace-team");
  });

  it("returns a retry interval when the Redis-backed user limit is exhausted", async () => {
    vi.stubEnv("RATE_LIMIT_DISABLED", "false");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.saleschat.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "integration-redis-key");
    const user = setSession({ id: "busy-rep" });
    cookieStore.set(ACTIVE_ORG_COOKIE_NAME, "workspace-personal");
    mockHttp(async (request) => {
      const url = new URL(request.url);
      if (url.href === `${SUPABASE_URL}/auth/v1/user` && request.method === "GET") {
        return Response.json(user);
      }
      if (url.origin === "https://redis.saleschat.test" && request.method === "POST") {
        const commands: string[][] = await request.json();
        expect(url.pathname).toBe("/pipeline");
        expect(commands).toHaveLength(1);
        const [[command, , , currentBucket]] = commands;
        expect(command).toBe("evalsha");
        expect(currentBucket).toContain("rl:orgs.switch.user:u:busy-rep:");
        return Response.json([{ result: [-1, 60] }]);
      }
    });

    const response = await switchWorkspace(switchRequest(appOrigin));

    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(response.headers.get("x-ratelimit-limit")).toBe("60");
    expect(response.headers.get("x-ratelimit-remaining")).toBe("0");
    expect(cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value).toBe("workspace-personal");
  });
});

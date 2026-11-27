import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { proxy, config } from "@/proxy";

vi.mock("@/utils/supabase/middleware", () => ({
  updateSession: vi.fn(async () => {
    return NextResponse.next();
  }),
}));

describe("Proxy Request Interceptor (proxy.ts)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks mutating API requests when Sec-Fetch-Site is cross-site", async () => {
    const req = new NextRequest("http://localhost:3000/api/organizations/switch", {
      method: "POST",
      headers: {
        "sec-fetch-site": "cross-site",
        origin: "https://evil.com",
        host: "localhost:3000",
      },
    });

    const response = await proxy(req);
    expect(response.status).toBe(403);
    const json = await response.json();
    expect(json.error.code).toBe("FORBIDDEN");
    expect(json.error.message).toBe("Cross-site request forbidden");
  });

  it("blocks mutating API requests when Origin mismatches Host", async () => {
    const req = new NextRequest("http://localhost:3000/api/chats", {
      method: "POST",
      headers: {
        origin: "https://unauthorized-origin.com",
        host: "localhost:3000",
      },
    });

    const response = await proxy(req);
    expect(response.status).toBe(403);
    const json = await response.json();
    expect(json.error.code).toBe("FORBIDDEN");
  });

  it("allows same-origin mutating API requests through to updateSession", async () => {
    const req = new NextRequest("http://localhost:3000/api/chats", {
      method: "POST",
      headers: {
        "sec-fetch-site": "same-origin",
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
    });

    const response = await proxy(req);
    expect(response.status).toBe(200);
  });

  it("allows GET requests to pass through without CSRF enforcement", async () => {
    const req = new NextRequest("http://localhost:3000/api/chats", {
      method: "GET",
      headers: {
        "sec-fetch-site": "cross-site",
      },
    });

    const response = await proxy(req);
    expect(response.status).toBe(200);
  });

  it("allows non-API page routes to pass through to updateSession", async () => {
    const req = new NextRequest("http://localhost:3000/dashboard", {
      method: "GET",
    });

    const response = await proxy(req);
    expect(response.status).toBe(200);
  });

  it("exempts /api/payments/webhook from CSRF enforcement", async () => {
    const req = new NextRequest("http://localhost:3000/api/payments/webhook", {
      method: "POST",
      headers: {
        "sec-fetch-site": "cross-site",
        origin: "https://payments-provider.example",
      },
    });

    const response = await proxy(req);
    expect(response.status).toBe(200);

    const missingHeadersReq = new NextRequest("http://localhost:3000/api/payments/webhook/dodo", {
      method: "POST",
    });
    const subResponse = await proxy(missingHeadersReq);
    expect(subResponse.status).toBe(200);
  });

  it("blocks mutating requests to non-exempt API routes when Origin and Referer are missing", async () => {
    const req = new NextRequest("http://localhost:3000/api/payments/checkout", {
      method: "POST",
      headers: {
        "sec-fetch-site": "same-site",
      },
    });

    const response = await proxy(req);
    expect(response.status).toBe(403);
  });

  it("configures matcher so /api/* paths are never skipped even with asset extensions", () => {
    const matchers = Array.isArray(config.matcher) ? config.matcher : [config.matcher];
    const compiled = matchers.map((pattern) => {
      if (pattern === "/api/:path*") {
        return /^\/api(?:\/.*)?$/;
      }
      return new RegExp(`^${pattern}$`);
    });

    const matchesProxy = (pathname: string) => compiled.some((re) => re.test(pathname));

    expect(matchesProxy("/api/payments/webhook")).toBe(true);
    expect(matchesProxy("/api/files/export.png")).toBe(true);
    expect(matchesProxy("/api/avatars/user.svg")).toBe(true);
    expect(matchesProxy("/dashboard")).toBe(true);
    expect(matchesProxy("/logo.png")).toBe(false);
    expect(matchesProxy("/_next/static/chunks/main.js")).toBe(false);
    expect(matchesProxy("/favicon.ico")).toBe(false);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { CookieOptions } from "@supabase/ssr";

const { mockGetClaims, mockGetUser, mockCreateServerClient } = vi.hoisted(() => {
  const getClaims = vi.fn();
  const getUser = vi.fn();
  const createServerClient = vi.fn();
  return {
    mockGetClaims: getClaims,
    mockGetUser: getUser,
    mockCreateServerClient: createServerClient,
  };
});

vi.mock("@supabase/ssr", () => ({
  createServerClient: mockCreateServerClient,
}));

import { updateSession } from "@/utils/supabase/middleware";

interface CapturedCookieMethods {
  getAll: () => Array<{ name: string; value: string }>;
  setAll: (
    cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>
  ) => void;
}

describe("updateSession (utils/supabase/middleware.ts)", () => {
  let capturedCookies: CapturedCookieMethods | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedCookies = undefined;

    mockGetClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } }, error: null });
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });

    mockCreateServerClient.mockImplementation(
      (
        _url: string,
        _key: string,
        options: { cookies: CapturedCookieMethods }
      ) => {
        capturedCookies = options.cookies;
        return {
          auth: {
            getClaims: mockGetClaims,
            getUser: mockGetUser,
          },
        };
      }
    );
  });

  it("calls supabase.auth.getClaims() and does not call supabase.auth.getUser()", async () => {
    const req = new NextRequest("http://localhost:3000/dashboard");

    const response = await updateSession(req);

    expect(mockCreateServerClient).toHaveBeenCalledTimes(1);
    expect(mockGetClaims).toHaveBeenCalledTimes(1);
    expect(mockGetUser).not.toHaveBeenCalled();
    expect(response.status).toBe(200);
  });

  it("forwards request.cookies.getAll() via the cookies.getAll adapter", async () => {
    const req = new NextRequest("http://localhost:3000/dashboard", {
      headers: {
        cookie: "sb-access-token=abc123; sb-refresh-token=def456",
      },
    });

    await updateSession(req);

    expect(capturedCookies).toBeDefined();
    expect(capturedCookies!.getAll()).toEqual(req.cookies.getAll());
    expect(capturedCookies!.getAll()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "sb-access-token", value: "abc123" }),
        expect.objectContaining({ name: "sb-refresh-token", value: "def456" }),
      ])
    );
  });

  it("updates both request.cookies and the returned NextResponse cookies when setAll is invoked", async () => {
    const req = new NextRequest("http://localhost:3000/dashboard", {
      headers: {
        cookie: "sb-access-token=old-token",
      },
    });

    mockGetClaims.mockImplementation(async () => {
      capturedCookies!.setAll([
        {
          name: "sb-access-token",
          value: "refreshed-token",
          options: { httpOnly: true, path: "/", sameSite: "lax" },
        },
        {
          name: "sb-refresh-token",
          value: "new-refresh-token",
          options: { httpOnly: true, path: "/", maxAge: 3600 },
        },
      ]);
      return { data: { claims: { sub: "user-1" } }, error: null };
    });

    const response = await updateSession(req);

    expect(req.cookies.get("sb-access-token")?.value).toBe("refreshed-token");
    expect(req.cookies.get("sb-refresh-token")?.value).toBe("new-refresh-token");

    const responseAccessCookie = response.cookies.get("sb-access-token");
    expect(responseAccessCookie?.value).toBe("refreshed-token");
    expect(responseAccessCookie?.httpOnly).toBe(true);
    expect(responseAccessCookie?.path).toBe("/");
    expect(responseAccessCookie?.sameSite).toBe("lax");

    const responseRefreshCookie = response.cookies.get("sb-refresh-token");
    expect(responseRefreshCookie?.value).toBe("new-refresh-token");
    expect(responseRefreshCookie?.httpOnly).toBe(true);
    expect(responseRefreshCookie?.maxAge).toBe(3600);
  });
});

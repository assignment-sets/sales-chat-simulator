import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "@/app/auth/confirm/route";
import { setupMockAuth } from "../../utils/mock-supabase";
import { type NextRequest } from "next/server";

describe("GET /auth/confirm", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("handles token_hash for signup and auto-claims org invitations", async () => {
    const { mockClient } = setupMockAuth();
    mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
      data: { user: { id: "confirmed-user" }, session: {} },
      error: null,
    });

    const req = new Request(
      "http://localhost:3000/auth/confirm?token_hash=valid-hash&type=signup&next=/dashboard"
    ) as NextRequest;

    const res = await GET(req);
    expect(mockClient.auth.verifyOtp).toHaveBeenCalledWith({
      token_hash: "valid-hash",
      type: "signup",
    });
    expect(mockClient.rpc).not.toHaveBeenCalledWith("claim_pending_org_invitations");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/dashboard");
  });

  it("handles token_hash for password recovery and redirects to /reset-password", async () => {
    const { mockClient } = setupMockAuth();
    mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
      data: { user: { id: "reset-user" }, session: {} },
      error: null,
    });

    const req = new Request(
      "http://localhost:3000/auth/confirm?token_hash=recovery-hash&type=recovery"
    ) as NextRequest;

    const res = await GET(req);
    expect(mockClient.auth.verifyOtp).toHaveBeenCalledWith({
      token_hash: "recovery-hash",
      type: "recovery",
    });
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/reset-password");
  });

  it("redirects to login with error when verifyOtp fails", async () => {
    const { mockClient } = setupMockAuth();
    mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { message: "Token has expired" },
    });

    const req = new Request(
      "http://localhost:3000/auth/confirm?token_hash=expired-hash&type=signup"
    ) as NextRequest;

    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login?error=");
  });

  it("handles PKCE code exchange successfully", async () => {
    const { mockClient } = setupMockAuth();
    mockClient.auth.exchangeCodeForSession = vi.fn().mockResolvedValue({
      data: { user: { id: "pkce-user" }, session: {} },
      error: null,
    });

    const req = new Request(
      "http://localhost:3000/auth/confirm?code=pkce-auth-code&next=/chats"
    ) as NextRequest;

    const res = await GET(req);
    expect(mockClient.auth.exchangeCodeForSession).toHaveBeenCalledWith("pkce-auth-code");
    expect(mockClient.rpc).not.toHaveBeenCalledWith("claim_pending_org_invitations");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/chats");
  });

  it("redirects open-redirect attempts to safe default /chats", async () => {
    const { mockClient } = setupMockAuth();
    mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
      data: { user: { id: "user" }, session: {} },
      error: null,
    });

    const req = new Request(
      "http://localhost:3000/auth/confirm?token_hash=valid-hash&type=signup&next=https://malicious.com"
    ) as NextRequest;

    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/chats");
  });

  it("redirects backslash-prefixed open-redirect attempts to safe default /chats", async () => {
    const { mockClient } = setupMockAuth();
    mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
      data: { user: { id: "user" }, session: {} },
      error: null,
    });

    const req = new Request(
      "http://localhost:3000/auth/confirm?token_hash=valid-hash&type=signup&next=%2F%5Cmalicious.com"
    ) as NextRequest;

    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/chats");
  });

  it("redirects to login when no verification parameters are passed", async () => {
    setupMockAuth();

    const req = new Request("http://localhost:3000/auth/confirm") as NextRequest;

    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login?error=");
  });

  it("redirects to invite URL and skips claim_pending_org_invitations when next is an invite link", async () => {
    const { mockClient } = setupMockAuth();
    mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
      data: { user: { id: "confirmed-invitee" }, session: {} },
      error: null,
    });

    const req = new Request(
      "http://localhost:3000/auth/confirm?token_hash=valid-hash&type=signup&next=/invite/token-email-confirm"
    ) as NextRequest;

    const res = await GET(req);
    expect(mockClient.rpc).not.toHaveBeenCalledWith("claim_pending_org_invitations");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/invite/token-email-confirm");
  });

  it("ignores untrusted x-forwarded-host and prefers NEXT_PUBLIC_APP_URL", async () => {
    const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    process.env.NEXT_PUBLIC_APP_URL = "https://chat2sell.in";

    try {
      const { mockClient } = setupMockAuth();
      mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
        data: { user: { id: "user" }, session: {} },
        error: null,
      });

      const req = new Request(
        "http://localhost:3000/auth/confirm?token_hash=valid-hash&type=signup&next=/chats",
        {
          headers: {
            "x-forwarded-host": "evil.vercel.app",
            "x-forwarded-proto": "https",
          },
        }
      ) as NextRequest;

      const res = await GET(req);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe("https://chat2sell.in/chats");
    } finally {
      if (originalAppUrl === undefined) {
        delete process.env.NEXT_PUBLIC_APP_URL;
      } else {
        process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
      }
    }
  });

  it.each(["chat2sell.in/evil", "user@chat2sell.in", "chat2sell.in?next=evil", "chat2sell.in#frag"])(
    "rejects crafted x-forwarded-host %s when NEXT_PUBLIC_APP_URL is unset",
    async (craftedHost) => {
      const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;
      delete process.env.NEXT_PUBLIC_APP_URL;
      vi.stubEnv("NODE_ENV", "production");

      try {
        const { mockClient } = setupMockAuth();
        mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
          data: { user: { id: "user" }, session: {} },
          error: null,
        });

        const req = new Request(
          "http://localhost:3000/auth/confirm?token_hash=valid-hash&type=signup&next=/chats",
          {
            headers: {
              "x-forwarded-host": craftedHost,
              "x-forwarded-proto": "https",
            },
          }
        ) as NextRequest;

        const res = await GET(req);
        expect(res.status).toBe(307);
        expect(res.headers.get("location")).toBe("http://localhost:3000/chats");
      } finally {
        vi.unstubAllEnvs();
        if (originalAppUrl === undefined) {
          delete process.env.NEXT_PUBLIC_APP_URL;
        } else {
          process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
        }
      }
    }
  );

  it("forces https in production when x-forwarded-proto is http for trusted x-forwarded-host", async () => {
    const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    vi.stubEnv("NODE_ENV", "production");

    try {
      const { mockClient } = setupMockAuth();
      mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
        data: { user: { id: "user" }, session: {} },
        error: null,
      });

      const req = new Request(
        "http://localhost:3000/auth/confirm?token_hash=valid-hash&type=signup&next=/chats",
        {
          headers: {
            "x-forwarded-host": "CHAT2SELL.IN",
            "x-forwarded-proto": "http",
          },
        }
      ) as NextRequest;

      const res = await GET(req);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe("https://chat2sell.in/chats");
    } finally {
      vi.unstubAllEnvs();
      if (originalAppUrl === undefined) {
        delete process.env.NEXT_PUBLIC_APP_URL;
      } else {
        process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
      }
    }
  });
});

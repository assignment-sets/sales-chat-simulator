import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET, POST } from "@/app/auth/confirm/route";
import { GET as callbackGET, POST as callbackPOST } from "@/app/auth/callback/route";
import { setupMockAuth, mockCookieStore } from "../../utils/mock-supabase";
import { INVITATION_INTENT_COOKIE_NAME, getActiveOrganization } from "@/lib/tenant";
import { type NextRequest } from "next/server";

function buildPostConfirmRequest(
  fields: Record<string, string>,
  headers: Record<string, string> = {}
): NextRequest {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return new Request("http://localhost:3000/auth/confirm", {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      ...headers,
    },
    body: formData,
  }) as NextRequest;
}

describe("/auth/confirm & /auth/callback", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(getActiveOrganization).mockClear();
  });

  it("re-exports GET and POST from /auth/callback", () => {
    expect(callbackGET).toBe(GET);
    expect(callbackPOST).toBe(POST);
  });

  describe("GET /auth/confirm", () => {
    it("carries a same-origin Auth invite link into the server confirmation form", async () => {
      setupMockAuth();
      const token = "a".repeat(64);
      const params = new URLSearchParams({
        token_hash: "invite-hash",
        type: "invite",
        next: `http://localhost:3000/invite/${token}`,
      });

      const response = await GET(new Request(`http://localhost:3000/auth/confirm?${params}`) as NextRequest);

      expect(await response.text()).toContain(`name="next" value="/invite/${token}"`);
    });

    it("unwraps a same-origin /auth/confirm next URL for signup token_hash links", async () => {
      setupMockAuth();
      const token = "b".repeat(64);
      const params = new URLSearchParams({
        token_hash: "signup-hash",
        type: "signup",
        next: `http://localhost:3000/auth/confirm?next=${encodeURIComponent(`/invite/${token}`)}`,
      });

      const response = await GET(new Request(`http://localhost:3000/auth/confirm?${params}`) as NextRequest);

      expect(await response.text()).toContain(`name="next" value="/invite/${token}"`);
    });

    it("rejects cross-origin and nested external next URLs for signup token_hash links", async () => {
      setupMockAuth();

      const crossOrigin = new URLSearchParams({
        token_hash: "signup-hash",
        type: "signup",
        next: "https://evil.com/auth/confirm?next=/admin",
      });
      const res1 = await GET(new Request(`http://localhost:3000/auth/confirm?${crossOrigin}`) as NextRequest);
      expect(await res1.text()).toContain('name="next" value="/chats"');

      const nestedExternal = new URLSearchParams({
        token_hash: "signup-hash",
        type: "signup",
        next: `http://localhost:3000/auth/confirm?next=${encodeURIComponent("https://evil.com")}`,
      });
      const res2 = await GET(new Request(`http://localhost:3000/auth/confirm?${nestedExternal}`) as NextRequest);
      expect(await res2.text()).toContain('name="next" value="/chats"');
    });

    it("renders confirmation HTML interstitial for token_hash without calling verifyOtp or deleting invite cookie", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.verifyOtp = vi.fn();
      mockCookieStore.get.mockReturnValue({ value: "pending-inv-123" });

      const req = new Request(
        "http://localhost:3000/auth/confirm?token_hash=valid-hash&type=signup"
      ) as NextRequest;

      const res = await GET(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(res.headers.get("cache-control")).toBe(
        "no-store, max-age=0, must-revalidate"
      );
      expect(mockClient.auth.verifyOtp).not.toHaveBeenCalled();
      expect(mockCookieStore.delete).not.toHaveBeenCalled();

      const html = await res.text();
      expect(html).toContain('<form method="POST" action="/auth/confirm">');
      expect(html).toContain('name="token_hash" value="valid-hash"');
      expect(html).toContain('name="type" value="signup"');
      expect(html).toContain('name="next" value="/invite/pending-inv-123"');
      expect(html).toContain("Continue to Chat2Sell");
    });

    it("HTML-escapes hidden form inputs and sanitizes open-redirect next in GET interstitial", async () => {
      setupMockAuth();

      const req = new Request(
        `http://localhost:3000/auth/confirm?token_hash=${encodeURIComponent('abc"><script>alert(1)</script>')}&type=signup&next=https://evil.com`
      ) as NextRequest;

      const res = await GET(req);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).not.toContain("<script>");
      expect(html).toContain("&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;");
      expect(html).toContain('name="next" value="/chats"');
    });

    it("handles PKCE code exchange successfully and deletes invite cookie only after success", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.exchangeCodeForSession = vi.fn().mockResolvedValue({
        data: { user: { id: "pkce-user" }, session: {} },
        error: null,
      });

      const req = new Request(
        "http://localhost:3000/auth/confirm?code=pkce-auth-code&next=/invite/pkce-token"
      ) as NextRequest;

      const res = await GET(req);
      expect(mockClient.auth.exchangeCodeForSession).toHaveBeenCalledWith("pkce-auth-code");
      expect(getActiveOrganization).toHaveBeenCalledWith(
        mockClient,
        "pkce-user",
        undefined,
        undefined
      );
      expect(mockClient.rpc).not.toHaveBeenCalledWith("claim_pending_org_invitations");
      expect(mockCookieStore.delete).toHaveBeenCalledWith(INVITATION_INTENT_COOKIE_NAME);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe("http://localhost:3000/invite/pkce-token");
    });

    it("does not delete invite cookie when PKCE code exchange fails", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.exchangeCodeForSession = vi.fn().mockResolvedValue({
        data: { user: null, session: null },
        error: { message: "Invalid code" },
      });

      const req = new Request(
        "http://localhost:3000/auth/confirm?code=bad-code&next=/invite/pkce-token"
      ) as NextRequest;

      const res = await GET(req);
      expect(mockCookieStore.delete).not.toHaveBeenCalled();
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/login?error=");
    });

    it("redirects to login when no verification parameters are passed", async () => {
      setupMockAuth();

      const req = new Request("http://localhost:3000/auth/confirm") as NextRequest;

      const res = await GET(req);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/login?error=");
    });
  });

  describe("POST /auth/confirm", () => {
    it("rejects cross-site POST requests with 403 before calling verifyOtp", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.verifyOtp = vi.fn();

      const req = buildPostConfirmRequest(
        { token_hash: "valid-hash", type: "signup", next: "/chats" },
        { "sec-fetch-site": "cross-site", origin: "https://evil.com" }
      );

      const res = await POST(req);
      expect(res.status).toBe(403);
      expect(mockClient.auth.verifyOtp).not.toHaveBeenCalled();
      expect(mockCookieStore.delete).not.toHaveBeenCalled();
    });

    it("verifies OTP on POST and redirects 303 to sanitized next", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
        data: { user: { id: "confirmed-user" }, session: {} },
        error: null,
      });

      const req = buildPostConfirmRequest({
        token_hash: "valid-hash",
        type: "signup",
        next: "/dashboard",
      });

      const res = await POST(req);
      expect(mockClient.auth.verifyOtp).toHaveBeenCalledWith({
        token_hash: "valid-hash",
        type: "signup",
      });
      expect(mockClient.rpc).not.toHaveBeenCalledWith("claim_pending_org_invitations");
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("http://localhost:3000/dashboard");
    });

    it("handles token_hash for password recovery and redirects 303 to /reset-password", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
        data: { user: { id: "reset-user" }, session: {} },
        error: null,
      });

      const req = buildPostConfirmRequest({
        token_hash: "recovery-hash",
        type: "recovery",
        next: "/chats",
      });

      const res = await POST(req);
      expect(mockClient.auth.verifyOtp).toHaveBeenCalledWith({
        token_hash: "recovery-hash",
        type: "recovery",
      });
      expect(getActiveOrganization).not.toHaveBeenCalled();
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("http://localhost:3000/reset-password");
    });

    it("redirects 303 to login with error and preserves invite cookie when verifyOtp fails", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
        data: { user: null, session: null },
        error: { message: "Token has expired" },
      });

      const req = buildPostConfirmRequest({
        token_hash: "expired-hash",
        type: "signup",
        next: "/invite/token-email-confirm",
      });

      const res = await POST(req);
      expect(mockCookieStore.delete).not.toHaveBeenCalled();
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toContain("/login?error=");
    });

    it("deletes invite cookie only after verifyOtp succeeds for invite links", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
        data: { user: { id: "confirmed-invitee" }, session: {} },
        error: null,
      });

      const req = buildPostConfirmRequest({
        token_hash: "valid-hash",
        type: "signup",
        next: "/invite/token-email-confirm",
      });

      const res = await POST(req);
      expect(mockClient.rpc).not.toHaveBeenCalledWith("claim_pending_org_invitations");
      expect(mockCookieStore.delete).toHaveBeenCalledWith(INVITATION_INTENT_COOKIE_NAME);
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe(
        "http://localhost:3000/invite/token-email-confirm"
      );
    });

    it("redirects open-redirect attempts to safe default /chats", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
        data: { user: { id: "user" }, session: {} },
        error: null,
      });

      const req = buildPostConfirmRequest({
        token_hash: "valid-hash",
        type: "signup",
        next: "https://malicious.com",
      });

      const res = await POST(req);
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("http://localhost:3000/chats");
    });

    it("redirects backslash-prefixed open-redirect attempts to safe default /chats", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.verifyOtp = vi.fn().mockResolvedValue({
        data: { user: { id: "user" }, session: {} },
        error: null,
      });

      const req = buildPostConfirmRequest({
        token_hash: "valid-hash",
        type: "signup",
        next: "/\\malicious.com",
      });

      const res = await POST(req);
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("http://localhost:3000/chats");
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

        const req = buildPostConfirmRequest(
          { token_hash: "valid-hash", type: "signup", next: "/chats" },
          {
            "x-forwarded-host": "evil.vercel.app",
            "x-forwarded-proto": "https",
          }
        );

        const res = await POST(req);
        expect(res.status).toBe(303);
        expect(res.headers.get("location")).toBe("https://chat2sell.in/chats");
      } finally {
        if (originalAppUrl === undefined) {
          delete process.env.NEXT_PUBLIC_APP_URL;
        } else {
          process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
        }
      }
    });

    it.each([
      "chat2sell.in/evil",
      "user@chat2sell.in",
      "chat2sell.in?next=evil",
      "chat2sell.in#frag",
    ])(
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

          const req = buildPostConfirmRequest(
            { token_hash: "valid-hash", type: "signup", next: "/chats" },
            {
              "x-forwarded-host": craftedHost,
              "x-forwarded-proto": "https",
            }
          );

          const res = await POST(req);
          expect(res.status).toBe(303);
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

        const req = buildPostConfirmRequest(
          { token_hash: "valid-hash", type: "signup", next: "/chats" },
          {
            "x-forwarded-host": "CHAT2SELL.IN",
            "x-forwarded-proto": "http",
          }
        );

        const res = await POST(req);
        expect(res.status).toBe(303);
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
});

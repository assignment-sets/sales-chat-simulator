import { describe, it, expect, vi, beforeEach } from "vitest";
import { setupMockAuth } from "../../utils/mock-supabase";
import {
  login,
  signup,
  logout,
  requestPasswordReset,
  updatePassword,
  resendVerificationEmail,
  setAccountPassword,
} from "@/app/auth/actions";
import { userHasPassword } from "@/lib/auth/has-password";
import * as rateLimitModule from "@/lib/rate-limit";
import * as tenantModule from "@/lib/tenant";

const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const mockRevalidatePath = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (...args: any[]) => mockRevalidatePath(...args),
}));

const mockCookieStore = {
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
  getAll: vi.fn(),
};

const createDefaultHeaders = () =>
  new Headers({
    host: "localhost:3000",
    "x-forwarded-for": "203.0.113.195",
  });

const mockHeaders = vi.fn(() => Promise.resolve(createDefaultHeaders()));

vi.mock("next/headers", () => ({
  headers: () => mockHeaders(),
  cookies: () => Promise.resolve(mockCookieStore),
}));

describe("app/auth/actions.ts", () => {
  beforeEach(() => {
    mockRedirect.mockClear();
    mockRevalidatePath.mockClear();
    mockCookieStore.get.mockReset();
    mockCookieStore.set.mockReset();
    mockCookieStore.delete.mockReset();
    mockHeaders.mockReset();
    mockHeaders.mockImplementation(() => Promise.resolve(createDefaultHeaders()));
    vi.spyOn(rateLimitModule, "enforceRateLimit").mockResolvedValue({ ok: true });
  });

  describe("login action", () => {
    it("redirects with error if email or password is missing", async () => {
      setupMockAuth();
      const formData = new FormData();
      formData.set("email", "test@saleschat.io");

      await expect(login(formData)).rejects.toThrow("NEXT_REDIRECT:/login?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Please enter email and password"))
      );
    });

    it("redirects with rate limit error when IP limit is exceeded", async () => {
      setupMockAuth();
      vi.spyOn(rateLimitModule, "enforceRateLimit").mockImplementation(async (name) => {
        if (name === "auth.login.ip") {
          return { ok: false, response: null as any };
        }
        return { ok: true };
      });

      const formData = new FormData();
      formData.set("email", "spammer@saleschat.io");
      formData.set("password", "password123");

      await expect(login(formData)).rejects.toThrow("NEXT_REDIRECT:/login?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Too many sign-in attempts"))
      );
    });

    it("redirects with rate limit error when account email limit is exceeded", async () => {
      setupMockAuth();
      vi.spyOn(rateLimitModule, "enforceRateLimit").mockImplementation(async (name) => {
        if (name === "auth.login.email") {
          return { ok: false, response: null as any };
        }
        return { ok: true };
      });

      const formData = new FormData();
      formData.set("email", "target@saleschat.io");
      formData.set("password", "password123");

      await expect(login(formData)).rejects.toThrow("NEXT_REDIRECT:/login?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Too many sign-in attempts for this account"))
      );
    });

    it("redirects with error if signInWithPassword fails", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signInWithPassword = vi.fn().mockResolvedValue({
        data: null,
        error: { message: "Invalid credentials" },
      });

      const formData = new FormData();
      formData.set("email", "bad@saleschat.io");
      formData.set("password", "wrongpass");

      await expect(login(formData)).rejects.toThrow("NEXT_REDIRECT:/login?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Invalid email or password"))
      );
    });

    it("prompts email verification when login fails with unconfirmed email", async () => {
      const { mockClient } = setupMockAuth();
      for (const authError of [
        { code: "email_not_confirmed", message: "Email not confirmed" },
        { message: "Email not confirmed" },
      ]) {
        mockRedirect.mockClear();
        mockClient.auth.signInWithPassword = vi.fn().mockResolvedValue({
          data: null,
          error: authError,
        });

        const formData = new FormData();
        formData.set("email", "unconfirmed@saleschat.io");
        formData.set("password", "ValidPass123!");

        await expect(login(formData)).rejects.toThrow("NEXT_REDIRECT:/login?error=");
        const redirectUrl = mockRedirect.mock.calls[0]?.[0] as string;
        const parsed = new URL(redirectUrl, "http://localhost");
        expect(parsed.pathname).toBe("/login");
        expect(parsed.searchParams.get("error")).toBe(
          "Please verify your email address before signing in. You can resend the link below."
        );
      }
    });

    it("does not invoke claim_pending_org_invitations on successful login", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signInWithPassword = vi.fn().mockResolvedValue({
        data: {
          user: { id: "user-123", email: "rep@saleschat.io" },
          session: { access_token: "fake-jwt" },
        },
        error: null,
      });

      const formData = new FormData();
      formData.set("email", "rep@saleschat.io");
      formData.set("password", "password123");

      await expect(login(formData)).rejects.toThrow("NEXT_REDIRECT:/chats");
      expect(mockClient.rpc).not.toHaveBeenCalledWith("claim_pending_org_invitations");
      expect(mockClient.rpc).not.toHaveBeenCalledWith(
        "claim_pending_org_invitations",
        expect.anything()
      );
      expect(tenantModule.getActiveOrganization).toHaveBeenCalledWith(
        mockClient,
        "user-123",
        "rep@saleschat.io",
        undefined
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");
      expect(mockRedirect).toHaveBeenCalledWith("/chats");
    });

    it("redirects to next invite URL on login without calling claim_pending_org_invitations", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signInWithPassword = vi.fn().mockResolvedValue({
        data: {
          user: { id: "user-123", email: "rep@saleschat.io" },
          session: { access_token: "fake-jwt" },
        },
        error: null,
      });

      const formData = new FormData();
      formData.set("email", "rep@saleschat.io");
      formData.set("password", "password123");
      formData.set("next", "/invite/token-abc-123");

      await expect(login(formData)).rejects.toThrow("NEXT_REDIRECT:/invite/token-abc-123");
      expect(mockClient.rpc).not.toHaveBeenCalledWith("claim_pending_org_invitations");
      expect(mockRedirect).toHaveBeenCalledWith("/invite/token-abc-123");
      expect(mockCookieStore.delete).toHaveBeenCalledWith("saleschat_pending_invite_token");
    });

    it("falls back to saleschat_pending_invite_token cookie when next is default", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signInWithPassword = vi.fn().mockResolvedValue({
        data: {
          user: { id: "user-123", email: "rep@saleschat.io" },
          session: { access_token: "fake-jwt" },
        },
        error: null,
      });

      mockCookieStore.get.mockReturnValue({ value: "cookie-token-999" });

      const formData = new FormData();
      formData.set("email", "rep@saleschat.io");
      formData.set("password", "password123");

      await expect(login(formData)).rejects.toThrow("NEXT_REDIRECT:/invite/cookie-token-999");
      expect(mockClient.rpc).not.toHaveBeenCalledWith("claim_pending_org_invitations");
      expect(mockRedirect).toHaveBeenCalledWith("/invite/cookie-token-999");
      expect(mockCookieStore.delete).toHaveBeenCalledWith("saleschat_pending_invite_token");
    });
  });

  describe("signup action", () => {
    it("redirects with error if email or password is missing", async () => {
      setupMockAuth();
      const formData = new FormData();
      formData.set("email", "new@saleschat.io");

      await expect(signup(formData)).rejects.toThrow("NEXT_REDIRECT:/register?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Please enter email and password"))
      );
    });

    it("redirects with error if password does not meet complexity requirements", async () => {
      setupMockAuth();
      const formData = new FormData();
      formData.set("email", "new@saleschat.io");
      formData.set("password", "weakpass");

      await expect(signup(formData)).rejects.toThrow("NEXT_REDIRECT:/register?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Password must contain at least one uppercase letter."))
      );
    });

    it("redirects with rate limit error when signup limit is exceeded", async () => {
      setupMockAuth();
      vi.spyOn(rateLimitModule, "enforceRateLimit").mockImplementation(async (name) => {
        if (name === "auth.signup.ip") {
          return { ok: false, response: null as any };
        }
        return { ok: true };
      });

      const formData = new FormData();
      formData.set("email", "new@saleschat.io");
      formData.set("password", "SecurePass123!");

      await expect(signup(formData)).rejects.toThrow("NEXT_REDIRECT:/register?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Too many accounts created from this network"))
      );
    });

    it("redirects to login with generic verification message when email is already registered (anti-enumeration)", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signUp = vi.fn().mockResolvedValue({
        data: null,
        error: { message: "User already registered" },
      });

      const formData = new FormData();
      formData.set("email", "exists@saleschat.io");
      formData.set("password", "SecurePass123!");

      await expect(signup(formData)).rejects.toThrow("NEXT_REDIRECT:/login?message=");
      const redirectUrl = mockRedirect.mock.calls[0]?.[0] as string;
      expect(redirectUrl).toContain(
        encodeURIComponent("Check your email to verify your account before signing in.")
      );
      expect(redirectUrl).not.toContain("already");
    });

    it("redirects to login with generic verification message when signUp returns obfuscated user (identities: []) for existing OAuth account", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signUp = vi.fn().mockResolvedValue({
        data: {
          user: { id: "obfuscated-user", email: "oauth@saleschat.io", identities: [] },
          session: null,
        },
        error: null,
      });

      const formData = new FormData();
      formData.set("email", "oauth@saleschat.io");
      formData.set("password", "SecurePass123!");

      await expect(signup(formData)).rejects.toThrow("NEXT_REDIRECT:/login?message=");
      const redirectUrl = mockRedirect.mock.calls[0]?.[0] as string;
      expect(redirectUrl).toContain(
        encodeURIComponent("Check your email to verify your account before signing in.")
      );
      expect(redirectUrl).not.toContain("already exists");
      expect(redirectUrl).not.toContain("Google");
    });

    it("signs out an unexpected signup session without claiming invitations", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signUp = vi.fn().mockResolvedValue({
        data: { user: { id: "new-user", email: "fresh@saleschat.io" }, session: { access_token: "fake-jwt" } },
        error: null,
      });
      const formData = new FormData();
      formData.set("email", "fresh@saleschat.io");
      formData.set("password", "SecurePass123!");
      await expect(signup(formData)).rejects.toThrow("NEXT_REDIRECT:/login?message=");
      expect(mockClient.auth.signOut).toHaveBeenCalled();
      expect(mockClient.rpc).not.toHaveBeenCalled();
      expect(mockClient.auth.signInWithPassword).not.toHaveBeenCalled();
      expect(mockRedirect).toHaveBeenCalledWith(expect.stringContaining(encodeURIComponent("Check your email to verify your account before signing in.")));
    });

    it("redirects to login when email confirmation is required without invoking claim_pending_org_invitations", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signUp = vi.fn().mockResolvedValue({
        data: {
          user: { id: "unconfirmed-user", email: "unconfirmed@saleschat.io" },
          session: null, // No session until email verified
        },
        error: null,
      });
      mockClient.auth.signInWithPassword = vi.fn().mockResolvedValue({
        data: { user: null, session: null },
        error: { message: "Email not confirmed" },
      });

      const formData = new FormData();
      formData.set("email", "unconfirmed@saleschat.io");
      formData.set("password", "SecurePass123!");

      await expect(signup(formData)).rejects.toThrow("NEXT_REDIRECT:/login?message=");
      expect(mockClient.rpc).not.toHaveBeenCalledWith("claim_pending_org_invitations");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Check your email to verify your account before signing in."))
      );
    });

    it("does not attempt automatic sign-in when signup returns no session", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signUp = vi.fn().mockResolvedValue({
        data: { user: { id: "unconfirmed-user", email: "unconfirmed@saleschat.io" }, session: null }, error: null,
      });
      const formData = new FormData();
      formData.set("email", "unconfirmed@saleschat.io");
      formData.set("password", "SecurePass123!");
      await expect(signup(formData)).rejects.toThrow("NEXT_REDIRECT:/login?message=");
      expect(mockClient.auth.signInWithPassword).not.toHaveBeenCalled();
      expect(mockClient.rpc).not.toHaveBeenCalled();
    });

    it("preserves invitation intent while waiting for signup verification", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signUp = vi.fn().mockResolvedValue({
        data: { user: { id: "new-user", email: "fresh@saleschat.io" }, session: { access_token: "fake-jwt" } }, error: null,
      });
      mockCookieStore.get.mockReturnValue({ value: "cookie-signup-token" });
      const formData = new FormData();
      formData.set("email", "fresh@saleschat.io");
      formData.set("password", "SecurePass123!");
      await expect(signup(formData)).rejects.toThrow("NEXT_REDIRECT:/login?message=");
      expect(mockRedirect).toHaveBeenCalledWith(expect.stringContaining("next=%2Finvite%2Fcookie-signup-token"));
      expect(mockCookieStore.delete).not.toHaveBeenCalled();
      expect(mockClient.rpc).not.toHaveBeenCalled();
    });

    it("preserves next in emailRedirectTo and login redirect when confirmation is required", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signUp = vi.fn().mockResolvedValue({
        data: {
          user: { id: "unconfirmed-user", email: "unconfirmed@saleschat.io" },
          session: null,
        },
        error: null,
      });
      mockClient.auth.signInWithPassword = vi.fn().mockResolvedValue({
        data: { user: null, session: null },
        error: { message: "Email not confirmed" },
      });

      const formData = new FormData();
      formData.set("email", "unconfirmed@saleschat.io");
      formData.set("password", "SecurePass123!");
      formData.set("next", "/invite/token-confirm-789");

      await expect(signup(formData)).rejects.toThrow("NEXT_REDIRECT:/login?message=");
      expect(mockClient.auth.signUp).toHaveBeenCalledWith(
        expect.objectContaining({
          options: expect.objectContaining({
            emailRedirectTo: expect.stringContaining("next=%2Finvite%2Ftoken-confirm-789"),
          }),
        })
      );
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining("next=%2Finvite%2Ftoken-confirm-789")
      );
    });
  });

  describe("requestPasswordReset action", () => {
    it("redirects with error if email is missing", async () => {
      setupMockAuth();
      const formData = new FormData();

      await expect(requestPasswordReset(formData)).rejects.toThrow(
        "NEXT_REDIRECT:/forgot-password?error="
      );
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Please enter your email address"))
      );
    });

    it("redirects with rate limit error when reset request limit is exceeded", async () => {
      setupMockAuth();
      vi.spyOn(rateLimitModule, "enforceRateLimit").mockImplementation(async (name) => {
        if (name === "auth.reset.ip") {
          return { ok: false, response: null as any };
        }
        return { ok: true };
      });

      const formData = new FormData();
      formData.set("email", "reset@saleschat.io");

      await expect(requestPasswordReset(formData)).rejects.toThrow(
        "NEXT_REDIRECT:/forgot-password?error="
      );
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Too many password reset requests"))
      );
    });

    it("enforces per-email rate limit and throttles gracefully without calling resetPasswordForEmail", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.resetPasswordForEmail = vi.fn();
      const rlSpy = vi
        .spyOn(rateLimitModule, "enforceRateLimit")
        .mockImplementation(async (name) => {
          if (name === "auth.reset.email") {
            return { ok: false, response: null as any };
          }
          return { ok: true };
        });

      const formData = new FormData();
      formData.set("email", "Target@SalesChat.io");

      await expect(requestPasswordReset(formData)).rejects.toThrow("NEXT_REDIRECT:/login?message=");
      expect(rlSpy).toHaveBeenCalledWith("auth.reset.email", "email:target@saleschat.io");
      expect(mockClient.auth.resetPasswordForEmail).not.toHaveBeenCalled();
    });

    it("calls resetPasswordForEmail and redirects to login with confirmation message", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.resetPasswordForEmail = vi.fn().mockResolvedValue({
        data: {},
        error: null,
      });

      const formData = new FormData();
      formData.set("email", "reset@saleschat.io");

      await expect(requestPasswordReset(formData)).rejects.toThrow("NEXT_REDIRECT:/login?message=");
      expect(mockClient.auth.resetPasswordForEmail).toHaveBeenCalledWith(
        "reset@saleschat.io",
        expect.objectContaining({
          redirectTo: expect.stringContaining("/auth/confirm?next=/reset-password"),
        })
      );
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("password reset link has been sent"))
      );
    });
  });

  describe("updatePassword action", () => {
    it("redirects with rate limit error when password update limit is exceeded", async () => {
      setupMockAuth();
      vi.spyOn(rateLimitModule, "enforceRateLimit").mockImplementation(async (name) => {
        if (name === "auth.password_update.ip") {
          return { ok: false, response: null as any };
        }
        return { ok: true };
      });

      const formData = new FormData();
      formData.set("password", "NewSecret123!");
      formData.set("confirmPassword", "NewSecret123!");

      await expect(updatePassword(formData)).rejects.toThrow("NEXT_REDIRECT:/reset-password?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Too many password update attempts"))
      );
    });

    it("enforces per-user rate limit auth.password_update.user before updating password", async () => {
      const { mockClient } = setupMockAuth({ userId: "user-reset-limited" });
      mockClient.auth.updateUser = vi.fn();
      const rlSpy = vi
        .spyOn(rateLimitModule, "enforceRateLimit")
        .mockImplementation(async (name) => {
          if (name === "auth.password_update.user") {
            return { ok: false, response: null as any };
          }
          return { ok: true };
        });

      const formData = new FormData();
      formData.set("password", "NewSecret123!");
      formData.set("confirmPassword", "NewSecret123!");

      await expect(updatePassword(formData)).rejects.toThrow("NEXT_REDIRECT:/reset-password?error=");
      expect(rlSpy).toHaveBeenCalledWith("auth.password_update.user", "u:user-reset-limited");
      expect(mockClient.auth.updateUser).not.toHaveBeenCalled();
    });

    it("redirects with error if passwords do not match or are missing", async () => {
      setupMockAuth();
      const formData = new FormData();
      formData.set("password", "NewSecret123!");
      formData.set("confirmPassword", "MismatchSecret123!");

      await expect(updatePassword(formData)).rejects.toThrow("NEXT_REDIRECT:/reset-password?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Passwords do not match"))
      );
    });

    it("redirects with error if password does not meet complexity requirements", async () => {
      setupMockAuth();
      const formData = new FormData();
      formData.set("password", "123");
      formData.set("confirmPassword", "123");

      await expect(updatePassword(formData)).rejects.toThrow("NEXT_REDIRECT:/reset-password?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Password must be at least 8 characters"))
      );
    });

    it("redirects with error if user session has expired", async () => {
      setupMockAuth(null);
      const formData = new FormData();
      formData.set("password", "NewSecret123!");
      formData.set("confirmPassword", "NewSecret123!");

      await expect(updatePassword(formData)).rejects.toThrow("NEXT_REDIRECT:/login?error=");
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Your password reset session has expired"))
      );
    });

    it("updates password, revokes other sessions, and redirects to /chats on success", async () => {
      const { mockClient } = setupMockAuth({ userId: "user-reset-123" });
      mockClient.auth.updateUser = vi.fn().mockResolvedValue({
        data: { user: { id: "user-reset-123" } },
        error: null,
      });

      const formData = new FormData();
      formData.set("password", "NewSecret123!");
      formData.set("confirmPassword", "NewSecret123!");

      await expect(updatePassword(formData)).rejects.toThrow("NEXT_REDIRECT:/chats?message=");
      expect(mockClient.auth.updateUser).toHaveBeenCalledWith({
        password: "NewSecret123!",
        data: { has_password: true },
      });
      expect(mockClient.auth.signOut).toHaveBeenCalledWith({ scope: "others" });
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Password updated successfully!"))
      );
    });

    it("warns without failing password update when signOut(others) returns an error", async () => {
      const { mockClient } = setupMockAuth({ userId: "user-reset-123" });
      mockClient.auth.updateUser = vi.fn().mockResolvedValue({
        data: { user: { id: "user-reset-123" } },
        error: null,
      });
      mockClient.auth.signOut = vi.fn().mockResolvedValue({
        error: { message: "Session revocation failed" },
      });
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      try {
        const formData = new FormData();
        formData.set("password", "NewSecret123!");
        formData.set("confirmPassword", "NewSecret123!");

        await expect(updatePassword(formData)).rejects.toThrow("NEXT_REDIRECT:/chats?message=");
        expect(mockClient.auth.signOut).toHaveBeenCalledWith({ scope: "others" });
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("revoke other sessions"),
          "Session revocation failed"
        );
        expect(mockRedirect).toHaveBeenCalledWith(
          expect.stringContaining(encodeURIComponent("Password updated successfully!"))
        );
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("does not revoke other sessions when updateUser fails", async () => {
      const { mockClient } = setupMockAuth({ userId: "user-reset-123" });
      mockClient.auth.updateUser = vi.fn().mockResolvedValue({
        data: { user: null },
        error: { message: "Unexpected auth error" },
      });

      const formData = new FormData();
      formData.set("password", "NewSecret123!");
      formData.set("confirmPassword", "NewSecret123!");

      await expect(updatePassword(formData)).rejects.toThrow("NEXT_REDIRECT:/reset-password?error=");
      expect(mockClient.auth.signOut).not.toHaveBeenCalled();
    });
  });

  describe("resendVerificationEmail action", () => {
    it("redirects with error if email is missing", async () => {
      setupMockAuth();
      const formData = new FormData();

      await expect(resendVerificationEmail(formData)).rejects.toThrow(
        "NEXT_REDIRECT:/resend-verification?error="
      );
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Please enter your email address"))
      );
    });

    it("redirects with rate limit error when resend limit is exceeded", async () => {
      setupMockAuth();
      vi.spyOn(rateLimitModule, "enforceRateLimit").mockImplementation(async (name) => {
        if (name === "auth.verify.ip") {
          return { ok: false, response: null as any };
        }
        return { ok: true };
      });

      const formData = new FormData();
      formData.set("email", "verify@saleschat.io");

      await expect(resendVerificationEmail(formData)).rejects.toThrow(
        "NEXT_REDIRECT:/resend-verification?error="
      );
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("Too many verification requests"))
      );
    });

    it("enforces per-email rate limit auth.verify.email without calling auth.resend", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.resend = vi.fn();
      const rlSpy = vi
        .spyOn(rateLimitModule, "enforceRateLimit")
        .mockImplementation(async (name) => {
          if (name === "auth.verify.email") {
            return { ok: false, response: null as any };
          }
          return { ok: true };
        });

      const formData = new FormData();
      formData.set("email", "Verify@SalesChat.io");

      await expect(resendVerificationEmail(formData)).rejects.toThrow(
        "NEXT_REDIRECT:/login?message="
      );
      expect(rlSpy).toHaveBeenCalledWith("auth.verify.email", "email:verify@saleschat.io");
      expect(mockClient.auth.resend).not.toHaveBeenCalled();
    });

    it("calls auth.resend and redirects to login with message", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.resend = vi.fn().mockResolvedValue({
        data: {},
        error: null,
      });

      const formData = new FormData();
      formData.set("email", "verify@saleschat.io");

      await expect(resendVerificationEmail(formData)).rejects.toThrow(
        "NEXT_REDIRECT:/login?message="
      );
      expect(mockClient.auth.resend).toHaveBeenCalledWith({
        type: "signup",
        email: "verify@saleschat.io",
        options: {
          emailRedirectTo: expect.stringContaining("/auth/confirm"),
        },
      });
      expect(mockRedirect).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("verification link has been sent"))
      );
    });
  });

  describe("logout action", () => {
    it("signs out, clears active org and invite intent cookies, and redirects to /login", async () => {
      const { mockClient } = setupMockAuth();

      await expect(logout()).rejects.toThrow("NEXT_REDIRECT:/login");
      expect(mockClient.auth.signOut).toHaveBeenCalled();
      expect(mockCookieStore.delete).toHaveBeenCalledWith("saleschat_active_org_id");
      expect(mockCookieStore.delete).toHaveBeenCalledWith("saleschat_pending_invite_token");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");
      expect(mockRedirect).toHaveBeenCalledWith("/login");
    });
  });

  describe("setAccountPassword action", () => {
    it("rejects mismatched passwords", async () => {
      const res = await setAccountPassword("SecurePass123!", "Different123!");
      expect(res).toEqual({ success: false, error: "Passwords do not match." });
    });

    it("rejects weak passwords", async () => {
      const res = await setAccountPassword("weak", "weak");
      expect(res.success).toBe(false);
    });

    it("sets password, sets has_password metadata, and revokes other sessions for authenticated user", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.updateUser = vi.fn().mockResolvedValue({ error: null });

      const res = await setAccountPassword("SecurePass123!", "SecurePass123!");
      expect(res).toEqual({ success: true });
      expect(mockClient.auth.updateUser).toHaveBeenCalledWith({
        password: "SecurePass123!",
        data: { has_password: true },
      });
      expect(mockClient.auth.signOut).toHaveBeenCalledWith({ scope: "others" });
      expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");
    });

    it("warns without failing setAccountPassword when signOut(others) returns an error", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.updateUser = vi.fn().mockResolvedValue({ error: null });
      mockClient.auth.signOut = vi.fn().mockResolvedValue({
        error: { message: "Network timeout revoking sessions" },
      });
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      try {
        const res = await setAccountPassword("SecurePass123!", "SecurePass123!");
        expect(res).toEqual({ success: true });
        expect(mockClient.auth.signOut).toHaveBeenCalledWith({ scope: "others" });
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("revoke other sessions"),
          "Network timeout revoking sessions"
        );
        expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("prompts re-login when Supabase requires recent authentication", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.updateUser = vi.fn().mockResolvedValue({
        error: { message: "Password update requires reauthentication" },
      });

      const res = await setAccountPassword("SecurePass123!", "SecurePass123!");
      expect(res.success).toBe(false);
      expect(res.error).toContain("sign out and sign back in");
      expect(mockClient.auth.signOut).not.toHaveBeenCalled();
    });

    it("enforces per-user rate limit auth.password_update.user in setAccountPassword", async () => {
      const { mockClient } = setupMockAuth({ userId: "user-setpw-limited" });
      mockClient.auth.updateUser = vi.fn();
      const rlSpy = vi
        .spyOn(rateLimitModule, "enforceRateLimit")
        .mockImplementation(async (name) => {
          if (name === "auth.password_update.user") {
            return { ok: false, response: null as any };
          }
          return { ok: true };
        });

      const res = await setAccountPassword("SecurePass123!", "SecurePass123!");
      expect(res).toEqual({
        success: false,
        error: "Too many password update attempts. Please try again later.",
      });
      expect(rlSpy).toHaveBeenCalledWith("auth.password_update.user", "u:user-setpw-limited");
      expect(mockClient.auth.updateUser).not.toHaveBeenCalled();
    });
  });

  describe("trusted client IP extraction", () => {
    it("prefers x-vercel-forwarded-for, then x-real-ip, then rightmost x-forwarded-for entry", async () => {
      const { mockClient } = setupMockAuth();
      mockClient.auth.signInWithPassword = vi.fn().mockResolvedValue({
        data: null,
        error: { message: "Invalid credentials" },
      });
      const rlSpy = vi
        .spyOn(rateLimitModule, "enforceRateLimit")
        .mockResolvedValue({ ok: true });

      mockHeaders.mockResolvedValueOnce(
        new Headers({
          "x-vercel-forwarded-for": "198.51.100.1, 10.0.0.1",
          "x-real-ip": "198.51.100.2",
          "x-forwarded-for": "1.2.3.4, 198.51.100.3",
        })
      );
      const fd1 = new FormData();
      fd1.set("email", "a@saleschat.io");
      fd1.set("password", "wrong");
      await expect(login(fd1)).rejects.toThrow("NEXT_REDIRECT");
      expect(rlSpy).toHaveBeenCalledWith("auth.login.ip", "ip:198.51.100.1");

      mockHeaders.mockResolvedValueOnce(
        new Headers({
          "x-real-ip": "198.51.100.2",
          "x-forwarded-for": "1.2.3.4, 198.51.100.3",
        })
      );
      await expect(login(fd1)).rejects.toThrow("NEXT_REDIRECT");
      expect(rlSpy).toHaveBeenCalledWith("auth.login.ip", "ip:198.51.100.2");

      mockHeaders.mockResolvedValueOnce(
        new Headers({
          "x-forwarded-for": "1.2.3.4, 198.51.100.3",
        })
      );
      await expect(login(fd1)).rejects.toThrow("NEXT_REDIRECT");
      expect(rlSpy).toHaveBeenCalledWith("auth.login.ip", "ip:198.51.100.3");
    });
  });

  describe("userHasPassword helper", () => {
    it("returns true when user has email identity or has_password metadata", () => {
      expect(userHasPassword({ identities: [{ provider: "email" } as any], user_metadata: {} })).toBe(true);
      expect(userHasPassword({ identities: [{ provider: "google" } as any], user_metadata: { has_password: true } })).toBe(true);
    });

    it("returns false for OAuth-only user without has_password metadata", () => {
      expect(userHasPassword({ identities: [{ provider: "google" } as any], user_metadata: {} })).toBe(false);
      expect(userHasPassword(null)).toBe(false);
    });
  });

  describe("origin resolution for auth redirects", () => {
    it("prefers NEXT_PUBLIC_APP_URL over request host header in requestPasswordReset", async () => {
      const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;
      process.env.NEXT_PUBLIC_APP_URL = "https://chat2sell.in/ignored-path";

      try {
        const { mockClient } = setupMockAuth();
        mockClient.auth.resetPasswordForEmail = vi.fn().mockResolvedValue({ error: null });

        const formData = new FormData();
        formData.set("email", "alice@chat2sell.in");

        await expect(requestPasswordReset(formData)).rejects.toThrow("NEXT_REDIRECT:/login?message=");
        expect(mockClient.auth.resetPasswordForEmail).toHaveBeenCalledWith("alice@chat2sell.in", {
          redirectTo: "https://chat2sell.in/auth/confirm?next=/reset-password",
        });
      } finally {
        if (originalAppUrl === undefined) {
          delete process.env.NEXT_PUBLIC_APP_URL;
        } else {
          process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
        }
      }
    });

    it.each(["chat2sell.in/evil", "user@chat2sell.in", "chat2sell.in?next=evil", "chat2sell.in#frag"])(
      "rejects crafted host header %s and falls back to safe origin",
      async (craftedHost) => {
        const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;
        delete process.env.NEXT_PUBLIC_APP_URL;
        mockHeaders.mockResolvedValue(
          new Headers({
            "x-forwarded-host": craftedHost,
            "x-forwarded-proto": "https",
            "x-forwarded-for": "203.0.113.195",
          })
        );

        try {
          const { mockClient } = setupMockAuth();
          mockClient.auth.resetPasswordForEmail = vi.fn().mockResolvedValue({ error: null });

          const formData = new FormData();
          formData.set("email", "alice@chat2sell.in");

          await expect(requestPasswordReset(formData)).rejects.toThrow(
            "NEXT_REDIRECT:/login?message="
          );
          expect(mockClient.auth.resetPasswordForEmail).toHaveBeenCalledWith("alice@chat2sell.in", {
            redirectTo: "http://localhost:3000/auth/confirm?next=/reset-password",
          });
        } finally {
          if (originalAppUrl === undefined) {
            delete process.env.NEXT_PUBLIC_APP_URL;
          } else {
            process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
          }
        }
      }
    );

    it("forces https in production even when x-forwarded-proto is http", async () => {
      const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;
      delete process.env.NEXT_PUBLIC_APP_URL;
      vi.stubEnv("NODE_ENV", "production");
      mockHeaders.mockResolvedValue(
        new Headers({
          "x-forwarded-host": "CHAT2SELL.IN",
          "x-forwarded-proto": "http",
          "x-forwarded-for": "203.0.113.195",
        })
      );

      try {
        const { mockClient } = setupMockAuth();
        mockClient.auth.resetPasswordForEmail = vi.fn().mockResolvedValue({ error: null });

        const formData = new FormData();
        formData.set("email", "alice@chat2sell.in");

        await expect(requestPasswordReset(formData)).rejects.toThrow(
          "NEXT_REDIRECT:/login?message="
        );
        expect(mockClient.auth.resetPasswordForEmail).toHaveBeenCalledWith("alice@chat2sell.in", {
          redirectTo: "https://chat2sell.in/auth/confirm?next=/reset-password",
        });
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

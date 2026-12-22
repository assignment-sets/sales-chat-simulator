"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers, cookies } from "next/headers";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  ACTIVE_ORG_COOKIE_NAME,
  INVITATION_INTENT_COOKIE_NAME,
  getActiveOrganization,
} from "@/lib/tenant";
import {
  validatePassword,
  PASSWORD_REQUIREMENT_HINT,
} from "@/lib/validation/password";
import { sanitizeRelativeRedirect as sanitizeRedirect } from "@/lib/security/redirect";

function buildAuthRedirectUrl(
  path: "/login" | "/register",
  params: { error?: string; message?: string; next?: string | null; email?: string | null }
): string {
  const parts: string[] = [];
  if (params.error) parts.push(`error=${encodeURIComponent(params.error)}`);
  if (params.message) parts.push(`message=${encodeURIComponent(params.message)}`);
  if (params.next && params.next !== "/chats") parts.push(`next=${encodeURIComponent(params.next)}`);
  if (params.email) parts.push(`email=${encodeURIComponent(params.email)}`);
  return parts.length > 0 ? `${path}?${parts.join("&")}` : path;
}

async function getClientIp(): Promise<string> {
  try {
    const reqHeaders = await headers();
    if (!reqHeaders) return "127.0.0.1";

    const vercelForwarded = reqHeaders.get("x-vercel-forwarded-for");
    if (vercelForwarded) {
      const first = vercelForwarded.split(",")[0]?.trim();
      if (first) return first;
    }

    const realIp = reqHeaders.get("x-real-ip")?.trim();
    if (realIp) {
      return realIp;
    }

    const forwarded = reqHeaders.get("x-forwarded-for");
    if (forwarded) {
      const parts = forwarded
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        return parts[parts.length - 1];
      }
    }

    return "127.0.0.1";
  } catch {
    return "127.0.0.1";
  }
}

const CANONICAL_PRODUCTION_ORIGIN = "https://chat2sell.in";
const TRUSTED_AUTH_HOSTS = new Set(["chat2sell.in", "www.chat2sell.in"]);
const LOCAL_DEV_HOSTS = new Set(["localhost", "127.0.0.1"]);

function getConfiguredAppOrigin(): string | null {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) return null;
  try {
    const parsed = new URL(appUrl);
    if (parsed.host && (parsed.protocol === "http:" || parsed.protocol === "https:")) {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed NEXT_PUBLIC_APP_URL
  }
  return null;
}

function parseTrustedAuthHost(hostHeader: string): string | null {
  try {
    const parsed = new URL(`https://${hostHeader}`);
    if (
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (TRUSTED_AUTH_HOSTS.has(hostname)) {
      return parsed.host;
    }
    if (process.env.NODE_ENV !== "production" && LOCAL_DEV_HOSTS.has(hostname)) {
      return parsed.host;
    }
  } catch {
    return null;
  }
  return null;
}

async function getRequestOrigin(): Promise<string> {
  const configuredOrigin = getConfiguredAppOrigin();
  if (configuredOrigin) {
    return configuredOrigin;
  }

  try {
    const reqHeaders = await headers();
    const host = reqHeaders?.get("x-forwarded-host") || reqHeaders?.get("host");
    const proto =
      reqHeaders?.get("x-forwarded-proto") ||
      (process.env.NODE_ENV === "production" ? "https" : "http");
    const trustedHost = host ? parseTrustedAuthHost(host) : null;
    if (trustedHost) {
      const safeProto = proto === "http" && process.env.NODE_ENV !== "production" ? "http" : "https";
      return `${safeProto}://${trustedHost}`;
    }
  } catch {
    // fallback
  }

  return process.env.NODE_ENV === "production"
    ? CANONICAL_PRODUCTION_ORIGIN
    : "http://localhost:3000";
}

async function revokeOtherSessions(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  context: string
): Promise<void> {
  const { error: signOutError } = await supabase.auth.signOut({ scope: "others" });
  if (signOutError) {
    console.warn(`[Auth] Failed to revoke other sessions after ${context}:`, signOutError.message);
  }
}

export async function login(formData: FormData) {
  const email = (formData.get("email") as string)?.trim() || "";
  const password = formData.get("password") as string;
  const rawNext = (formData.get("next") as string)?.trim() || null;

  if (!email || !password) {
    redirect(
      buildAuthRedirectUrl("/login", {
        error: "Please enter email and password",
        next: rawNext,
        email,
      })
    );
  }

  const clientIp = await getClientIp();
  const ipLimit = await enforceRateLimit("auth.login.ip", `ip:${clientIp}`);
  if (!ipLimit.ok) {
    redirect(
      buildAuthRedirectUrl("/login", {
        error: "Too many sign-in attempts. Please try again in a few moments.",
        next: rawNext,
        email,
      })
    );
  }

  const emailLimit = await enforceRateLimit("auth.login.email", `email:${email.toLowerCase()}`);
  if (!emailLimit.ok) {
    redirect(
      buildAuthRedirectUrl("/login", {
        error: "Too many sign-in attempts for this account. Please try again later or reset your password.",
        next: rawNext,
        email,
      })
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    const isUnconfirmed =
      error.code === "email_not_confirmed" ||
      error.message.toLowerCase().includes("email not confirmed");

    redirect(
      buildAuthRedirectUrl("/login", {
        error: isUnconfirmed
          ? "Please verify your email address before signing in. You can resend the link below."
          : "Invalid email or password",
        next: rawNext,
        email,
      })
    );
  }

  if (data?.user?.id) {
    const userName =
      (data.user.user_metadata?.full_name as string) ||
      (data.user.user_metadata?.name as string) ||
      undefined;
    await getActiveOrganization(supabase, data.user.id, data.user.email, userName);
  }

  let nextTarget = sanitizeRedirect(rawNext);

  // If next is default, check for short-lived intent cookie
  const cookieStore = await cookies();
  if (nextTarget === "/chats") {
    const intentToken = cookieStore.get(INVITATION_INTENT_COOKIE_NAME)?.value?.trim();
    if (intentToken) {
      nextTarget = `/invite/${encodeURIComponent(intentToken)}`;
    }
  }

  if (nextTarget.startsWith("/invite/")) {
    cookieStore.delete(INVITATION_INTENT_COOKIE_NAME);
  }

  revalidatePath("/", "layout");
  redirect(nextTarget);
}

export async function signInWithGoogle(rawNext?: string) {
  const origin = await getRequestOrigin();
  const nextTarget = sanitizeRedirect(rawNext);
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(nextTarget)}`,
      queryParams: {
        access_type: "offline",
        prompt: "consent",
      },
    },
  });

  if (error || !data.url) {
    redirect(
      buildAuthRedirectUrl("/login", {
        error: error?.message || "Failed to initiate Google sign-in",
        next: rawNext,
      })
    );
  }

  redirect(data.url);
}

export async function signup(formData: FormData) {
  const email = (formData.get("email") as string)?.trim() || "";
  const password = formData.get("password") as string;
  const fullName = (formData.get("fullName") as string)?.trim();
  const rawNext = (formData.get("next") as string)?.trim() || null;

  if (!email || !password) {
    redirect(
      buildAuthRedirectUrl("/register", {
        error: "Please enter email and password",
        next: rawNext,
        email,
      })
    );
  }

  const passwordValidation = validatePassword(password);
  if (!passwordValidation.isValid) {
    redirect(
      buildAuthRedirectUrl("/register", {
        error: passwordValidation.errors[0] || PASSWORD_REQUIREMENT_HINT,
        next: rawNext,
        email,
      })
    );
  }

  const clientIp = await getClientIp();
  const ipLimit = await enforceRateLimit("auth.signup.ip", `ip:${clientIp}`);
  if (!ipLimit.ok) {
    redirect(
      buildAuthRedirectUrl("/register", {
        error: "Too many accounts created from this network. Please try again later.",
        next: rawNext,
        email,
      })
    );
  }

  const defaultName = fullName || email.split("@")[0];
  const origin = await getRequestOrigin();
  let nextTarget = sanitizeRedirect(rawNext);

  const cookieStore = await cookies();
  if (nextTarget === "/chats") {
    const intentToken = cookieStore.get(INVITATION_INTENT_COOKIE_NAME)?.value?.trim();
    if (intentToken) {
      nextTarget = `/invite/${encodeURIComponent(intentToken)}`;
    }
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: defaultName,
        name: defaultName,
      },
      emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(nextTarget)}`,
    },
  });

  if (error) {
    if (error.message.toLowerCase().includes("already registered")) {
      redirect(
        buildAuthRedirectUrl("/login", {
          message: "Check your email to verify your account before signing in.",
          next: nextTarget,
          email,
        })
      );
    }

    let msg = error.message;
    if (
      msg.toLowerCase().includes("at least") ||
      msg.toLowerCase().includes("weak") ||
      msg.toLowerCase().includes("password")
    ) {
      msg = PASSWORD_REQUIREMENT_HINT;
    }
    redirect(
      buildAuthRedirectUrl("/register", {
        error: msg,
        next: rawNext,
        email,
      })
    );
  }

  // Supabase returns an obfuscated user with empty identities[] when an
  // account (e.g. Google OAuth) already exists for this email and confirmations are on.
  // Return the exact same verification prompt as a fresh signup to prevent email enumeration.
  if (
    data?.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    redirect(
      buildAuthRedirectUrl("/login", {
        message: "Check your email to verify your account before signing in.",
        next: nextTarget,
        email,
      })
    );
  }

  // Signup never authorizes workspace access, even if hosted Auth settings drift.
  if (data?.session) {
    await supabase.auth.signOut({ scope: "local" });
  }

  redirect(
    buildAuthRedirectUrl("/login", {
      message: "Check your email to verify your account before signing in.",
      next: nextTarget,
      email,
    })
  );
}

export async function requestPasswordReset(formData: FormData) {
  const email = (formData.get("email") as string)?.trim();

  if (!email) {
    redirect("/forgot-password?error=" + encodeURIComponent("Please enter your email address"));
  }

  const clientIp = await getClientIp();
  const ipLimit = await enforceRateLimit("auth.reset.ip", `ip:${clientIp}`);
  if (!ipLimit.ok) {
    redirect(
      "/forgot-password?error=" +
        encodeURIComponent("Too many password reset requests. Please try again in 15 minutes.")
    );
  }

  const emailLimit = await enforceRateLimit("auth.reset.email", `email:${email.toLowerCase()}`);
  if (!emailLimit.ok) {
    // Return the same generic success message to prevent email enumeration while stopping email flooding
    redirect(
      "/login?message=" +
        encodeURIComponent("If an account exists with this email, a password reset link has been sent.")
    );
  }

  const origin = await getRequestOrigin();
  const supabase = await createServerSupabaseClient();

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm?next=/reset-password`,
  });

  if (error) {
    console.error("[Auth] resetPasswordForEmail error:", error.message);
  }

  // Always redirect with a generic message to prevent email enumeration
  redirect(
    "/login?message=" +
      encodeURIComponent("If an account exists with this email, a password reset link has been sent.")
  );
}

export async function updatePassword(formData: FormData) {
  const password = formData.get("password") as string;
  const confirmPassword = formData.get("confirmPassword") as string;

  if (!password || !confirmPassword) {
    redirect("/reset-password?error=" + encodeURIComponent("Please fill in all password fields"));
  }

  const passwordValidation = validatePassword(password);
  if (!passwordValidation.isValid) {
    redirect(
      "/reset-password?error=" +
        encodeURIComponent(passwordValidation.errors[0] || PASSWORD_REQUIREMENT_HINT)
    );
  }

  if (password !== confirmPassword) {
    redirect("/reset-password?error=" + encodeURIComponent("Passwords do not match"));
  }

  const clientIp = await getClientIp();
  const ipLimit = await enforceRateLimit("auth.password_update.ip", `ip:${clientIp}`);
  if (!ipLimit.ok) {
    redirect(
      "/reset-password?error=" +
        encodeURIComponent("Too many password update attempts. Please try again later.")
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect(
      "/login?error=" +
        encodeURIComponent("Your password reset session has expired. Please request a new link.")
    );
  }

  const userLimit = await enforceRateLimit("auth.password_update.user", `u:${user.id}`);
  if (!userLimit.ok) {
    redirect(
      "/reset-password?error=" +
        encodeURIComponent("Too many password update attempts. Please try again later.")
    );
  }

  const { error } = await supabase.auth.updateUser({
    password,
    data: { has_password: true },
  });

  if (error) {
    let msg = error.message;
    if (
      msg.toLowerCase().includes("at least") ||
      msg.toLowerCase().includes("weak") ||
      msg.toLowerCase().includes("password")
    ) {
      msg = PASSWORD_REQUIREMENT_HINT;
    }
    redirect(`/reset-password?error=${encodeURIComponent(msg)}`);
  }

  await revokeOtherSessions(supabase, "password update");

  revalidatePath("/", "layout");
  redirect("/chats?message=" + encodeURIComponent("Password updated successfully!"));
}

export async function resendVerificationEmail(formData: FormData) {
  const email = (formData.get("email") as string)?.trim();

  if (!email) {
    redirect("/resend-verification?error=" + encodeURIComponent("Please enter your email address"));
  }

  const clientIp = await getClientIp();
  const ipLimit = await enforceRateLimit("auth.verify.ip", `ip:${clientIp}`);
  if (!ipLimit.ok) {
    redirect(
      "/resend-verification?error=" +
        encodeURIComponent("Too many verification requests. Please try again in 15 minutes.")
    );
  }

  const emailLimit = await enforceRateLimit("auth.verify.email", `email:${email.toLowerCase()}`);
  if (!emailLimit.ok) {
    // Return the same generic success message to prevent email enumeration while stopping email flooding
    redirect(
      "/login?message=" +
        encodeURIComponent("If your email is registered and unverified, a new verification link has been sent.")
    );
  }

  const origin = await getRequestOrigin();
  const supabase = await createServerSupabaseClient();

  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: `${origin}/auth/confirm`,
    },
  });

  if (error) {
    console.error("[Auth] resend error:", error.message);
  }

  // Generic message to avoid email enumeration
  redirect(
    "/login?message=" +
      encodeURIComponent("If your email is registered and unverified, a new verification link has been sent.")
  );
}

export async function logout() {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  try {
    const cookieStore = await cookies();
    cookieStore.delete(ACTIVE_ORG_COOKIE_NAME);
    cookieStore.delete(INVITATION_INTENT_COOKIE_NAME);
  } catch {
    // Safe fallback if cookies() context is unavailable
  }
  revalidatePath("/", "layout");
  redirect("/login");
}

export async function updateProfile(fullName: string) {
  const cleanName = fullName.trim();
  if (!cleanName) {
    return { success: false, error: "Full name cannot be empty" };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Not authenticated" };
  }

  const { error } = await supabase.auth.updateUser({
    data: {
      full_name: cleanName,
      name: cleanName,
    },
  });

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/", "layout");
  return { success: true };
}

export async function setAccountPassword(password: string, confirmPassword: string) {
  if (!password || !confirmPassword) {
    return { success: false, error: "Please fill in both password fields." };
  }

  const passwordValidation = validatePassword(password);
  if (!passwordValidation.isValid) {
    return {
      success: false,
      error: passwordValidation.errors[0] || PASSWORD_REQUIREMENT_HINT,
    };
  }

  if (password !== confirmPassword) {
    return { success: false, error: "Passwords do not match." };
  }

  const clientIp = await getClientIp();
  const ipLimit = await enforceRateLimit("auth.password_update.ip", `ip:${clientIp}`);
  if (!ipLimit.ok) {
    return {
      success: false,
      error: "Too many password update attempts. Please try again later.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Not authenticated" };
  }

  const userLimit = await enforceRateLimit("auth.password_update.user", `u:${user.id}`);
  if (!userLimit.ok) {
    return {
      success: false,
      error: "Too many password update attempts. Please try again later.",
    };
  }

  // ponytail: relies on active session; if secure_password_change rejects stale sessions (>24h), prompt re-login instead of building a custom nonce flow.
  const { error } = await supabase.auth.updateUser({
    password,
    data: { has_password: true },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("reauthentication") || msg.includes("recent")) {
      return {
        success: false,
        error: "For security, please sign out and sign back in before setting your password.",
      };
    }
    return {
      success: false,
      error: msg.includes("password") ? PASSWORD_REQUIREMENT_HINT : error.message,
    };
  }

  await revokeOtherSessions(supabase, "setting account password");

  revalidatePath("/", "layout");
  return { success: true };
}

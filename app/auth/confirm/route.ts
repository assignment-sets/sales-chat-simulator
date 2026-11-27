import { type EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { INVITATION_INTENT_COOKIE_NAME } from "@/lib/tenant";
import { sanitizeRelativeRedirect } from "@/lib/security/redirect";

function resolveConfirmRedirectOrigin(request: NextRequest, fallbackOrigin: string): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    try {
      const parsed = new URL(appUrl);
      if (parsed.host && (parsed.protocol === "http:" || parsed.protocol === "https:")) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed NEXT_PUBLIC_APP_URL
    }
  }

  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost && process.env.NODE_ENV !== "development") {
    try {
      const parsed = new URL(`https://${forwardedHost}`);
      if (
        !parsed.username &&
        !parsed.password &&
        parsed.pathname === "/" &&
        !parsed.search &&
        !parsed.hash
      ) {
        const hostname = parsed.hostname.toLowerCase();
        if (hostname === "chat2sell.in" || hostname === "www.chat2sell.in") {
          const forwardedProto =
            request.headers.get("x-forwarded-proto") === "http" &&
            process.env.NODE_ENV !== "production"
              ? "http"
              : "https";
          return `${forwardedProto}://${parsed.host}`;
        }
      }
    } catch {
      // Ignore malformed x-forwarded-host
    }
  }

  return fallbackOrigin;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next") || "";

  const redirectOrigin = resolveConfirmRedirectOrigin(request, origin);

  let targetPath = rawNext;
  const cookieStore = await cookies();
  if (!targetPath || targetPath === "/chats") {
    const intentToken = cookieStore.get(INVITATION_INTENT_COOKIE_NAME)?.value?.trim();
    if (intentToken) {
      targetPath = `/invite/${encodeURIComponent(intentToken)}`;
    }
  }

  // Sanitize next redirect target to prevent open-redirect vulnerabilities
  const next = sanitizeRelativeRedirect(targetPath);

  if (next.startsWith("/invite/")) {
    cookieStore.delete(INVITATION_INTENT_COOKIE_NAME);
  }

  const supabase = await createServerSupabaseClient();

  // 1. Handle token_hash (email OTP verification links)
  if (token_hash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash,
      type,
    });

    if (!error) {
      // For password recovery, route to the password reset page
      if (type === "recovery") {
        return NextResponse.redirect(`${redirectOrigin}/reset-password`);
      }

      return NextResponse.redirect(`${redirectOrigin}${next}`);
    }

    console.error("[AuthConfirm] verifyOtp failed:", error.message);
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=${encodeURIComponent("Verification link is invalid or has expired")}`
    );
  }

  // 2. Handle PKCE code exchange
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (rawNext === "/reset-password") {
        return NextResponse.redirect(`${redirectOrigin}/reset-password`);
      }

      return NextResponse.redirect(`${redirectOrigin}${next}`);
    }

    console.error("[AuthConfirm] exchangeCodeForSession failed:", error.message);
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=${encodeURIComponent("Authentication link is invalid or has expired")}`
    );
  }

  return NextResponse.redirect(
    `${redirectOrigin}/login?error=${encodeURIComponent("Missing verification parameters")}`
  );
}

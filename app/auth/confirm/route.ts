import { type EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { INVITATION_INTENT_COOKIE_NAME, getActiveOrganization } from "@/lib/tenant";
import { sanitizeRelativeRedirect } from "@/lib/security/redirect";
import { verifyCsrf } from "@/lib/security/csrf";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildConfirmationHtml(params: {
  tokenHash: string;
  type: EmailOtpType;
  next: string;
}): string {
  const escapedTokenHash = escapeHtml(params.tokenHash);
  const escapedType = escapeHtml(params.type);
  const escapedNext = escapeHtml(params.next);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Confirm Verification — Chat2Sell</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #09090b; color: #fafafa; margin: 0; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 24px; }
    .card { background: #18181b; border: 1px solid #27272a; border-radius: 12px; max-width: 420px; width: 100%; padding: 32px; box-sizing: border-box; text-align: center; }
    h1 { font-size: 20px; font-weight: 600; margin: 0 0 12px; }
    p { font-size: 14px; color: #a1a1aa; line-height: 1.5; margin: 0 0 24px; }
    button { background: #fafafa; color: #09090b; border: none; border-radius: 8px; padding: 12px 20px; font-size: 14px; font-weight: 600; cursor: pointer; width: 100%; }
    button:hover { background: #e4e4e7; }
  </style>
</head>
<body>
  <main class="card">
    <h1>Confirm your request</h1>
    <p>Click the button below to complete verification and continue to Chat2Sell.</p>
    <form method="POST" action="/auth/confirm">
      <input type="hidden" name="token_hash" value="${escapedTokenHash}" />
      <input type="hidden" name="type" value="${escapedType}" />
      <input type="hidden" name="next" value="${escapedNext}" />
      <button type="submit">Continue to Chat2Sell</button>
    </form>
  </main>
</body>
</html>`;
}

async function resolveNextTarget(
  rawNext: string,
  cookieStore: Awaited<ReturnType<typeof cookies>>
): Promise<string> {
  let targetPath = rawNext;
  if (!targetPath || targetPath === "/chats") {
    const intentToken = cookieStore.get(INVITATION_INTENT_COOKIE_NAME)?.value?.trim();
    if (intentToken) {
      targetPath = `/invite/${encodeURIComponent(intentToken)}`;
    }
  }
  return sanitizeRelativeRedirect(targetPath);
}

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
  const cookieStore = await cookies();
  let invitePath: string | undefined;
  if (type === "invite" && token_hash) {
    try {
      const destination = new URL(rawNext);
      if (
        destination.origin === redirectOrigin &&
        !destination.username &&
        !destination.password &&
        /^\/invite\/[0-9a-f]{64}$/.test(destination.pathname)
      ) {
        invitePath = destination.pathname;
      }
    } catch {
      // A relative path is already handled by the common redirect sanitizer.
    }
  } else if (type === "signup" && token_hash) {
    try {
      const destination = new URL(rawNext);
      if (
        destination.origin === redirectOrigin &&
        !destination.username &&
        !destination.password &&
        destination.pathname === "/auth/confirm"
      ) {
        const nestedNext = destination.searchParams.get("next");
        if (nestedNext) {
          invitePath = nestedNext;
        }
      }
    } catch {
      // Relative path or malformed URL is handled by sanitizeRelativeRedirect below.
    }
  }
  const next = await resolveNextTarget(invitePath ?? rawNext, cookieStore);

  // 1. Handle token_hash (email OTP verification links) via confirmation interstitial
  //    to prevent prefetch/scanner consumption and cross-site login CSRF.
  if (token_hash && type) {
    const html = buildConfirmationHtml({
      tokenHash: token_hash,
      type,
      next,
    });

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, max-age=0, must-revalidate",
      },
    });
  }

  // 2. Handle PKCE code exchange
  if (code) {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (rawNext === "/reset-password") {
        return NextResponse.redirect(`${redirectOrigin}/reset-password`);
      }

      if (data?.user?.id) {
        const userName =
          (data.user.user_metadata?.full_name as string) ||
          (data.user.user_metadata?.name as string) ||
          undefined;
        await getActiveOrganization(supabase, data.user.id, data.user.email, userName);
      }

      if (next.startsWith("/invite/")) {
        cookieStore.delete(INVITATION_INTENT_COOKIE_NAME);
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

export async function POST(request: NextRequest) {
  const csrf = verifyCsrf(request);
  if (!csrf.valid) {
    return NextResponse.json(
      { error: csrf.error || "Cross-site request blocked" },
      { status: 403 }
    );
  }

  const { origin } = new URL(request.url);
  const redirectOrigin = resolveConfirmRedirectOrigin(request, origin);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=${encodeURIComponent("Missing verification parameters")}`,
      { status: 303 }
    );
  }

  const rawTokenHash = formData.get("token_hash");
  const rawType = formData.get("type");
  const rawNext = formData.get("next");

  const token_hash = typeof rawTokenHash === "string" ? rawTokenHash.trim() : "";
  const type = typeof rawType === "string" ? (rawType.trim() as EmailOtpType) : null;
  const rawNextStr = typeof rawNext === "string" ? rawNext : "";

  if (!token_hash || !type) {
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=${encodeURIComponent("Missing verification parameters")}`,
      { status: 303 }
    );
  }

  const cookieStore = await cookies();
  const next = await resolveNextTarget(rawNextStr, cookieStore);

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash,
    type,
  });

  if (!error) {
    if (type === "recovery") {
      return NextResponse.redirect(`${redirectOrigin}/reset-password`, {
        status: 303,
      });
    }

    if (data?.user?.id) {
      const userName =
        (data.user.user_metadata?.full_name as string) ||
        (data.user.user_metadata?.name as string) ||
        undefined;
      await getActiveOrganization(supabase, data.user.id, data.user.email, userName);
    }

    if (next.startsWith("/invite/")) {
      cookieStore.delete(INVITATION_INTENT_COOKIE_NAME);
    }

    return NextResponse.redirect(`${redirectOrigin}${next}`, { status: 303 });
  }

  console.error("[AuthConfirm] verifyOtp failed:", error.message);
  return NextResponse.redirect(
    `${redirectOrigin}/login?error=${encodeURIComponent("Verification link is invalid or has expired")}`,
    { status: 303 }
  );
}

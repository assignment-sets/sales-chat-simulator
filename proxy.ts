import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";
import { verifyCsrf } from "@/lib/security/csrf";

const MUTATING_METHODS = ["POST", "PUT", "PATCH", "DELETE"];
const CSRF_EXEMPT_PREFIXES = ["/api/payments/webhook"];

function isCsrfExemptPath(pathname: string): boolean {
  return CSRF_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Enforce CSRF defense on mutating API routes (except signature-authenticated webhooks)
  if (
    pathname.startsWith("/api/") &&
    !isCsrfExemptPath(pathname) &&
    MUTATING_METHODS.includes(request.method)
  ) {
    const csrf = verifyCsrf(request);
    if (!csrf.valid) {
      return NextResponse.json(
        {
          error: {
            message: "Cross-site request forbidden",
            code: "FORBIDDEN",
          },
        },
        { status: 403 }
      );
    }
  }

  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Always run proxy on /api/* paths (even if the path ends with an image extension),
     * and match all other paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - images/assets extensions outside /api/
     */
    "/api/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

/**
 * CSRF Defense Utility
 *
 * Enforces Origin and Sec-Fetch-Site validation on state-changing HTTP requests
 * in alignment with OWASP Cross-Site Request Forgery Prevention Cheat Sheet.
 */

export interface CsrfValidationResult {
  valid: boolean;
  error?: string;
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Parses an HTTP(S) URL or Origin string into its normalized lowercase `.origin`
 * (`scheme://host[:port]`), returning `null` for missing, malformed, or non-HTTP(S) values.
 */
function parseHttpOrigin(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  try {
    const parsed = new URL(value);
    if (!parsed.host || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Validates incoming state-changing requests against CSRF attacks.
 *
 * 1. Rejects immediately if `Sec-Fetch-Site` is `'cross-site'`.
 * 2. Builds `allowedOrigins` (full normalized `.origin`, scheme + host) from
 *    `request.url` and `NEXT_PUBLIC_APP_URL` without trusting `X-Forwarded-Host`.
 * 3. When `Origin` is present, validates its normalized `.origin` is in `allowedOrigins`.
 * 4. When `Origin` is absent and `Referer` is present, validates its normalized `.origin`
 *    is in `allowedOrigins`.
 * 5. When both `Origin` and `Referer` are absent, fails closed unless
 *    `Sec-Fetch-Site` is `'same-origin'`.
 */
export function verifyCsrf(request: Request): CsrfValidationResult {
  const method = request.method.toUpperCase();
  if (!MUTATING_METHODS.has(method)) {
    return { valid: true };
  }

  const headers = request.headers;

  // 1. Sec-Fetch-Site check
  // Set by modern browsers automatically and cannot be spoofed by JavaScript.
  const secFetchSite = headers.get("sec-fetch-site")?.toLowerCase().trim();
  if (secFetchSite === "cross-site") {
    return { valid: false, error: "Cross-site request blocked" };
  }

  // 2. Trusted origins from request.url and NEXT_PUBLIC_APP_URL only (never X-Forwarded-Host)
  const allowedOrigins = new Set<string>();
  const requestOrigin = parseHttpOrigin(request.url);
  if (requestOrigin) {
    allowedOrigins.add(requestOrigin);
  }
  const appOrigin = parseHttpOrigin(process.env.NEXT_PUBLIC_APP_URL);
  if (appOrigin) {
    allowedOrigins.add(appOrigin);
  }

  // 3. Origin header check
  const origin = headers.get("origin");
  if (origin !== null) {
    const parsedOrigin = parseHttpOrigin(origin);
    if (!parsedOrigin) {
      return { valid: false, error: "Malformed origin header" };
    }
    if (!allowedOrigins.has(parsedOrigin)) {
      return { valid: false, error: "Origin mismatch" };
    }
    return { valid: true };
  }

  // 4. Referer fallback check (when Origin header is absent)
  const referer = headers.get("referer");
  if (referer !== null) {
    const parsedRefererOrigin = parseHttpOrigin(referer);
    if (!parsedRefererOrigin) {
      return { valid: false, error: "Malformed referer header" };
    }
    if (!allowedOrigins.has(parsedRefererOrigin)) {
      return { valid: false, error: "Referer mismatch" };
    }
    return { valid: true };
  }

  // 5. Fail closed when both Origin and Referer are absent unless browser asserts same-origin
  if (secFetchSite === "same-origin") {
    return { valid: true };
  }

  return { valid: false, error: "Missing origin or referer header" };
}

/**
 * Resolves a trusted application origin for building server-generated links
 * (e.g., invitation `redirectTo` URLs) without trusting raw `Origin` or
 * `X-Forwarded-Host` headers.
 *
 * 1. Prefers `NEXT_PUBLIC_APP_URL` (normalized to `.origin`) when configured.
 * 2. Otherwise falls back to `request.url`'s origin, only accepting an `Origin`
 *    header if it is a valid http(s) URL whose normalized `.origin` matches `request.url`'s.
 */
export function resolveTrustedAppOrigin(request: Request): string {
  const appOrigin = parseHttpOrigin(process.env.NEXT_PUBLIC_APP_URL);
  if (appOrigin) {
    return appOrigin;
  }

  const reqOrigin = parseHttpOrigin(request.url);
  const headerOrigin = parseHttpOrigin(request.headers.get("origin"));
  if (headerOrigin && reqOrigin && headerOrigin === reqOrigin) {
    return headerOrigin;
  }

  return reqOrigin || "http://localhost:3000";
}

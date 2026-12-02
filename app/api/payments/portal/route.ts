import { NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { createAdminSupabaseClient } from "@/utils/supabase/admin";
import { getDodoClient } from "@/lib/dodo/client";
import { resolveExplicitOrganization } from "@/lib/tenant";
import { requireOrganizationWriteAccess } from "@/lib/organization-write-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  apiError,
  apiSuccess,
  badRequest,
  forbidden,
  unauthorized,
  internalError,
} from "@/lib/api-response";
import { sanitizeRelativeRedirect } from "@/lib/security/redirect";

export interface CreatePortalBody {
  organization_id?: unknown;
  returnUrl?: unknown;
  sendEmail?: unknown;
}

const CANONICAL_PRODUCTION_ORIGIN = "https://chat2sell.in";

function isLocalDevHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === "localhost" || normalized === "127.0.0.1";
}

function isAllowedReturnProtocol(parsed: URL, isProduction: boolean): boolean {
  if (parsed.protocol === "https:") {
    return !(isProduction && isLocalDevHost(parsed.hostname));
  }
  return !isProduction && parsed.protocol === "http:" && isLocalDevHost(parsed.hostname);
}

function resolveConfiguredAppOrigin(isProduction: boolean): string | null {
  const rawAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!rawAppUrl) {
    return null;
  }

  try {
    const parsed = new URL(rawAppUrl);
    if (!parsed.username && !parsed.password && isAllowedReturnProtocol(parsed, isProduction)) {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed NEXT_PUBLIC_APP_URL
  }

  return null;
}

function resolveFallbackOrigin(
  request: NextRequest,
  configuredOrigin: string | null,
  isProduction: boolean
): string {
  if (configuredOrigin) {
    return configuredOrigin;
  }

  const rawReqOrigin = request.nextUrl?.origin;
  if (rawReqOrigin) {
    try {
      const parsedReq = new URL(rawReqOrigin);
      if (isAllowedReturnProtocol(parsedReq, isProduction)) {
        if (!isProduction) {
          return parsedReq.origin;
        }
        const host = parsedReq.hostname.toLowerCase();
        if (host === "chat2sell.in" || host === "www.chat2sell.in") {
          return parsedReq.origin;
        }
      }
    } catch {
      // Ignore malformed request origin
    }
  }

  return CANONICAL_PRODUCTION_ORIGIN;
}

function resolveReturnUrl(request: NextRequest, rawReturnUrl?: unknown): string {
  const isProduction = process.env.NODE_ENV === "production";
  const configuredOrigin = resolveConfiguredAppOrigin(isProduction);
  const origin = resolveFallbackOrigin(request, configuredOrigin, isProduction);
  const defaultUrl = `${origin}/dashboard`;

  if (typeof rawReturnUrl !== "string" || !rawReturnUrl.trim()) {
    return defaultUrl;
  }

  const trimmed = rawReturnUrl.trim();

  // Allow safe relative URLs starting with /
  const safeRelativePath = sanitizeRelativeRedirect(trimmed, "");
  if (safeRelativePath) {
    return `${origin}${safeRelativePath}`;
  }

  // Allow full URLs only if they satisfy scheme/host constraints and match allowed origin
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password || !isAllowedReturnProtocol(parsed, isProduction)) {
      return defaultUrl;
    }

    if (configuredOrigin) {
      if (
        parsed.origin === configuredOrigin ||
        (!isProduction && parsed.protocol === "http:" && isLocalDevHost(parsed.hostname))
      ) {
        return parsed.toString();
      }
      return defaultUrl;
    }

    const host = parsed.hostname.toLowerCase();
    if (
      parsed.origin === origin ||
      (parsed.protocol === "https:" && (host === "chat2sell.in" || host === "www.chat2sell.in")) ||
      (!isProduction && parsed.protocol === "http:" && isLocalDevHost(host))
    ) {
      return parsed.toString();
    }
  } catch {
    // Malformed URL, fall back to safe default
  }

  return defaultUrl;
}

export async function POST(request: NextRequest) {
  // 1. Authenticate user session
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return unauthorized("Authentication required");
  }

  // 2. Rate limit portal creations to protect against abuse
  const rateLimit = await enforceRateLimit("payments.portal.user", `u:${user.id}`);
  if (!rateLimit.ok) {
    return rateLimit.response;
  }

  // 3. Parse request body (organization_id is required)
  let body: CreatePortalBody = {};
  try {
    const text = await request.text();
    if (text && text.trim().length > 0) {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return badRequest("Invalid JSON body", undefined, "payments/portal");
      }
      body = parsed as CreatePortalBody;
    }
  } catch (err) {
    return badRequest("Invalid JSON body", err, "payments/portal");
  }

  // 4. Resolve explicit organization tenant context
  const orgResult = await resolveExplicitOrganization(supabase, user.id, body.organization_id);
  if (!orgResult.ok) {
    return apiError(orgResult.error, orgResult.status, undefined, "payments/portal");
  }

  const { organization, role } = orgResult;

  // 5. Enforce RBAC: only owner and admin can access billing management
  if (role !== "owner" && role !== "admin") {
    return forbidden("Only workspace owners and administrators can access billing management");
  }

  const writeDenied = await requireOrganizationWriteAccess(supabase, organization.id);
  if (writeDenied) return writeDenied;

  // 6. Resolve Dodo customer ID via admin client (billing IDs are restricted from authenticated SELECT)
  const adminSupabase = createAdminSupabaseClient();
  if (!adminSupabase) {
    return internalError(
      "Billing configuration is temporarily unavailable. Please try again later.",
      new Error("createAdminSupabaseClient returned null during portal customer verification"),
      "payments/portal"
    );
  }

  let customerId = organization.dodo_customer_id?.trim() || null;

  if (!customerId) {
    const { data: orgRow } = await adminSupabase
      .from("organizations")
      .select("dodo_customer_id")
      .eq("id", organization.id)
      .maybeSingle();

    if (orgRow?.dodo_customer_id?.trim()) {
      customerId = orgRow.dodo_customer_id.trim();
    }
  }

  if (!customerId) {
    const { data: subRow } = await adminSupabase
      .from("dodo_subscriptions")
      .select("customer_id")
      .eq("organization_id", organization.id)
      .not("customer_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (subRow?.customer_id?.trim()) {
      customerId = subRow.customer_id.trim();
    }
  }

  if (!customerId) {
    return badRequest(
      "No billing account exists for this workspace. Please subscribe to a plan first.",
      undefined,
      "payments/portal"
    );
  }

  // 7. Verify Dodo customer ID is strictly isolated to this workspace

  const [orgMatchesRes, subMatchesRes] = await Promise.all([
    adminSupabase
      .from("organizations")
      .select("id")
      .eq("dodo_customer_id", customerId)
      .limit(2),
    adminSupabase
      .from("dodo_subscriptions")
      .select("organization_id")
      .eq("customer_id", customerId)
      .limit(10),
  ]);

  if (orgMatchesRes.error || subMatchesRes.error) {
    return internalError(
      "Failed to verify workspace billing profile. Please try again later.",
      orgMatchesRes.error ?? subMatchesRes.error,
      "payments/portal"
    );
  }

  const orgRows = Array.isArray(orgMatchesRes.data) ? orgMatchesRes.data : [];
  const subRows = Array.isArray(subMatchesRes.data) ? subMatchesRes.data : [];
  const linkedOrgIds = new Set<string>();
  for (const row of orgRows) {
    if (row?.id) linkedOrgIds.add(row.id);
  }
  for (const row of subRows) {
    if (row?.organization_id) linkedOrgIds.add(row.organization_id);
  }

  const hasForeignOrg = Array.from(linkedOrgIds).some((id) => id !== organization.id);
  if (orgRows.length > 1 || hasForeignOrg) {
    return apiError(
      "This workspace's billing customer profile conflicts with another workspace. Please contact support.",
      409,
      {
        organizationId: organization.id,
        customerId,
        linkedOrgIds: Array.from(linkedOrgIds),
      },
      "payments/portal"
    );
  }

  const returnUrl = resolveReturnUrl(request, body.returnUrl);
  const sendEmail = body.sendEmail === true;

  // 8. Invoke Dodo Payments SDK to generate customer portal session
  try {
    const client = getDodoClient();
    const session = await client.customers.customerPortal.create(customerId, {
      return_url: returnUrl,
      ...(sendEmail ? { send_email: true } : {}),
    });

    if (!session.link) {
      throw new Error("Dodo Payments returned a customer portal session without a link");
    }

    return apiSuccess({
      portalUrl: session.link,
    });
  } catch (err: unknown) {
    console.error("[Dodo Portal] Failed to create customer portal session:", err);
    return internalError(
      "Failed to open billing portal. Please try again later.",
      err,
      "payments/portal"
    );
  }
}

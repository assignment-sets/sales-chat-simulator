import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { POST as checkout } from "@/app/api/payments/checkout/route";
import { POST as portal } from "@/app/api/payments/portal/route";
import { POST as webhook } from "@/app/api/payments/webhook/route";
import { ACTIVE_ORG_COOKIE_NAME, type OrgRole } from "@/lib/tenant";
import { cookieStore, DODO_WEBHOOK_KEY, mockHttp, setSession, SUPABASE_URL } from "./support";

const appOrigin = "https://saleschat.test";
const dodoOrigin = "https://test.dodopayments.com";
const productId = "pdt_0NrCqCw137x2o5PtfWW3E";
const organizationId = "7be93012-9cd0-4b4d-90ae-29b375543b12";
const user = {
  id: "7da3b5bf-535a-4d18-8db6-d559e3d9b2f2",
  email: "owner@example.test",
  aud: "authenticated",
  app_metadata: {},
  user_metadata: { full_name: "Billing Owner" },
  created_at: "2026-01-01T00:00:00.000Z",
};

function membership(
  role: OrgRole,
  organization: { id: string; name: string; plan_tier: string }
) {
  return {
    user_id: user.id,
    organization_id: organization.id,
    role,
    organization,
  };
}

function post(path: string, payload: unknown) {
  return new NextRequest(`${appOrigin}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

function signedWebhook(payload: unknown, tampered = false) {
  const id = "evt_billing_integration";
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const body = JSON.stringify(payload);
  const signature = createHmac("sha256", Buffer.from(DODO_WEBHOOK_KEY.slice("whsec_".length), "base64"))
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");

  return new NextRequest(`${appOrigin}/api/payments/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${signature}`,
    },
    body: tampered ? `${body}\n` : body,
  });
}

describe("workspace billing", () => {
  it("turns a checkout into a workspace subscription and opens its billing portal", async () => {
    const workspace = {
      id: organizationId,
      name: "Sales team",
      plan_tier: "starter",
      dodo_customer_id: null as string | null,
      dodo_subscription_id: null as string | null,
    };
    const otherWorkspace = {
      id: "2f5d02fa-6769-4472-816a-1c1dc6cf7d0b",
      name: "Personal",
      plan_tier: "starter",
    };
    const customerId = "cus_billing_integration";
    const subscriptionId = "sub_billing_integration";
    let checkoutPayload: Record<string, unknown> | undefined;
    let subscription: Record<string, unknown> | undefined;
    let portalQuery: URLSearchParams | undefined;
    let checkoutCalls = 0;
    const sessionUser = setSession(user);
    cookieStore.set(ACTIVE_ORG_COOKIE_NAME, workspace.id);

    mockHttp(async (request) => {
      const url = new URL(request.url);
      const { method } = request;
      if (url.origin === dodoOrigin) {
        expect(request.headers.get("authorization")).toBe(
          `Bearer ${process.env.DODO_PAYMENTS_API_KEY}`
        );
        if (method === "POST" && url.pathname === "/checkouts") {
          checkoutCalls++;
          checkoutPayload = await request.json();
          return Response.json({
            checkout_url: "https://checkout.example.test/session",
            session_id: "checkout_integration",
          });
        }
        if (method === "POST" && url.pathname === `/customers/${customerId}/customer-portal/session`) {
          portalQuery = url.searchParams;
          return Response.json({ link: "https://portal.example.test/session" });
        }
      }

      if (url.origin === SUPABASE_URL) {
        if (method === "GET" && url.pathname === "/auth/v1/user") {
          return Response.json(sessionUser);
        }
        if (method === "GET" && url.pathname === "/rest/v1/organization_members") {
          expect(url.searchParams.get("user_id")).toBe(`eq.${user.id}`);
          return Response.json([
            membership("owner", otherWorkspace),
            membership("admin", workspace),
          ]);
        }
        if (url.pathname === "/rest/v1/organizations") {
          expect(request.headers.get("authorization")).toBe(`Bearer ${process.env.SUPABASE_SECRET_KEY}`);
          if (method === "GET") {
            const [key, value] = (["id", "dodo_subscription_id", "dodo_customer_id"] as const)
              .map((key) => [key, url.searchParams.get(key)] as const)
              .find(([, value]) => value !== null) ?? [];
            if (!key) return;
            const ownedValue = workspace[key];
            return Response.json(ownedValue && value === `eq.${ownedValue}` ? [workspace] : []);
          }
        }
        if (url.pathname === "/rest/v1/dodo_subscriptions") {
          const orgFilter = url.searchParams.get("organization_id");
          if (method === "GET" && orgFilter) {
            expect(orgFilter).toBe(`eq.${workspace.id}`);
            expect(url.searchParams.get("status")).toBe("eq.active");
            return Response.json(subscription ? [subscription] : []);
          }
          if (method === "GET") {
            if (url.searchParams.has("customer_id")) {
              expect(url.searchParams.get("customer_id")).toBe(`eq.${customerId}`);
            } else {
              expect(url.searchParams.get("id")).toBe(`eq.${subscriptionId}`);
            }
            return Response.json(subscription ? [subscription] : []);
          }
        }
        if (method === "POST" && url.pathname === "/rest/v1/rpc/get_my_org_entitlements") {
          return Response.json([{ organization_id: workspace.id, effective_plan_tier: workspace.plan_tier }]);
        }
        if (method === "POST" && url.pathname === "/rest/v1/rpc/can_write_organization") {
          expect(await request.json()).toEqual({ target_org_id: workspace.id });
          return Response.json(true);
        }
        if (method === "POST" && url.pathname === "/rest/v1/rpc/reserve_workspace_checkout") {
          expect(request.headers.get("authorization")).toBe(`Bearer ${process.env.SUPABASE_SECRET_KEY}`);
          expect(await request.json()).toEqual({ target_org_id: workspace.id, target_user_id: user.id });
          return new Response(null, { status: 204 });
        }
        if (method === "POST" && url.pathname === "/rest/v1/rpc/apply_dodo_subscription_event") {
          expect(request.headers.get("authorization")).toBe(`Bearer ${process.env.SUPABASE_SECRET_KEY}`);
          const body = await request.json();
          expect(body).toMatchObject({
            target_org_id: workspace.id,
            target_subscription_id: subscriptionId,
            event_at: "2026-01-15T10:00:00.123456Z",
            subscription_changes: { status: "active", plan_tier: "team" },
            link_customer_id: customerId,
          });
          subscription = body.initial_subscription;
          Object.assign(workspace, {
            plan_tier: body.subscription_changes.plan_tier,
            dodo_customer_id: body.link_customer_id,
            dodo_subscription_id: body.target_subscription_id,
          });
          return Response.json("applied");
        }
      }

      return undefined;
    });

    const checkoutRequest = {
      organization_id: workspace.id,
      tier: "team",
      currency: "INR",
      returnUrl: "https://untrusted.example.test/checkout",
    };
    const started = await checkout(post("/api/payments/checkout", checkoutRequest));
    expect(started.status).toBe(200);
    expect(await started.json()).toEqual({
      checkoutUrl: "https://checkout.example.test/session",
      sessionId: "checkout_integration",
    });
    const metadata = {
      organization_id: workspace.id,
      user_id: user.id,
      target_tier: "team",
    };
    expect(checkoutPayload).toMatchObject({
      product_cart: [{ product_id: productId, quantity: 1 }],
      customer: { email: user.email, name: "Billing Owner" },
      billing_currency: "INR",
      billing_address: { country: "IN" },
      feature_flags: { always_create_new_customer: true },
      metadata,
      return_url: `${appOrigin}/dashboard`,
    });

    const activation = await webhook(signedWebhook({
      type: "subscription.active",
      timestamp: "2026-01-15T10:00:00.123456Z",
      data: {
        metadata: checkoutPayload?.metadata,
        product_id: productId,
        subscription_id: subscriptionId,
        customer: { customer_id: customerId },
      },
    }));
    expect(activation.status).toBe(200);
    expect(await activation.json()).toMatchObject({
      received: true,
      result: {
        handled: true,
        action: "subscription_activated",
        organizationId: workspace.id,
      },
    });
    expect(subscription).toMatchObject({
      id: subscriptionId,
      organization_id: workspace.id,
      customer_id: customerId,
      status: "active",
      plan_tier: "team",
    });
    expect(workspace).toMatchObject({
      plan_tier: "team",
      dodo_customer_id: customerId,
      dodo_subscription_id: subscriptionId,
    });

    const duplicateCheckout = await checkout(post("/api/payments/checkout", checkoutRequest));
    expect(duplicateCheckout.status).toBe(400);
    expect(await duplicateCheckout.json()).toMatchObject({
      error: expect.stringContaining("already has an active team subscription"),
    });
    expect(checkoutCalls).toBe(1);

    const opened = await portal(post("/api/payments/portal", {
      organization_id: workspace.id,
      returnUrl: "/pricing",
      sendEmail: true,
    }));
    expect(opened.status).toBe(200);
    expect(await opened.json()).toEqual({ portalUrl: "https://portal.example.test/session" });
    expect(portalQuery?.get("return_url")).toBe(`${appOrigin}/pricing`);
    expect(portalQuery?.get("send_email")).toBe("true");
  });

  it.each([
    { action: "checkout", handler: checkout, payload: { tier: "team" } },
    { action: "portal", handler: portal, payload: {} },
  ])("denies a workspace member access to $action", async ({ action, handler, payload }) => {
    const sessionUser = setSession(user);
    mockHttp((request) => {
      const url = new URL(request.url);
      if (request.method === "GET" && url.origin === SUPABASE_URL) {
        if (url.pathname === "/auth/v1/user") return Response.json(sessionUser);
        if (url.pathname === "/rest/v1/organization_members") {
          return Response.json([
            membership("member", { id: organizationId, name: "Sales team", plan_tier: "starter" }),
          ]);
        }
      }
      return undefined;
    });

    const response = await handler(post(`/api/payments/${action}`, {
      organization_id: organizationId,
      ...payload,
    }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("Only workspace owners and administrators"),
    });
  });

  it("rejects a signed webhook whose request body was modified", async () => {
    const request = signedWebhook({
      type: "subscription.active",
      data: { metadata: { organization_id: organizationId } },
    }, true);

    const response = await webhook(request);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Invalid webhook signature" });
  });
});

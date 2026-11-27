import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { getDodoClient } from "@/lib/dodo/client";
import { createAdminSupabaseClient } from "@/utils/supabase/admin";
import { getRedisClient } from "@/lib/redis";
import { invalidateOrgTier } from "@/lib/cache";
import { apiSuccess, apiError, internalError } from "@/lib/api-response";
import {
  type WebhookEventResult,
  handlePaymentSucceeded,
  handlePaymentFailed,
  handleSubscriptionActive,
  handleSubscriptionRenewed,
  handleSubscriptionOnHold,
  handleSubscriptionPastDue,
  handleSubscriptionPaused,
  handleSubscriptionUnpaused,
  handleSubscriptionCancelled,
  handleSubscriptionPlanChanged,
  handleSubscriptionUpdated,
  handleSubscriptionFailed,
  handleSubscriptionExpired,
} from "@/lib/dodo/webhook-handlers";

const NON_RETRYABLE_UNHANDLED_ACTIONS = new Set([
  "unresolved_organization",
  "unhandled",
  "ignored",
]);

function normalizeWebhookTimestamp(rawTimestamp: string | null): string | undefined {
  if (!rawTimestamp) return undefined;
  const trimmed = rawTimestamp.trim();
  if (!trimmed) return undefined;

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric) || numeric <= 0) return undefined;
    // Standard Webhooks sends Unix epoch seconds; values >= 1e12 are treated as milliseconds
    const millis = numeric < 1e12 ? numeric * 1000 : numeric;
    const date = new Date(millis);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) return undefined;
  return new Date(parsedMs).toISOString();
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const webhookKey = process.env.DODO_PAYMENTS_WEBHOOK_KEY || env.DODO_PAYMENTS_WEBHOOK_KEY;
  if (!webhookKey || webhookKey === "whsec_placeholder") {
    console.error("[Dodo Webhook] DODO_PAYMENTS_WEBHOOK_KEY is not configured.");
    return internalError("Webhook signature key unconfigured on server", undefined, "payments/webhook");
  }

  const webhookId = req.headers.get("webhook-id");
  const webhookSignature = req.headers.get("webhook-signature");
  const webhookTimestamp = req.headers.get("webhook-timestamp");

  if (!webhookId || !webhookSignature || !webhookTimestamp) {
    return apiError("Missing required webhook signature headers", 401);
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch (err) {
    return apiError("Unable to read request body", 400, err, "payments/webhook");
  }

  // Cryptographic signature verification using official SDK Standard Webhooks verification
  let event: any;
  try {
    const client = getDodoClient();
    event = client.webhooks.unwrap(rawBody, {
      headers: {
        "webhook-id": webhookId,
        "webhook-signature": webhookSignature,
        "webhook-timestamp": webhookTimestamp,
      },
      key: webhookKey,
    });
  } catch (err: unknown) {
    console.warn(`[Dodo Webhook] Signature verification failed:`, err instanceof Error ? err.message : err);
    return apiError("Invalid webhook signature", 401, err, "payments/webhook");
  }

  // Idempotency guard using Upstash Redis with a 72-hour expiration window
  const redis = getRedisClient();
  const idempotencyKey = `dodo:webhook:idempotency:${webhookId}`;
  let idempotencyLockAcquired = false;

  const releaseIdempotencyLock = async () => {
    if (!redis || !idempotencyLockAcquired) return;
    try {
      await redis.del(idempotencyKey);
      idempotencyLockAcquired = false;
    } catch (releaseErr) {
      console.warn(
        `[Dodo Webhook] Failed to release idempotency lock for webhook-id ${webhookId}:`,
        releaseErr
      );
    }
  };

  if (redis) {
    try {
      const acquired = await redis.set(idempotencyKey, "1", {
        nx: true,
        ex: 60 * 60 * 72, // 72 hours
      });

      if (!acquired) {
        console.log(`[Dodo Webhook] Duplicate delivery skipped for webhook-id: ${webhookId}`);
        return apiSuccess({ received: true, duplicate: true });
      }
      idempotencyLockAcquired = true;
    } catch (redisErr) {
      console.warn("[Dodo Webhook] Redis idempotency check failed, proceeding without lock:", redisErr);
    }
  }

  // Resolve privileged Supabase admin client for server-to-server mutation
  const supabase = createAdminSupabaseClient();
  if (!supabase) {
    console.error("[Dodo Webhook] Failed to initialize Supabase admin client.");
    await releaseIdempotencyLock();
    return internalError("Database administration client unconfigured", undefined, "payments/webhook");
  }

  console.log(`[Dodo Webhook] Processing event: ${event.type} (ID: ${webhookId})`);

  const eventTimestamp = normalizeWebhookTimestamp(webhookTimestamp);
  const handlerOptions = eventTimestamp ? { eventTimestamp } : undefined;

  let result: WebhookEventResult = { handled: false, action: "unhandled" };

  try {
    switch (event.type) {
      case "payment.succeeded":
        result = await handlePaymentSucceeded(supabase, event);
        break;

      case "payment.failed":
        result = await handlePaymentFailed(supabase, event);
        break;

      case "subscription.active":
        result = await handleSubscriptionActive(supabase, event, handlerOptions);
        break;

      case "subscription.renewed":
        result = await handleSubscriptionRenewed(supabase, event, handlerOptions);
        break;

      case "subscription.on_hold":
        result = await handleSubscriptionOnHold(supabase, event, handlerOptions);
        break;

      case "subscription.past_due":
        result = await handleSubscriptionPastDue(supabase, event, handlerOptions);
        break;

      case "subscription.paused":
        result = await handleSubscriptionPaused(supabase, event, handlerOptions);
        break;

      case "subscription.unpaused":
        result = await handleSubscriptionUnpaused(supabase, event, handlerOptions);
        break;

      case "subscription.cancelled":
        result = await handleSubscriptionCancelled(supabase, event, handlerOptions);
        break;

      case "subscription.plan_changed":
        result = await handleSubscriptionPlanChanged(supabase, event, handlerOptions);
        break;

      case "subscription.updated":
        result = await handleSubscriptionUpdated(supabase, event, handlerOptions);
        break;

      case "subscription.failed":
        result = await handleSubscriptionFailed(supabase, event, handlerOptions);
        break;

      case "subscription.expired":
        result = await handleSubscriptionExpired(supabase, event, handlerOptions);
        break;

      default:
        console.log(`[Dodo Webhook] Unhandled event type ignored: ${event.type}`);
        return apiSuccess({ received: true, ignored: true, type: event.type });
    }
  } catch (err: unknown) {
    console.error(`[Dodo Webhook] Error processing event ${event.type}:`, err);
    await releaseIdempotencyLock();
    return internalError("Error processing webhook event", err, "payments/webhook");
  }

  if (!result.handled && !NON_RETRYABLE_UNHANDLED_ACTIONS.has(result.action)) {
    console.error(
      `[Dodo Webhook] Handler reported retryable failure for ${event.type} (${result.action}):`,
      result.error
    );
    await releaseIdempotencyLock();
    return internalError("Error processing webhook event", result.error, "payments/webhook");
  }

  if (result.handled && result.organizationId) {
    try {
      await invalidateOrgTier(result.organizationId);
    } catch (cacheErr) {
      console.warn(
        `[Dodo Webhook] Failed to invalidate org tier cache for ${result.organizationId}:`,
        cacheErr
      );
    }
  }

  return apiSuccess({ received: true, type: event.type, result });
}

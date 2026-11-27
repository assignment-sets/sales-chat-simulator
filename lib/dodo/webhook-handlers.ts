import { SupabaseClient } from "@supabase/supabase-js";
import { Database } from "@/types/database";
import { getDodoProductById, getDodoProductByTier } from "@/lib/dodo/products";
import {
  isSubscriptionEntitling,
  type SubscriptionEntitlementRecord,
} from "@/lib/entitlements";

export interface WebhookEventResult {
  handled: boolean;
  action: string;
  organizationId?: string | null;
  error?: string;
}

export const TIER_WEIGHT: Record<string, number> = {
  starter: 0,
  solo: 1,
  team: 2,
  pro: 2,
  scale: 3,
};

type SubOverride = SubscriptionEntitlementRecord & {
  id: string;
  updated_at?: string;
};

function assertNoDbError(error: unknown, context: string): void {
  if (!error) return;
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message)
      : String(error);
  throw new Error(`${context}: ${message}`);
}

/**
 * Reconciles `organizations.plan_tier` and `dodo_subscription_id` against all
 * `dodo_subscriptions` belonging to `orgId`.
 * If `overrideSub` is supplied, its fields override any stale DB/mock snapshot
 * for that subscription ID.
 */
async function reconcileOrganizationPlanTier(
  supabase: SupabaseClient<Database>,
  orgId: string,
  overrideSub?: SubOverride,
  now: Date = new Date()
): Promise<void> {
  const { data: subs, error: subsError } = await supabase
    .from("dodo_subscriptions")
    .select("id, status, plan_tier, current_period_end, cancel_at_period_end, updated_at")
    .eq("organization_id", orgId)
    .order("updated_at", { ascending: false });
  assertNoDbError(subsError, `Failed to load subscriptions for organization ${orgId}`);

  type CandidateSub = SubOverride;
  const rows: CandidateSub[] = Array.isArray(subs) ? [...(subs as CandidateSub[])] : [];

  if (overrideSub?.id) {
    const existingIdx = rows.findIndex((r) => r.id === overrideSub.id);
    if (existingIdx >= 0) {
      rows[existingIdx] = {
        ...rows[existingIdx],
        ...overrideSub,
        plan_tier: overrideSub.plan_tier ?? rows[existingIdx].plan_tier,
        current_period_end:
          overrideSub.current_period_end !== undefined
            ? overrideSub.current_period_end
            : rows[existingIdx].current_period_end,
        cancel_at_period_end:
          overrideSub.cancel_at_period_end !== undefined
            ? overrideSub.cancel_at_period_end
            : rows[existingIdx].cancel_at_period_end,
      };
    } else {
      rows.unshift(overrideSub);
    }
  }

  const entitling = rows.filter((row) => isSubscriptionEntitling(row, now));

  if (entitling.length === 0) {
    const { error: revertError } = await supabase
      .from("organizations")
      .update({
        plan_tier: "starter",
        dodo_subscription_id: null,
        updated_at: now.toISOString(),
      })
      .eq("id", orgId);
    assertNoDbError(revertError, `Failed to revert organization ${orgId} to starter`);
    console.log(`[Dodo Webhook] No entitling subscription remains for org ${orgId}. Reverted to starter.`);
    return;
  }

  entitling.sort((a, b) => {
    const weightDiff =
      (TIER_WEIGHT[b.plan_tier || ""] ?? 0) - (TIER_WEIGHT[a.plan_tier || ""] ?? 0);
    if (weightDiff !== 0) return weightDiff;
    const bTime = b.updated_at ? Date.parse(b.updated_at) : 0;
    const aTime = a.updated_at ? Date.parse(a.updated_at) : 0;
    return bTime - aTime;
  });

  const best = entitling[0];
  const orgUpdates: Database["public"]["Tables"]["organizations"]["Update"] = {
    dodo_subscription_id: best.id,
    updated_at: now.toISOString(),
  };

  if (
    best.plan_tier === "solo" ||
    best.plan_tier === "team" ||
    best.plan_tier === "scale"
  ) {
    orgUpdates.plan_tier = best.plan_tier;
  }

  const { error: orgUpdateError } = await supabase
    .from("organizations")
    .update(orgUpdates)
    .eq("id", orgId);
  assertNoDbError(orgUpdateError, `Failed to reconcile organization ${orgId} plan tier`);
}

/**
 * Resolves the target organization UUID through a 3-layer lookup strategy:
 * 1. Explicit metadata: metadata.organization_id (set during checkout)
 * 2. Subscription linkage: lookup in public.dodo_subscriptions by subscription_id
 * 3. Customer linkage: lookup in public.organizations by dodo_customer_id
 */
export async function resolveOrganizationId(
  supabase: SupabaseClient<Database>,
  params: {
    metadataOrgId?: string | null;
    subscriptionId?: string | null;
    customerId?: string | null;
  }
): Promise<string | null> {
  const { metadataOrgId, subscriptionId, customerId } = params;

  // 1. Direct metadata match
  if (metadataOrgId && metadataOrgId.trim()) {
    const trimmedOrgId = metadataOrgId.trim();
    const { data: org, error: orgLookupError } = await supabase
      .from("organizations")
      .select("id")
      .eq("id", trimmedOrgId)
      .maybeSingle();
    assertNoDbError(
      orgLookupError,
      `Failed to resolve organization by metadata ID ${trimmedOrgId}`
    );

    if (org?.id) {
      return org.id;
    }
  }

  // 2. Subscription linkage match
  if (subscriptionId && subscriptionId.trim()) {
    const trimmedSubId = subscriptionId.trim();
    const { data: sub, error: subLookupError } = await supabase
      .from("dodo_subscriptions")
      .select("organization_id")
      .eq("id", trimmedSubId)
      .maybeSingle();
    assertNoDbError(
      subLookupError,
      `Failed to resolve organization by subscription ${trimmedSubId}`
    );

    if (sub?.organization_id) {
      return sub.organization_id;
    }

    const { data: org, error: orgBySubError } = await supabase
      .from("organizations")
      .select("id")
      .eq("dodo_subscription_id", trimmedSubId)
      .maybeSingle();
    assertNoDbError(
      orgBySubError,
      `Failed to resolve organization by dodo_subscription_id ${trimmedSubId}`
    );

    if (org?.id) {
      return org.id;
    }
  }

  // 3. Customer linkage match
  if (customerId && customerId.trim()) {
    const trimmedCustomerId = customerId.trim();
    const { data: org, error: orgByCustomerError } = await supabase
      .from("organizations")
      .select("id")
      .eq("dodo_customer_id", trimmedCustomerId)
      .maybeSingle();
    assertNoDbError(
      orgByCustomerError,
      `Failed to resolve organization by dodo_customer_id ${trimmedCustomerId}`
    );

    if (org?.id) {
      return org.id;
    }
  }

  return null;
}

/**
 * Resolves the PlanTier ('solo' | 'team' | 'scale') from the product ID or fallback metadata.
 */
export function resolveTierFromProduct(
  productId?: string | null,
  fallbackTier?: string | null
): "solo" | "team" | "scale" {
  if (productId) {
    const product = getDodoProductById(productId);
    if (product) {
      return product.tierId;
    }
  }

  if (fallbackTier === "solo" || fallbackTier === "team" || fallbackTier === "scale") {
    return fallbackTier;
  }

  // Legacy fallback if 'pro' was provided
  if (fallbackTier === "pro") {
    return "team";
  }

  // Default to solo if product cannot be resolved
  return "solo";
}

/**
 * Handler for payment.succeeded
 */
export async function handlePaymentSucceeded(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  const payment = payload.data;
  const paymentId = payment.payment_id;
  const subscriptionId = payment.subscription_id || null;
  let customerId = payment.customer?.customer_id || null;
  const metadataOrgId = payment.metadata?.organization_id || null;
  const amount = payment.total_amount || 0;
  const currency = payment.currency || "USD";
  const invoiceId = payment.invoice_id || null;
  const receiptUrl = payment.invoice_url || payment.receipt_url || null;

  let productId = payment.product_cart?.[0]?.product_id || null;

  const orgId = await resolveOrganizationId(supabase, {
    metadataOrgId,
    subscriptionId,
    customerId,
  });

  if (!orgId) {
    console.warn(`[Dodo Webhook] payment.succeeded: Unable to resolve organization for payment ${paymentId}`);
    return { handled: false, action: "unresolved_organization" };
  }

  // Fallback product_id and customer_id resolution from subscription if omitted from payload
  if (subscriptionId && (!productId || !customerId)) {
    const { data: sub, error: subError } = await supabase
      .from("dodo_subscriptions")
      .select("plan_tier, customer_id")
      .eq("id", subscriptionId)
      .maybeSingle();
    assertNoDbError(
      subError,
      `Failed to fetch subscription ${subscriptionId} for payment ${paymentId}`
    );

    if (!productId && sub?.plan_tier) {
      const prod = getDodoProductByTier(sub.plan_tier as any);
      if (prod) productId = prod.productId;
    }
    if (!customerId && sub?.customer_id) {
      customerId = sub.customer_id;
    }
  }

  if (!customerId && orgId) {
    const { data: org, error: orgLookupError } = await supabase
      .from("organizations")
      .select("dodo_customer_id")
      .eq("id", orgId)
      .maybeSingle();
    assertNoDbError(
      orgLookupError,
      `Failed to fetch customer ID for organization ${orgId}`
    );
    if (org?.dodo_customer_id) {
      customerId = org.dodo_customer_id;
    }
  }

  // 1. Record payment transaction in public.dodo_payments
  const { error: paymentError } = await supabase.from("dodo_payments").upsert(
    {
      id: paymentId,
      organization_id: orgId,
      subscription_id: subscriptionId,
      customer_id: customerId,
      product_id: productId,
      invoice_id: invoiceId,
      receipt_url: receiptUrl,
      amount,
      currency,
      status: "succeeded",
      created_at: payment.created_at || new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  assertNoDbError(
    paymentError,
    `Failed to record payment ${paymentId} for organization ${orgId}`
  );

  // 2. Ensure organization is linked to the Dodo customer ID
  if (customerId) {
    const { error: orgUpdateError } = await supabase
      .from("organizations")
      .update({
        dodo_customer_id: customerId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", orgId);
    assertNoDbError(
      orgUpdateError,
      `Failed to link customer ${customerId} to organization ${orgId}`
    );
  }

  return { handled: true, action: "payment_recorded", organizationId: orgId };
}

/**
 * Handler for payment.failed
 */
export async function handlePaymentFailed(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  const payment = payload.data;
  const paymentId = payment.payment_id;
  const subscriptionId = payment.subscription_id || null;
  let customerId = payment.customer?.customer_id || null;
  const metadataOrgId = payment.metadata?.organization_id || null;
  const amount = payment.total_amount || 0;
  const currency = payment.currency || "USD";
  const invoiceId = payment.invoice_id || null;
  const receiptUrl = payment.invoice_url || payment.receipt_url || null;

  let productId = payment.product_cart?.[0]?.product_id || null;

  const orgId = await resolveOrganizationId(supabase, {
    metadataOrgId,
    subscriptionId,
    customerId,
  });

  if (!orgId) {
    console.warn(`[Dodo Webhook] payment.failed: Unable to resolve organization for payment ${paymentId}`);
    return { handled: false, action: "unresolved_organization" };
  }

  // Fallback product_id and customer_id resolution from subscription if omitted from payload
  if (subscriptionId && (!productId || !customerId)) {
    const { data: sub, error: subError } = await supabase
      .from("dodo_subscriptions")
      .select("plan_tier, customer_id")
      .eq("id", subscriptionId)
      .maybeSingle();
    assertNoDbError(
      subError,
      `Failed to fetch subscription ${subscriptionId} for failed payment ${paymentId}`
    );

    if (!productId && sub?.plan_tier) {
      const prod = getDodoProductByTier(sub.plan_tier as any);
      if (prod) productId = prod.productId;
    }
    if (!customerId && sub?.customer_id) {
      customerId = sub.customer_id;
    }
  }

  if (!customerId && orgId) {
    const { data: org, error: orgLookupError } = await supabase
      .from("organizations")
      .select("dodo_customer_id")
      .eq("id", orgId)
      .maybeSingle();
    assertNoDbError(
      orgLookupError,
      `Failed to fetch customer ID for organization ${orgId}`
    );
    if (org?.dodo_customer_id) {
      customerId = org.dodo_customer_id;
    }
  }

  // Record failed transaction in public.dodo_payments
  const { error: paymentError } = await supabase.from("dodo_payments").upsert(
    {
      id: paymentId,
      organization_id: orgId,
      subscription_id: subscriptionId,
      customer_id: customerId,
      product_id: productId,
      invoice_id: invoiceId,
      receipt_url: receiptUrl,
      amount,
      currency,
      status: "failed",
      created_at: payment.created_at || new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  assertNoDbError(
    paymentError,
    `Failed to record failed payment ${paymentId} for organization ${orgId}`
  );

  // Per business policy, customer enters 3-day grace period where retries continue
  console.warn(`[Dodo Webhook] payment.failed for org ${orgId}. 3-day grace period in effect.`);

  return { handled: true, action: "failed_payment_recorded", organizationId: orgId };
}

/**
 * Handler for subscription.active
 */
export async function handleSubscriptionActive(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  const sub = payload.data;
  const subscriptionId = sub.subscription_id;
  const customerId = sub.customer?.customer_id;
  const productId = sub.product_id;
  const metadataOrgId = sub.metadata?.organization_id || null;
  const metadataTier = sub.metadata?.target_tier || null;

  const orgId = await resolveOrganizationId(supabase, {
    metadataOrgId,
    subscriptionId,
    customerId,
  });

  if (!orgId) {
    console.error(`[Dodo Webhook] subscription.active: Organization could not be resolved for sub ${subscriptionId}`);
    return { handled: false, action: "unresolved_organization" };
  }

  const planTier = resolveTierFromProduct(productId, metadataTier);

  // 1. Upsert public.dodo_subscriptions
  const { error: subUpsertError } = await supabase.from("dodo_subscriptions").upsert(
    {
      id: subscriptionId,
      organization_id: orgId,
      customer_id: customerId,
      status: "active",
      plan_tier: planTier,
      current_period_start: sub.previous_billing_date || sub.created_at || new Date().toISOString(),
      current_period_end: sub.next_billing_date || null,
      cancel_at_period_end: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  assertNoDbError(
    subUpsertError,
    `Failed to upsert subscription ${subscriptionId} for organization ${orgId}`
  );

  // Check if organization already holds an active subscription of higher tier
  const { data: existingOrg, error: existingOrgError } = await supabase
    .from("organizations")
    .select("plan_tier, dodo_subscription_id")
    .eq("id", orgId)
    .maybeSingle();
  assertNoDbError(
    existingOrgError,
    `Failed to fetch organization ${orgId} tier state`
  );

  const currentWeight = TIER_WEIGHT[existingOrg?.plan_tier || "starter"] ?? 0;
  const newWeight = TIER_WEIGHT[planTier] ?? 0;

  // If the existing active subscription has higher precedence, do not demote org tier
  if (
    existingOrg?.dodo_subscription_id &&
    existingOrg.dodo_subscription_id !== subscriptionId &&
    currentWeight > newWeight
  ) {
    const { data: activeSub, error: activeSubError } = await supabase
      .from("dodo_subscriptions")
      .select("status")
      .eq("id", existingOrg.dodo_subscription_id)
      .eq("status", "active")
      .maybeSingle();
    assertNoDbError(
      activeSubError,
      `Failed to verify active subscription ${existingOrg.dodo_subscription_id} for organization ${orgId}`
    );

    if (activeSub) {
      console.warn(
        `[Dodo Webhook] Org ${orgId} has active higher tier (${existingOrg.plan_tier}). Skipping demotion to ${planTier}.`
      );
      return { handled: true, action: "subscription_activated_secondary", organizationId: orgId };
    }
  }

  // 2. Update public.organizations plan_tier and IDs
  const { error: orgError } = await supabase
    .from("organizations")
    .update({
      plan_tier: planTier,
      dodo_customer_id: customerId,
      dodo_subscription_id: subscriptionId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orgId);
  assertNoDbError(
    orgError,
    `Failed to update organization ${orgId} tier on subscription activation`
  );

  console.log(`[Dodo Webhook] Activated ${planTier} subscription for org ${orgId}`);
  return { handled: true, action: "subscription_activated", organizationId: orgId };
}

/**
 * Handler for subscription.renewed
 */
export async function handleSubscriptionRenewed(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  const sub = payload.data;
  const subscriptionId = sub.subscription_id;
  const customerId = sub.customer?.customer_id;
  const productId = sub.product_id || null;
  const metadataOrgId = sub.metadata?.organization_id || null;
  const metadataTier = sub.metadata?.target_tier || null;

  const orgId = await resolveOrganizationId(supabase, {
    metadataOrgId,
    subscriptionId,
    customerId,
  });

  if (!orgId) {
    return { handled: false, action: "unresolved_organization" };
  }

  const now = new Date();
  const nextPeriodEnd = sub.next_billing_date || null;
  const subUpdates: Database["public"]["Tables"]["dodo_subscriptions"]["Update"] = {
    status: "active",
    current_period_start: sub.previous_billing_date || now.toISOString(),
    current_period_end: nextPeriodEnd,
    cancel_at_period_end: false,
    updated_at: now.toISOString(),
  };

  let resolvedTier: "solo" | "team" | "scale" | undefined;
  if (productId) {
    resolvedTier = resolveTierFromProduct(productId, metadataTier);
    subUpdates.plan_tier = resolvedTier;
  }

  // Update subscription billing dates and reactivate status
  const { error: subUpdateError } = await supabase
    .from("dodo_subscriptions")
    .update(subUpdates)
    .eq("id", subscriptionId);
  assertNoDbError(
    subUpdateError,
    `Failed to update renewed subscription ${subscriptionId}`
  );

  // Restore/sync organization tier (e.g., if recovering from on_hold or past_due)
  await reconcileOrganizationPlanTier(
    supabase,
    orgId,
    {
      id: subscriptionId,
      status: "active",
      plan_tier: resolvedTier,
      current_period_end: nextPeriodEnd,
      cancel_at_period_end: false,
      updated_at: now.toISOString(),
    },
    now
  );

  return { handled: true, action: "subscription_renewed", organizationId: orgId };
}

/**
 * Shared helper for subscription status transitions (on_hold, paused, unpaused,
 * past_due, failed, expired) that update `dodo_subscriptions` and reconcile
 * `organizations.plan_tier`.
 */
async function updateSubscriptionStatusAndReconcile(
  supabase: SupabaseClient<Database>,
  payload: any,
  config: {
    targetStatus: string;
    action: string;
    cancelAtPeriodEnd?: boolean;
    periodEndOverride?: string | null;
  }
): Promise<WebhookEventResult> {
  const sub = payload.data;
  const subscriptionId = sub.subscription_id;
  const customerId = sub.customer?.customer_id;
  const productId = sub.product_id || null;
  const metadataOrgId = sub.metadata?.organization_id || null;
  const now = new Date();

  const orgId = await resolveOrganizationId(supabase, {
    metadataOrgId,
    subscriptionId,
    customerId,
  });

  const periodEnd =
    config.periodEndOverride !== undefined
      ? config.periodEndOverride
      : sub.next_billing_date || undefined;

  const subUpdates: Database["public"]["Tables"]["dodo_subscriptions"]["Update"] = {
    status: config.targetStatus,
    updated_at: now.toISOString(),
  };

  if (config.cancelAtPeriodEnd !== undefined) {
    subUpdates.cancel_at_period_end = config.cancelAtPeriodEnd;
  }
  if (sub.previous_billing_date) {
    subUpdates.current_period_start = sub.previous_billing_date;
  }
  if (periodEnd !== undefined) {
    subUpdates.current_period_end = periodEnd;
  }
  if (productId) {
    subUpdates.plan_tier = resolveTierFromProduct(productId, sub.metadata?.target_tier);
  }

  const { error: subUpdateError } = await supabase
    .from("dodo_subscriptions")
    .update(subUpdates)
    .eq("id", subscriptionId);
  assertNoDbError(
    subUpdateError,
    `Failed to update subscription ${subscriptionId} status to ${config.targetStatus}`
  );

  if (orgId) {
    await reconcileOrganizationPlanTier(
      supabase,
      orgId,
      {
        id: subscriptionId,
        status: config.targetStatus,
        plan_tier: subUpdates.plan_tier,
        current_period_end: periodEnd,
        cancel_at_period_end: config.cancelAtPeriodEnd,
        updated_at: now.toISOString(),
      },
      now
    );
  }

  return {
    handled: true,
    action: config.action,
    ...(orgId ? { organizationId: orgId } : {}),
  };
}

/**
 * Handler for subscription.on_hold
 */
export async function handleSubscriptionOnHold(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  console.warn(
    `[Dodo Webhook] Subscription ${payload.data?.subscription_id} moved to on_hold.`
  );
  return updateSubscriptionStatusAndReconcile(supabase, payload, {
    targetStatus: "on_hold",
    action: "subscription_on_hold",
  });
}

/**
 * Handler for subscription.past_due (grace window before on_hold/cancelled)
 */
export async function handleSubscriptionPastDue(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  const sub = payload.data;
  const graceEnd = sub.past_due_ends_at ?? sub.next_billing_date;
  console.warn(
    `[Dodo Webhook] Subscription ${sub?.subscription_id} entered past_due (grace ends: ${graceEnd || "unspecified"}).`
  );
  return updateSubscriptionStatusAndReconcile(supabase, payload, {
    targetStatus: "past_due",
    action: "subscription_past_due",
    periodEndOverride: graceEnd ?? undefined,
  });
}

/**
 * Handler for subscription.paused
 */
export async function handleSubscriptionPaused(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  console.log(
    `[Dodo Webhook] Subscription ${payload.data?.subscription_id} paused.`
  );
  return updateSubscriptionStatusAndReconcile(supabase, payload, {
    targetStatus: "paused",
    action: "subscription_paused",
  });
}

/**
 * Handler for subscription.unpaused
 */
export async function handleSubscriptionUnpaused(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  const status = payload.data?.status || "active";
  console.log(
    `[Dodo Webhook] Subscription ${payload.data?.subscription_id} unpaused (status: ${status}).`
  );
  return updateSubscriptionStatusAndReconcile(supabase, payload, {
    targetStatus: status,
    action: "subscription_unpaused",
    cancelAtPeriodEnd: false,
  });
}

/**
 * Handler for subscription.cancelled
 */
export async function handleSubscriptionCancelled(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  const sub = payload.data;
  const subscriptionId = sub.subscription_id;
  const customerId = sub.customer?.customer_id;
  const metadataOrgId = sub.metadata?.organization_id || null;

  const orgId = await resolveOrganizationId(supabase, {
    metadataOrgId,
    subscriptionId,
    customerId,
  });

  const now = new Date();
  const nextPeriodEnd = sub.next_billing_date || null;
  const subUpdates: Database["public"]["Tables"]["dodo_subscriptions"]["Update"] = {
    status: "cancelled",
    cancel_at_period_end: true,
    updated_at: now.toISOString(),
  };
  if (nextPeriodEnd) {
    subUpdates.current_period_end = nextPeriodEnd;
  }

  // Mark subscription as cancelled and persist end of paid period
  const { error: subUpdateError } = await supabase
    .from("dodo_subscriptions")
    .update(subUpdates)
    .eq("id", subscriptionId);
  assertNoDbError(
    subUpdateError,
    `Failed to mark subscription ${subscriptionId} as cancelled`
  );

  if (orgId) {
    await reconcileOrganizationPlanTier(
      supabase,
      orgId,
      {
        id: subscriptionId,
        status: "cancelled",
        current_period_end: nextPeriodEnd,
        cancel_at_period_end: true,
        updated_at: now.toISOString(),
      },
      now
    );
  }

  return { handled: true, action: "subscription_cancelled", organizationId: orgId };
}

/**
 * Handler for subscription.plan_changed
 */
export async function handleSubscriptionPlanChanged(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  const sub = payload.data;
  const subscriptionId = sub.subscription_id;
  const productId = sub.product_id;
  const customerId = sub.customer?.customer_id;
  const metadataOrgId = sub.metadata?.organization_id || null;

  const orgId = await resolveOrganizationId(supabase, {
    metadataOrgId,
    subscriptionId,
    customerId,
  });

  if (!orgId) {
    return { handled: false, action: "unresolved_organization" };
  }

  const newTier = resolveTierFromProduct(productId);

  // 1. Update subscription row
  const { error: subUpdateError } = await supabase
    .from("dodo_subscriptions")
    .update({
      plan_tier: newTier,
      status: "active",
      current_period_start: sub.previous_billing_date || new Date().toISOString(),
      current_period_end: sub.next_billing_date || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", subscriptionId);
  assertNoDbError(
    subUpdateError,
    `Failed to update subscription ${subscriptionId} on plan change`
  );

  // 2. Immediately reflect new plan tier on organization
  const { error: orgUpdateError } = await supabase
    .from("organizations")
    .update({
      plan_tier: newTier,
      dodo_subscription_id: subscriptionId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orgId);
  assertNoDbError(
    orgUpdateError,
    `Failed to update organization ${orgId} tier on plan change`
  );

  console.log(`[Dodo Webhook] Organization ${orgId} plan changed to ${newTier}`);
  return { handled: true, action: "plan_changed", organizationId: orgId };
}

/**
 * Handler for subscription.updated
 */
export async function handleSubscriptionUpdated(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  const sub = payload.data;
  const subscriptionId = sub.subscription_id;
  const status = sub.status;
  const productId = sub.product_id;
  const customerId = sub.customer?.customer_id;
  const metadataOrgId = sub.metadata?.organization_id || null;

  const orgId = await resolveOrganizationId(supabase, {
    metadataOrgId,
    subscriptionId,
    customerId,
  });

  if (!orgId) {
    return { handled: false, action: "unresolved_organization" };
  }

  const now = new Date();
  const updates: Database["public"]["Tables"]["dodo_subscriptions"]["Update"] = {
    updated_at: now.toISOString(),
  };

  if (status) {
    updates.status = status;
  }
  if (typeof sub.cancel_at_next_billing_date === "boolean") {
    updates.cancel_at_period_end = sub.cancel_at_next_billing_date;
  } else if (typeof sub.cancel_at_period_end === "boolean") {
    updates.cancel_at_period_end = sub.cancel_at_period_end;
  }
  if (sub.previous_billing_date) {
    updates.current_period_start = sub.previous_billing_date;
  }
  if (sub.next_billing_date) {
    updates.current_period_end = sub.next_billing_date;
  }
  if (productId) {
    updates.plan_tier = resolveTierFromProduct(productId);
  }

  const { error: subUpdateError } = await supabase
    .from("dodo_subscriptions")
    .update(updates)
    .eq("id", subscriptionId);
  assertNoDbError(
    subUpdateError,
    `Failed to update subscription ${subscriptionId}`
  );

  await reconcileOrganizationPlanTier(
    supabase,
    orgId,
    {
      id: subscriptionId,
      status: status || undefined,
      plan_tier: updates.plan_tier,
      current_period_end: updates.current_period_end,
      cancel_at_period_end: updates.cancel_at_period_end,
      updated_at: now.toISOString(),
    },
    now
  );

  return { handled: true, action: "subscription_updated", organizationId: orgId };
}

/**
 * Handler for subscription.failed
 */
export async function handleSubscriptionFailed(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  console.warn(
    `[Dodo Webhook] Subscription ${payload.data?.subscription_id} failed.`
  );
  return updateSubscriptionStatusAndReconcile(supabase, payload, {
    targetStatus: "failed",
    action: "subscription_failed",
    cancelAtPeriodEnd: false,
  });
}

/**
 * Handler for subscription.expired
 */
export async function handleSubscriptionExpired(
  supabase: SupabaseClient<Database>,
  payload: any
): Promise<WebhookEventResult> {
  console.log(
    `[Dodo Webhook] Subscription ${payload.data?.subscription_id} expired.`
  );
  return updateSubscriptionStatusAndReconcile(supabase, payload, {
    targetStatus: "expired",
    action: "subscription_expired",
    cancelAtPeriodEnd: false,
  });
}

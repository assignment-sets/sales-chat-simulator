import { SupabaseClient } from "@supabase/supabase-js";
import { Database, Json } from "@/types/database";
import { getDodoProductById, getDodoProductByTier } from "@/lib/dodo/products";
import type { PlanTier } from "@/lib/plans";

export interface WebhookEventResult {
  handled: boolean;
  action: string;
  organizationId?: string | null;
  error?: string;
}

export interface WebhookHandlerOptions {
  eventTimestamp?: string;
}

type ExistingSubscriptionState = {
  id?: string;
  organization_id?: string | null;
  customer_id?: string | null;
  plan_tier?: string | null;
  status?: string | null;
};

type SubscriptionInsert = Database["public"]["Tables"]["dodo_subscriptions"]["Insert"];
type SubscriptionUpdate = Database["public"]["Tables"]["dodo_subscriptions"]["Update"];

async function getExistingSubscriptionState(
  supabase: SupabaseClient<Database>,
  subscriptionId?: string | null
): Promise<ExistingSubscriptionState | null> {
  if (!subscriptionId) return null;

  const { data, error } = await (supabase.from("dodo_subscriptions") as any)
    .select("id, organization_id, customer_id, plan_tier, status")
    .eq("id", subscriptionId)
    .maybeSingle();
  assertNoDbError(error, `Failed to load existing subscription ${subscriptionId}`);

  if (!data || (data.id && data.id !== subscriptionId)) {
    return null;
  }

  return data as ExistingSubscriptionState;
}

async function resolveMissingSubDefaults(
  supabase: SupabaseClient<Database>,
  orgId: string,
  payloadCustomerId?: string | null
): Promise<{ customerId: string; orgPlanTier: string | null }> {
  let customerId =
    typeof payloadCustomerId === "string" && payloadCustomerId.trim()
      ? payloadCustomerId.trim()
      : "";

  const { data: org, error } = await supabase
    .from("organizations")
    .select("dodo_customer_id, plan_tier")
    .eq("id", orgId)
    .maybeSingle();
  assertNoDbError(error, `Failed to fetch organization ${orgId} billing metadata`);

  if (!customerId && org?.dodo_customer_id) {
    customerId = org.dodo_customer_id;
  }

  return {
    customerId,
    orgPlanTier: org?.plan_tier ?? null,
  };
}

async function persistSubscriptionChange(
  supabase: SupabaseClient<Database>,
  params: {
    subscriptionId: string;
    orgId: string | null;
    eventAt: string;
    existingSub?: ExistingSubscriptionState | null;
    updates: SubscriptionUpdate;
    upsertPayload?: () => Promise<SubscriptionInsert | null>;
    linkCustomerId?: string;
    action: string;
    errorContext: string;
  }
): Promise<WebhookEventResult> {
  const { subscriptionId, orgId, eventAt, existingSub, updates, upsertPayload, linkCustomerId, action, errorContext } = params;
  if (!orgId) {
    return { handled: false, action: "unresolved_organization" };
  }

  const initial = !existingSub && upsertPayload ? await upsertPayload() : null;

  const { data, error } = await supabase.rpc("apply_dodo_subscription_event", {
    target_org_id: orgId,
    target_subscription_id: subscriptionId,
    event_at: eventAt,
    subscription_changes: updates as Json,
    ...(initial ? { initial_subscription: initial as Json } : {}),
    ...(linkCustomerId ? { link_customer_id: linkCustomerId } : {}),
  });
  assertNoDbError(error, errorContext);

  switch (data) {
    case "applied":
      return { handled: true, action, organizationId: orgId };
    case "applied_secondary":
      return { handled: true, action: "subscription_activated_secondary", organizationId: orgId };
    case "stale":
      return { handled: true, action: "stale_event_ignored", organizationId: orgId };
    case "organization_missing":
      return { handled: false, action: "unresolved_organization" };
    case "subscription_missing":
      return { handled: false, action: "unknown_product_id", organizationId: orgId };
    default:
      throw new Error(`${errorContext}: unexpected subscription event result`);
  }
}

function assertNoDbError(error: unknown, context: string): void {
  if (!error) return;
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message)
      : String(error);
  throw new Error(`${context}: ${message}`);
}

export type CustomerBelongsToOrgResult =
  | { ok: true }
  | {
      ok: false;
      reason: "organization_has_different_customer" | "customer_assigned_to_other_org";
    };

/**
 * Verifies strict 1:1 isolation between an organization and a Dodo customer ID
 * before writing `organizations.dodo_customer_id`.
 * - Rejects if `organizationId` already holds a different non-null `dodo_customer_id`.
 * - Rejects if any other organization already holds `dodo_customer_id = customerId`.
 */
export async function assertCustomerBelongsToOrg(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  customerId?: string | null
): Promise<CustomerBelongsToOrgResult> {
  const trimmedCustomerId = typeof customerId === "string" ? customerId.trim() : "";
  if (!trimmedCustomerId) {
    return { ok: true };
  }

  const { data: targetOrg, error: targetOrgError } = await supabase
    .from("organizations")
    .select("id, dodo_customer_id")
    .eq("id", organizationId)
    .maybeSingle();
  assertNoDbError(
    targetOrgError,
    `Failed to verify existing billing customer for organization ${organizationId}`
  );

  const existingCustomerId = targetOrg?.dodo_customer_id?.trim() || null;
  if (existingCustomerId && existingCustomerId !== trimmedCustomerId) {
    console.error(
      `[Dodo Webhook] Customer isolation conflict: organization ${organizationId} already has dodo_customer_id ${existingCustomerId}, refusing to overwrite with ${trimmedCustomerId}.`
    );
    return { ok: false, reason: "organization_has_different_customer" };
  }

  const { data: customerOrgs, error: customerOrgsError } = await supabase
    .from("organizations")
    .select("id")
    .eq("dodo_customer_id", trimmedCustomerId)
    .limit(2);
  assertNoDbError(
    customerOrgsError,
    `Failed to verify uniqueness of Dodo customer ${trimmedCustomerId}`
  );

  const orgRows = Array.isArray(customerOrgs)
    ? customerOrgs
    : customerOrgs
      ? [customerOrgs as { id?: string }]
      : [];
  const conflictingOrg = orgRows.find((row) => row?.id && row.id !== organizationId);

  if (conflictingOrg) {
    console.error(
      `[Dodo Webhook] Customer isolation conflict: dodo_customer_id ${trimmedCustomerId} is already assigned to organization ${conflictingOrg.id}, refusing to link to ${organizationId}.`
    );
    return { ok: false, reason: "customer_assigned_to_other_org" };
  }

  return { ok: true };
}

/**
 * Resolves the target organization UUID through a 3-layer lookup strategy:
 * 1. Explicit metadata: metadata.organization_id (set during checkout)
 * 2. Subscription linkage: lookup in public.dodo_subscriptions / organizations by subscription_id
 *    (if both metadata.organization_id and subscription linkage resolve, they must agree)
 * 3. Customer linkage: lookup in public.organizations by dodo_customer_id (must be unambiguous)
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
  const trimmedMetadataOrgId = metadataOrgId?.trim() || "";
  const trimmedSubId = subscriptionId?.trim() || "";

  // 1. Direct metadata lookup
  let resolvedMetadataOrgId: string | null = null;
  if (trimmedMetadataOrgId) {
    const { data: org, error: orgLookupError } = await supabase
      .from("organizations")
      .select("id")
      .eq("id", trimmedMetadataOrgId)
      .maybeSingle();
    assertNoDbError(
      orgLookupError,
      `Failed to resolve organization by metadata ID ${trimmedMetadataOrgId}`
    );

    if (org?.id) {
      resolvedMetadataOrgId = org.id;
    }
  }

  // 2. Subscription linkage lookup
  let resolvedSubOrgId: string | null = null;
  if (trimmedSubId) {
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
      resolvedSubOrgId = sub.organization_id;
    } else {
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
        resolvedSubOrgId = org.id;
      }
    }
  }

  // Require metadata.organization_id and subscription linkage to agree when both are present
  if (trimmedMetadataOrgId && resolvedSubOrgId && resolvedSubOrgId !== trimmedMetadataOrgId) {
    console.error(
      `[Dodo Webhook] Conflicting organization resolution: metadata.organization_id (${trimmedMetadataOrgId}) does not match subscription ${trimmedSubId} organization (${resolvedSubOrgId}).`
    );
    return null;
  }

  if (resolvedMetadataOrgId) {
    return resolvedMetadataOrgId;
  }

  if (resolvedSubOrgId) {
    return resolvedSubOrgId;
  }

  // 3. Customer linkage lookup (fail closed if ambiguous across multiple organizations)
  if (customerId && customerId.trim()) {
    const trimmedCustomerId = customerId.trim();
    const { data: rows, error: orgByCustomerError } = await supabase
      .from("organizations")
      .select("id")
      .eq("dodo_customer_id", trimmedCustomerId)
      .limit(2);
    assertNoDbError(
      orgByCustomerError,
      `Failed to resolve organization by dodo_customer_id ${trimmedCustomerId}`
    );

    if (Array.isArray(rows)) {
      if (rows.length > 1) {
        console.error(
          `[Dodo Webhook] Ambiguous customer mapping: dodo_customer_id ${trimmedCustomerId} is linked to multiple organizations.`
        );
        return null;
      }
      if (rows.length === 1 && rows[0]?.id) {
        return rows[0].id;
      }
    }
  }

  return null;
}

/**
 * Resolves the PlanTier ('solo' | 'team' | 'scale') from the product ID or fallback metadata.
 * Returns null if the product ID is unknown or no valid tier can be resolved.
 */
export function resolveTierFromProduct(
  productId?: string | null,
  fallbackTier?: string | null
): PlanTier | null {
  const trimmedProductId = productId?.trim();
  if (trimmedProductId) {
    const product = getDodoProductById(trimmedProductId);
    return product ? product.tierId : null;
  }

  if (fallbackTier === "solo" || fallbackTier === "team" || fallbackTier === "scale") {
    return fallbackTier;
  }

  // Legacy fallback if 'pro' was provided
  if (fallbackTier === "pro") {
    return "team";
  }

  return null;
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

  // 2. Ensure organization is linked to the Dodo customer ID without crossing org boundaries.
  //    On conflict, payment audit row is kept, linking is skipped, and handler returns handled: true
  //    so Dodo does not infinitely retry a deterministic tenant conflict.
  if (customerId) {
    const customerCheck = await assertCustomerBelongsToOrg(supabase, orgId, customerId);
    if (!customerCheck.ok) {
      return {
        handled: true,
        action: "payment_recorded_customer_conflict",
        organizationId: orgId,
      };
    }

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
  payload: any,
  options?: WebhookHandlerOptions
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

  const existingSub = await getExistingSubscriptionState(supabase, subscriptionId);

  const now = new Date();
  const planTier = resolveTierFromProduct(productId, metadataTier);

  if (!planTier) {
    console.warn(
      `[Dodo Webhook] subscription.active: Unknown or unresolvable product_id (${productId}) for sub ${subscriptionId}`
    );
    return {
      handled: false,
      action: "unknown_product_id",
      organizationId: orgId,
    };
  }

  // Enforce strict 1:1 Dodo customer isolation before persisting subscription or linking customer.
  // On conflict, abort linking and activation cleanly (handled: true to avoid infinite retries).
  if (customerId) {
    const customerCheck = await assertCustomerBelongsToOrg(supabase, orgId, customerId);
    if (!customerCheck.ok) {
      return {
        handled: true,
        action: "customer_org_conflict_skipped",
        organizationId: orgId,
      };
    }
  }

  const updates = {
    status: "active",
    plan_tier: planTier,
    current_period_start: sub.previous_billing_date || sub.created_at || now.toISOString(),
    current_period_end: sub.next_billing_date || null,
    cancel_at_period_end: false,
  };

  return persistSubscriptionChange(supabase, {
    subscriptionId,
    orgId,
    eventAt: options?.eventTimestamp ?? now.toISOString(),
    existingSub,
    updates,
    upsertPayload: async () => ({
      id: subscriptionId,
      organization_id: orgId,
      customer_id: customerId,
      ...updates,
    }),
    linkCustomerId: customerId,
    action: "subscription_activated",
    errorContext: `Failed to apply subscription activation ${subscriptionId}`,
  });
}

/**
 * Handler for subscription.renewed
 */
export async function handleSubscriptionRenewed(
  supabase: SupabaseClient<Database>,
  payload: any,
  options?: WebhookHandlerOptions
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

  const existingSub = await getExistingSubscriptionState(supabase, subscriptionId);

  const now = new Date();
  const nextPeriodEnd = sub.next_billing_date || null;
  const subUpdates: SubscriptionUpdate = {
    status: "active",
    current_period_start: sub.previous_billing_date || now.toISOString(),
    current_period_end: nextPeriodEnd,
    cancel_at_period_end: false,
  };

  if (productId) {
    const productTier = resolveTierFromProduct(productId, metadataTier);
    if (!productTier) {
      console.warn(
        `[Dodo Webhook] subscription.renewed: Unknown product_id (${productId}) for sub ${subscriptionId}`
      );
      return {
        handled: false,
        action: "unknown_product_id",
        organizationId: orgId,
      };
    }
    subUpdates.plan_tier = productTier;
  }

  return persistSubscriptionChange(supabase, {
    subscriptionId,
    orgId,
    eventAt: options?.eventTimestamp ?? now.toISOString(),
    action: "subscription_renewed",
    existingSub,
    updates: subUpdates,
    upsertPayload: async () => {
      const defaults = await resolveMissingSubDefaults(supabase, orgId, customerId);
      const fallbackTier = resolveTierFromProduct(
        productId,
        metadataTier ?? (defaults.orgPlanTier && defaults.orgPlanTier !== "starter" ? defaults.orgPlanTier : null)
      );
      if (!fallbackTier) {
        return null;
      }
      return {
        id: subscriptionId,
        organization_id: orgId,
        customer_id: defaults.customerId,
        status: "active",
        plan_tier: fallbackTier,
        current_period_start: sub.previous_billing_date || sub.created_at || now.toISOString(),
        current_period_end: nextPeriodEnd,
        cancel_at_period_end: false,
      };
    },
    errorContext: `Failed to update renewed subscription ${subscriptionId}`,
  });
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
  },
  options?: WebhookHandlerOptions
): Promise<WebhookEventResult> {
  const sub = payload.data;
  const subscriptionId = sub.subscription_id;
  const customerId = sub.customer?.customer_id;
  const productId = sub.product_id || null;
  const metadataOrgId = sub.metadata?.organization_id || null;

  const orgId = await resolveOrganizationId(supabase, {
    metadataOrgId,
    subscriptionId,
    customerId,
  });

  const existingSub = await getExistingSubscriptionState(supabase, subscriptionId);

  const now = new Date();
  const periodEnd =
    config.periodEndOverride !== undefined
      ? config.periodEndOverride
      : sub.next_billing_date || undefined;

  const subUpdates: SubscriptionUpdate = {
    status: config.targetStatus,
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
    const productTier = resolveTierFromProduct(productId, sub.metadata?.target_tier);
    if (!productTier) {
      console.warn(
        `[Dodo Webhook] ${config.action}: Unknown product_id (${productId}) for sub ${subscriptionId}`
      );
      return {
        handled: false,
        action: "unknown_product_id",
        ...(orgId ? { organizationId: orgId } : {}),
      };
    }
    subUpdates.plan_tier = productTier;
  }

  return persistSubscriptionChange(supabase, {
    subscriptionId,
    orgId,
    eventAt: options?.eventTimestamp ?? now.toISOString(),
    action: config.action,
    existingSub,
    updates: subUpdates,
    upsertPayload: async () => {
      const resolvedOrgId = orgId!;
      const defaults = await resolveMissingSubDefaults(supabase, resolvedOrgId, customerId);
      const resolvedTier = resolveTierFromProduct(
        productId,
        sub.metadata?.target_tier ??
          (defaults.orgPlanTier && defaults.orgPlanTier !== "starter" ? defaults.orgPlanTier : null)
      );
      if (!resolvedTier) {
        return null;
      }
      return {
        id: subscriptionId,
        organization_id: resolvedOrgId,
        customer_id: defaults.customerId,
        status: config.targetStatus,
        plan_tier: resolvedTier,
        current_period_start: sub.previous_billing_date || sub.created_at || now.toISOString(),
        current_period_end: periodEnd ?? null,
        cancel_at_period_end: config.cancelAtPeriodEnd ?? false,
      };
    },
    errorContext: `Failed to update subscription ${subscriptionId} status to ${config.targetStatus}`,
  });
}

/**
 * Handler for subscription.on_hold
 */
export async function handleSubscriptionOnHold(
  supabase: SupabaseClient<Database>,
  payload: any,
  options?: WebhookHandlerOptions
): Promise<WebhookEventResult> {
  console.warn(
    `[Dodo Webhook] Subscription ${payload.data?.subscription_id} moved to on_hold.`
  );
  return updateSubscriptionStatusAndReconcile(
    supabase,
    payload,
    {
      targetStatus: "on_hold",
      action: "subscription_on_hold",
    },
    options
  );
}

/**
 * Handler for subscription.past_due (grace window before on_hold/cancelled)
 */
export async function handleSubscriptionPastDue(
  supabase: SupabaseClient<Database>,
  payload: any,
  options?: WebhookHandlerOptions
): Promise<WebhookEventResult> {
  const sub = payload.data;
  const graceEnd = sub.past_due_ends_at ?? sub.next_billing_date;
  console.warn(
    `[Dodo Webhook] Subscription ${sub?.subscription_id} entered past_due (grace ends: ${graceEnd || "unspecified"}).`
  );
  return updateSubscriptionStatusAndReconcile(
    supabase,
    payload,
    {
      targetStatus: "past_due",
      action: "subscription_past_due",
      periodEndOverride: graceEnd ?? undefined,
    },
    options
  );
}

/**
 * Handler for subscription.paused
 */
export async function handleSubscriptionPaused(
  supabase: SupabaseClient<Database>,
  payload: any,
  options?: WebhookHandlerOptions
): Promise<WebhookEventResult> {
  console.log(
    `[Dodo Webhook] Subscription ${payload.data?.subscription_id} paused.`
  );
  return updateSubscriptionStatusAndReconcile(
    supabase,
    payload,
    {
      targetStatus: "paused",
      action: "subscription_paused",
    },
    options
  );
}

/**
 * Handler for subscription.unpaused
 */
export async function handleSubscriptionUnpaused(
  supabase: SupabaseClient<Database>,
  payload: any,
  options?: WebhookHandlerOptions
): Promise<WebhookEventResult> {
  const status = payload.data?.status || "active";
  console.log(
    `[Dodo Webhook] Subscription ${payload.data?.subscription_id} unpaused (status: ${status}).`
  );
  return updateSubscriptionStatusAndReconcile(
    supabase,
    payload,
    {
      targetStatus: status,
      action: "subscription_unpaused",
      cancelAtPeriodEnd: false,
    },
    options
  );
}

/**
 * Handler for subscription.cancelled
 */
export async function handleSubscriptionCancelled(
  supabase: SupabaseClient<Database>,
  payload: any,
  options?: WebhookHandlerOptions
): Promise<WebhookEventResult> {
  const sub = payload.data;
  const subscriptionId = sub.subscription_id;
  const customerId = sub.customer?.customer_id;
  const productId = sub.product_id || null;
  const metadataOrgId = sub.metadata?.organization_id || null;

  const orgId = await resolveOrganizationId(supabase, {
    metadataOrgId,
    subscriptionId,
    customerId,
  });

  const existingSub = await getExistingSubscriptionState(supabase, subscriptionId);

  const now = new Date();
  const nextPeriodEnd = sub.next_billing_date || null;
  const subUpdates: SubscriptionUpdate = {
    status: "cancelled",
    cancel_at_period_end: true,
  };
  if (nextPeriodEnd) {
    subUpdates.current_period_end = nextPeriodEnd;
  }

  if (productId) {
    const productTier = resolveTierFromProduct(productId, sub.metadata?.target_tier);
    if (!productTier) {
      console.warn(
        `[Dodo Webhook] subscription.cancelled: Unknown product_id (${productId}) for sub ${subscriptionId}`
      );
      return {
        handled: false,
        action: "unknown_product_id",
        ...(orgId ? { organizationId: orgId } : {}),
      };
    }
  }

  // Mark subscription as cancelled (or upsert if row does not exist yet) and persist end of paid period
  return persistSubscriptionChange(supabase, {
    subscriptionId,
    orgId,
    eventAt: options?.eventTimestamp ?? now.toISOString(),
    action: "subscription_cancelled",
    existingSub,
    updates: subUpdates,
    upsertPayload: async () => {
      const resolvedOrgId = orgId!;
      const defaults = await resolveMissingSubDefaults(supabase, resolvedOrgId, customerId);
      const resolvedTier = resolveTierFromProduct(
        productId,
        sub.metadata?.target_tier ??
          (defaults.orgPlanTier && defaults.orgPlanTier !== "starter" ? defaults.orgPlanTier : null)
      );
      if (!resolvedTier) {
        return null;
      }
      return {
        id: subscriptionId,
        organization_id: resolvedOrgId,
        customer_id: defaults.customerId,
        status: "cancelled",
        plan_tier: resolvedTier,
        current_period_start: sub.previous_billing_date || sub.created_at || now.toISOString(),
        current_period_end: nextPeriodEnd,
        cancel_at_period_end: true,
      };
    },
    errorContext: `Failed to mark subscription ${subscriptionId} as cancelled`,
  });
}

/**
 * Handler for subscription.plan_changed
 */
export async function handleSubscriptionPlanChanged(
  supabase: SupabaseClient<Database>,
  payload: any,
  options?: WebhookHandlerOptions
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

  const existingSub = await getExistingSubscriptionState(supabase, subscriptionId);

  const now = new Date();
  const newTier = resolveTierFromProduct(productId, sub.metadata?.target_tier);
  if (!newTier) {
    console.warn(
      `[Dodo Webhook] subscription.plan_changed: Unknown or unresolvable product_id (${productId}) for sub ${subscriptionId}`
    );
    return {
      handled: false,
      action: "unknown_product_id",
      organizationId: orgId,
    };
  }
  const targetStatus = sub.status || "active";
  const nextPeriodEnd = sub.next_billing_date || null;

  // 1. Update (or upsert) subscription row
  return persistSubscriptionChange(supabase, {
    subscriptionId,
    orgId,
    eventAt: options?.eventTimestamp ?? now.toISOString(),
    action: "plan_changed",
    existingSub,
    updates: {
      plan_tier: newTier,
      status: targetStatus,
      current_period_start: sub.previous_billing_date || now.toISOString(),
      current_period_end: nextPeriodEnd,
    },
    upsertPayload: async () => {
      const defaults = await resolveMissingSubDefaults(supabase, orgId, customerId);
      return {
        id: subscriptionId,
        organization_id: orgId,
        customer_id: defaults.customerId,
        status: targetStatus,
        plan_tier: newTier,
        current_period_start: sub.previous_billing_date || sub.created_at || now.toISOString(),
        current_period_end: nextPeriodEnd,
        cancel_at_period_end: false,
      };
    },
    errorContext: `Failed to update subscription ${subscriptionId} on plan change`,
  });
}

/**
 * Handler for subscription.updated
 */
export async function handleSubscriptionUpdated(
  supabase: SupabaseClient<Database>,
  payload: any,
  options?: WebhookHandlerOptions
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

  const existingSub = await getExistingSubscriptionState(supabase, subscriptionId);

  const now = new Date();
  const updates: SubscriptionUpdate = {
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
    const productTier = resolveTierFromProduct(productId, sub.metadata?.target_tier);
    if (!productTier) {
      console.warn(
        `[Dodo Webhook] subscription.updated: Unknown product_id (${productId}) for sub ${subscriptionId}`
      );
      return {
        handled: false,
        action: "unknown_product_id",
        organizationId: orgId,
      };
    }
    updates.plan_tier = productTier;
  }

  return persistSubscriptionChange(supabase, {
    subscriptionId,
    orgId,
    eventAt: options?.eventTimestamp ?? now.toISOString(),
    action: "subscription_updated",
    existingSub,
    updates,
    upsertPayload: async () => {
      const defaults = await resolveMissingSubDefaults(supabase, orgId, customerId);
      const resolvedTier = resolveTierFromProduct(
        productId,
        sub.metadata?.target_tier ??
          (defaults.orgPlanTier && defaults.orgPlanTier !== "starter" ? defaults.orgPlanTier : null)
      );
      if (!resolvedTier) {
        return null;
      }
      return {
        id: subscriptionId,
        organization_id: orgId,
        customer_id: defaults.customerId,
        status: status || "active",
        plan_tier: resolvedTier,
        current_period_start: sub.previous_billing_date || sub.created_at || now.toISOString(),
        current_period_end: sub.next_billing_date || null,
        cancel_at_period_end: updates.cancel_at_period_end ?? false,
      };
    },
    errorContext: `Failed to update subscription ${subscriptionId}`,
  });
}

/**
 * Handler for subscription.failed
 */
export async function handleSubscriptionFailed(
  supabase: SupabaseClient<Database>,
  payload: any,
  options?: WebhookHandlerOptions
): Promise<WebhookEventResult> {
  console.warn(
    `[Dodo Webhook] Subscription ${payload.data?.subscription_id} failed.`
  );
  return updateSubscriptionStatusAndReconcile(
    supabase,
    payload,
    {
      targetStatus: "failed",
      action: "subscription_failed",
      cancelAtPeriodEnd: false,
    },
    options
  );
}

/**
 * Handler for subscription.expired
 */
export async function handleSubscriptionExpired(
  supabase: SupabaseClient<Database>,
  payload: any,
  options?: WebhookHandlerOptions
): Promise<WebhookEventResult> {
  console.log(
    `[Dodo Webhook] Subscription ${payload.data?.subscription_id} expired.`
  );
  return updateSubscriptionStatusAndReconcile(
    supabase,
    payload,
    {
      targetStatus: "expired",
      action: "subscription_expired",
      cancelAtPeriodEnd: false,
    },
    options
  );
}

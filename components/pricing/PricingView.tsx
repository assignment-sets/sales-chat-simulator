"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { notify } from "@/lib/toast";
import {
  PLAN_CONFIGS,
  PlanTier,
  normalizePlanTier,
  getPlanConfig,
} from "@/lib/plans";
import { PublicMotionProvider } from "@/components/public/PublicMotionProvider";
import { SegmentedControl } from "@/components/public/SegmentedControl";
import {
  EditorialTable,
  type EditorialTableColumn,
} from "@/components/public/EditorialTable";
import {
  EditorialAccordion,
  type AccordionEntry,
} from "@/components/public/EditorialAccordion";
import { LearnMoreChevron } from "@/components/public/transitions";
import {
  PricingTierCard,
  type PricingTierFeatureItem,
} from "@/components/pricing/PricingTierCard";
import { UsageStat } from "@/components/pricing/UsageStat";
import { cn } from "@/lib/utils";

export type Currency = "USD" | "INR";

export interface PricingViewProps {
  organizationId?: string;
  organizationName?: string;
  currentTier?: string | null;
  simulationsUsedThisMonth?: number;
  seatsUsed?: number;
  isAuthenticated?: boolean;
}

const CURRENCY_OPTIONS = [
  { value: "USD", label: "USD ($)" },
  { value: "INR", label: "INR (₹)" },
] as const;

const PRICE_MAP: Record<Currency, Record<PlanTier, string>> = {
  USD: {
    starter: "$0",
    solo: "$5",
    team: "$29",
    scale: "$79",
  },
  INR: {
    starter: "₹0",
    solo: "₹399",
    team: "₹1,999",
    scale: "₹5,499",
  },
};

const TIER_FEATURE_LISTS: Record<PlanTier, PricingTierFeatureItem[]> = {
  starter: [
    { label: "10 simulations / mo", included: true },
    { label: "1 workspace seat", included: true },
    { label: "Automated 1–5 scoring", included: true },
    { label: "Detailed AI coaching", included: false },
    { label: "Team oversight dashboard", included: false },
  ],
  solo: [
    { label: "50 simulations / mo", included: true },
    { label: "1 workspace seat", included: true },
    { label: "Automated 1–5 scoring", included: true },
    { label: "Detailed AI coaching", included: true },
    { label: "Team oversight dashboard", included: false },
  ],
  team: [
    { label: "200 simulations / mo", included: true },
    { label: "Up to 10 team seats", included: true },
    { label: "Automated 1–5 scoring", included: true },
    { label: "Detailed AI coaching", included: true },
    { label: "Team oversight dashboard", included: true },
  ],
  scale: [
    { label: "600 simulations / mo", included: true },
    { label: "Up to 50 team seats", included: true },
    { label: "Automated 1–5 scoring", included: true },
    { label: "Detailed AI coaching", included: true },
    { label: "Team oversight dashboard", included: true },
  ],
};

interface MatrixRow {
  capability: string;
  starter: string;
  solo: string;
  team: string;
  scale: string;
}

const MATRIX_ROWS: MatrixRow[] = [
  {
    capability: "Monthly simulations",
    starter: "10 / month",
    solo: "50 / month",
    team: "200 / month",
    scale: "600 / month",
  },
  {
    capability: "Workspace seats",
    starter: "1 seat",
    solo: "1 seat",
    team: "Up to 10 seats",
    scale: "Up to 50 seats",
  },
  {
    capability: "Real-time buyer personas",
    starter: "Included",
    solo: "Included",
    team: "Included",
    scale: "Included",
  },
  {
    capability: "Automated Jev 1–5 scoring",
    starter: "Included",
    solo: "Included",
    team: "Included",
    scale: "Included",
  },
  {
    capability: "Detailed AI coaching breakdown",
    starter: "—",
    solo: "Unlimited",
    team: "Unlimited",
    scale: "Unlimited",
  },
  {
    capability: "Team oversight dashboard",
    starter: "—",
    solo: "—",
    team: "Included",
    scale: "Included",
  },
  {
    capability: "Transcript export & review",
    starter: "Included",
    solo: "Included",
    team: "Included",
    scale: "Included",
  },
  {
    capability: "Billing currencies & tax invoices",
    starter: "Free",
    solo: "USD & INR (Dodo MoR)",
    team: "USD & INR (Dodo MoR)",
    scale: "USD & INR (Dodo MoR)",
  },
];

const MATRIX_COLUMNS: EditorialTableColumn<MatrixRow>[] = [
  {
    key: "capability",
    header: "Capability",
    widthClass: "w-[32%]",
    cellClassName: "font-medium text-[var(--ink-primary)]",
    render: (row) => row.capability,
  },
  {
    key: "starter",
    header: "Starter",
    widthClass: "w-[17%]",
    cellClassName: "tabular-nums",
    render: (row) => row.starter,
  },
  {
    key: "solo",
    header: "Solo",
    widthClass: "w-[17%]",
    cellClassName: "tabular-nums",
    render: (row) => row.solo,
  },
  {
    key: "team",
    header: "Team",
    widthClass: "w-[17%]",
    cellClassName: "font-medium text-[var(--ink-primary)] tabular-nums",
    render: (row) => row.team,
  },
  {
    key: "scale",
    header: "Scale",
    widthClass: "w-[17%]",
    cellClassName: "tabular-nums",
    render: (row) => row.scale,
  },
];

const BILLING_FAQS: AccordionEntry[] = [
  {
    id: "quota-reset",
    question: "When do monthly simulation quotas reset?",
    answer:
      "Monthly simulation pools reset automatically on the 1st of each calendar month at 00:00 UTC. Unused simulation credits do not roll over to the next month.",
  },
  {
    id: "upgrades-downgrades",
    question: "How do plan upgrades and downgrades work?",
    answer:
      "Upgrades take effect immediately with a prorated adjustment via Dodo Payments. Downgrades and cancellations take effect at the end of your current prepaid billing cycle, keeping your existing quota active until renewal.",
  },
  {
    id: "currencies-invoicing",
    question: "Which currencies and tax invoices are supported?",
    answer:
      "Billing is handled globally by our Merchant of Record, Dodo Payments, supporting both USD ($) and INR (₹) checkout with automatic VAT/GST calculation and official invoices.",
  },
  {
    id: "refund-eligibility",
    question: "What is your refund policy?",
    answer: (
      <>
        If you experience reproducible technical defects or duplicate charges, you can request a review within 14 calendar days of the transaction date. Read the full terms on our{" "}
        <Link
          href="/refund"
          className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
        >
          Refund Policy
        </Link>
        .
      </>
    ),
  },
];

export function PricingView({
  organizationId,
  organizationName,
  currentTier,
  simulationsUsedThisMonth = 0,
  seatsUsed = 0,
  isAuthenticated = true,
}: PricingViewProps) {
  const router = useRouter();
  const [currency, setCurrency] = useState<Currency>("USD");
  const [loadingTier, setLoadingTier] = useState<PlanTier | null>(null);

  const activeTier = normalizePlanTier(currentTier);
  const activePlan = getPlanConfig(activeTier);
  const hasActivePaidPlan = isAuthenticated && activeTier !== "starter";

  const handleAction = async (targetTier: PlanTier) => {
    if (!isAuthenticated) {
      router.push("/login");
      return;
    }
    // The current card is only actionable for paid plans ("Manage subscription").
    if (targetTier === activeTier && !hasActivePaidPlan) return;

    if (!organizationId) {
      notify.error("Workspace context missing. Please refresh and try again.");
      return;
    }

    if (hasActivePaidPlan || targetTier === "starter") {
      try {
        setLoadingTier(targetTier);
        const res = await fetch("/api/payments/portal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            organization_id: organizationId,
            returnUrl: window.location.href,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to open billing portal");
        if (!data.portalUrl) throw new Error("No billing portal URL returned");
        window.location.href = data.portalUrl;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : "Failed to open billing portal");
      } finally {
        setLoadingTier(null);
      }
      return;
    }

    try {
      setLoadingTier(targetTier);
      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organization_id: organizationId,
          tier: targetTier,
          currency,
          returnUrl: `${window.location.origin}/pricing`,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start checkout");
      if (!data.checkoutUrl) throw new Error("No checkout URL returned");
      window.location.href = data.checkoutUrl;
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Failed to start checkout");
    } finally {
      setLoadingTier(null);
    }
  };

  const simLimit = activePlan.quotas.monthly_simulations;
  const seatLimit = activePlan.quotas.team_seats;
  const now = new Date();
  const resetLabel = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)));

  const tiers: PlanTier[] = ["starter", "solo", "team", "scale"];

  return (
    <PublicMotionProvider>
      <div
        className={cn(
          "flex-1 px-5 sm:px-8 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-24",
          isAuthenticated
            ? "public-surface overflow-y-auto pt-10 sm:pt-12"
            : "pt-12 sm:pt-16"
        )}
      >
        <div className="mx-auto max-w-[1200px] space-y-16">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-8 border-b border-[var(--border-subtle)]">
            <div className="min-w-0">
              {isAuthenticated && (
                <Link
                  href="/chats"
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] mb-4 transition-colors public-focus"
                >
                  <ArrowLeft size={14} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
                  <span>Back to practice</span>
                </Link>
              )}
              <h1 className="public-heading text-[32px] sm:text-[44px] leading-[1.08] font-semibold tracking-[-0.025em] text-[var(--ink-primary)]">
                {isAuthenticated
                  ? "Plans & usage"
                  : "Predictable plans for reps and sales teams."}
              </h1>
              <p className="public-prose mt-2 text-[16px] sm:text-[17px] text-[var(--ink-secondary)]">
                {isAuthenticated ? (
                  <>
                    Billing for{" "}
                    <span className="font-medium text-[var(--ink-primary)]">
                      {organizationName}
                    </span>
                  </>
                ) : (
                  "Monthly simulation pools in USD or INR."
                )}
              </p>

              {isAuthenticated && (
                <div className="mt-7 flex flex-wrap gap-x-10 gap-y-4">
                  <UsageStat
                    label={`Simulations · resets ${resetLabel}`}
                    used={simulationsUsedThisMonth}
                    limit={simLimit}
                  />
                  <UsageStat label="Team seats" used={seatsUsed} limit={seatLimit} />
                </div>
              )}
            </div>

            <div className="self-start sm:self-auto shrink-0">
              <SegmentedControl
                options={CURRENCY_OPTIONS}
                value={currency}
                onChange={setCurrency}
                ariaLabel="Select billing currency"
                size="sm"
              />
            </div>
          </div>

          {/* 4-Column Pricing Cards (Shared with Landing Page) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
            {tiers.map((tierKey) => {
              const plan = PLAN_CONFIGS[tierKey];
              const isCurrent = isAuthenticated && tierKey === activeTier;
              const isFeatured = !isAuthenticated && tierKey === "team";
              const currentIsActionable = isCurrent && hasActivePaidPlan;

              const ctaLabel = isAuthenticated
                ? isCurrent
                  ? hasActivePaidPlan
                    ? "Manage subscription"
                    : "Current plan"
                  : hasActivePaidPlan
                    ? `Switch to ${plan.name}`
                    : `Upgrade to ${plan.name}`
                : tierKey === "starter"
                  ? "Start free"
                  : `Choose ${plan.name}`;

              return (
                <PricingTierCard
                  key={tierKey}
                  tierKey={tierKey}
                  name={plan.name}
                  tagline={plan.tagline}
                  priceText={PRICE_MAP[currency][tierKey]}
                  features={TIER_FEATURE_LISTS[tierKey]}
                  isFeatured={isFeatured}
                  isCurrent={isCurrent}
                  ctaLabel={ctaLabel}
                  href={!isAuthenticated ? "/login" : undefined}
                  onAction={
                    isAuthenticated && (!isCurrent || currentIsActionable)
                      ? () => handleAction(tierKey)
                      : undefined
                  }
                  disabled={loadingTier !== null}
                  isLoading={loadingTier === tierKey}
                  headingAs="h2"
                />
              );
            })}
          </div>

          {/* Feature Comparison & Billing FAQ */}
          <section className="pt-10 border-t border-[var(--border-subtle)] space-y-6">
            <div className="max-w-[44ch]">
              <h2 className="public-heading text-[24px] sm:text-[32px] font-semibold tracking-[-0.02em] leading-[1.15] text-[var(--ink-primary)]">
                Compare plan capabilities
              </h2>
              <p className="public-prose mt-2 text-[15px] text-[var(--ink-secondary)]">
                Buyer personas, live pacing, and transcript exports on every plan.
              </p>
            </div>

            <EditorialTable
              columns={MATRIX_COLUMNS}
              rows={MATRIX_ROWS}
              rowKey={(row) => row.capability}
            />
          </section>

          <section className="pt-10 border-t border-[var(--border-subtle)] grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
            <div className="lg:col-span-4 space-y-3">
              <h2 className="public-heading text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                Billing and quota questions
              </h2>
              <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                Need custom seat counts or procurement invoicing?{" "}
                <Link
                  href="/support"
                  className="t-learn inline-flex items-center gap-1 text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
                >
                  <span>Contact support</span>
                  <LearnMoreChevron />
                </Link>
              </p>
            </div>

            <div className="lg:col-span-8">
              <EditorialAccordion
                items={BILLING_FAQS}
                defaultOpenId="quota-reset"
              />
            </div>
          </section>
        </div>
      </div>
    </PublicMotionProvider>
  );
}

"use client";

import React, { useState } from "react";
import Link from "next/link";
import { PLAN_CONFIGS, type PlanTier } from "@/lib/plans";
import { SegmentedControl } from "@/components/public/SegmentedControl";
import { LearnMoreChevron } from "@/components/public/transitions";
import { PricingTierCard } from "@/components/pricing/PricingTierCard";

type Currency = "USD" | "INR";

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

const TIERS: PlanTier[] = ["starter", "solo", "team", "scale"];

export function PricingPreviewSection() {
  const [currency, setCurrency] = useState<Currency>("USD");

  return (
    <section className="max-w-[1200px] mx-auto px-5 sm:px-8 py-24 sm:py-32 lg:py-40 border-t border-[var(--border-subtle)]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10 sm:mb-14">
        <div>
          <h2 className="public-heading text-[28px] sm:text-[36px] xl:text-[40px] font-semibold tracking-[-0.018em] leading-[1.18] text-[var(--ink-primary)]">
            Start free, scale with your team.
          </h2>
          <p className="public-prose mt-3 text-[16px] leading-[1.65] text-[var(--ink-secondary)]">
            Monthly simulation quotas in USD or INR.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 shrink-0">
          <SegmentedControl
            options={CURRENCY_OPTIONS}
            value={currency}
            onChange={setCurrency}
            ariaLabel="Select pricing currency"
            size="sm"
          />
          <Link
            href="/pricing"
            className="t-learn inline-flex items-center gap-1 text-[14px] font-medium text-[var(--ink-primary)] underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] whitespace-nowrap public-focus"
          >
            <span>Compare all features</span>
            <LearnMoreChevron />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
        {TIERS.map((tierKey) => {
          const plan = PLAN_CONFIGS[tierKey];
          const isFeatured = tierKey === "team";
          const features = [
            {
              label: `${plan.quotas.monthly_simulations} simulations / mo`,
              included: true,
            },
            {
              label: `${plan.quotas.team_seats} ${plan.quotas.team_seats === 1 ? "seat" : "team seats"}`,
              included: true,
            },
            {
              label: plan.features.team_dashboard
                ? "Team dashboard & exports"
                : plan.features.detailed_ai_feedback
                  ? "Detailed Jev coaching"
                  : "1–5 turn scoring",
              included: true,
            },
          ];

          return (
            <PricingTierCard
              key={tierKey}
              tierKey={tierKey}
              landingPreview
              name={plan.name}
              tagline={plan.tagline}
              priceText={PRICE_MAP[currency][tierKey]}
              features={features}
              isFeatured={isFeatured}
              ctaLabel={tierKey === "starter" ? "Start free" : `Choose ${plan.name}`}
              href="/login"
              headingAs="h3"
            />
          );
        })}
      </div>
    </section>
  );
}

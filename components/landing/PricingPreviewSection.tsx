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
    <section className="mx-auto max-w-[1200px] border-t border-[var(--border-subtle)] px-5 py-16 sm:px-8 sm:py-20 lg:py-24">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-6 sm:mb-10">
        <div>
          <h2 className="public-heading text-[30px] font-semibold leading-[1.12] tracking-[-0.035em] sm:text-[38px] xl:text-[44px]">
            Plans for individuals and teams
          </h2>
          <p className="public-prose mt-3 text-[16px] leading-[1.65] text-[var(--ink-secondary)]">
            Start with {PLAN_CONFIGS.starter.quotas.monthly_simulations} free simulations a month. No credit card required.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <SegmentedControl
            options={CURRENCY_OPTIONS}
            value={currency}
            onChange={setCurrency}
            ariaLabel="Select pricing currency"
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

      <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:gap-5">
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

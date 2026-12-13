"use client";

import React from "react";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { type PlanTier } from "@/lib/plans";
import { Loader } from "@/components/ui/Loader";
import {
  LearnMoreChevron,
  NumberPopIn,
} from "@/components/public/transitions";
import { cn } from "@/lib/utils";

export interface PricingTierFeatureItem {
  label: string;
  included: boolean;
}

export interface PricingTierCardProps {
  tierKey: PlanTier;
  name: string;
  tagline: string;
  priceText: string;
  period?: string;
  features: readonly PricingTierFeatureItem[];
  isFeatured?: boolean;
  isCurrent?: boolean;
  ctaLabel: string;
  href?: string;
  onAction?: () => void;
  disabled?: boolean;
  isLoading?: boolean;
  landingPreview?: boolean;
  headingAs?: "h2" | "h3";
}

/**
 * Shared monochrome + restrained-accent pricing tier card used across `/` and `/pricing`.
 */
export function PricingTierCard({
  name,
  tagline,
  priceText,
  period = "/ month",
  features,
  isFeatured = false,
  isCurrent = false,
  ctaLabel,
  href,
  onAction,
  disabled = false,
  isLoading = false,
  landingPreview = false,
  headingAs = "h3",
}: PricingTierCardProps) {
  const Heading = headingAs;
  // One ink card per grid: the featured tier publicly, the active plan when signed in.
  const darkSurface = isFeatured || isCurrent;
  // The current card stays actionable only when a handler is supplied (e.g. "Manage subscription").
  const isInert = isCurrent && !onAction;

  const ctaClasses = cn(
    "t-learn w-full inline-flex items-center justify-center gap-1 h-10 rounded-full text-[13px] font-medium transition-[background-color,border-color,color,opacity] duration-(--duration-quick) ease-(--ease-out) public-focus select-none",
    darkSurface
      ? isInert
        ? "px-4 border border-[var(--surface-canvas)]/15 text-[var(--surface-canvas)]/60 cursor-default"
        : "ps-5 pe-4 bg-[var(--surface-canvas)] text-[var(--ink-primary)] hover:opacity-95 active:opacity-85"
      : "px-4 border border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] active:opacity-85",
    !isInert && !disabled && "cursor-pointer",
    disabled && !isInert && "opacity-50 pointer-events-none"
  );

  const ctaContent = isLoading ? (
    <Loader size="sm" tone="current" srLabel="Processing" />
  ) : (
    <>
      <span>{ctaLabel}</span>
      {darkSurface && !isInert && <LearnMoreChevron />}
    </>
  );

  return (
    <div
      className={cn(
        "rounded-2xl p-6 flex flex-col justify-between gap-6",
        landingPreview && "max-sm:p-5 max-sm:gap-4 lg:max-xl:p-5",
        darkSurface
          ? "bg-[var(--surface-ink)] text-[var(--surface-canvas)] surface-elevated"
          : "bg-[var(--surface-canvas)] surface-card-interactive"
      )}
    >
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <Heading
            className={cn(
              "text-[16px] font-semibold",
              darkSurface
                ? "text-[var(--surface-canvas)]"
                : "text-[var(--ink-primary)]"
            )}
          >
            {name}
          </Heading>
          {isCurrent ? (
            <span className="text-[12px] font-medium text-[var(--accent-text-on-ink)]">
              Current plan
            </span>
          ) : isFeatured ? (
            <span className="text-[12px] font-medium text-[var(--accent-text-on-ink)]">
              Most popular
            </span>
          ) : null}
        </div>

        <div className={cn("mt-4 flex items-baseline gap-1.5", landingPreview && "max-sm:mt-2")}>
          <span
            className={cn(
              "text-[34px] font-semibold tracking-[-0.03em] leading-none tabular-nums",
              landingPreview && "lg:max-xl:text-[30px]",
              darkSurface
                ? "text-[var(--surface-canvas)]"
                : "text-[var(--ink-primary)]"
            )}
          >
            <NumberPopIn value={priceText} />
          </span>
          <span
            className={cn(
              "text-[13px]",
              darkSurface
                ? "text-[var(--surface-canvas)]/70"
                : "text-[var(--ink-muted)]"
            )}
          >
            {period}
          </span>
        </div>

        <p
          className={cn(
            "mt-3 text-[13px] leading-[1.5]",
            landingPreview && "max-sm:mt-2 sm:min-h-[2lh]",
            darkSurface
              ? "text-[var(--surface-canvas)]/80"
              : "text-[var(--ink-secondary)]"
          )}
        >
          {tagline}
        </p>

        <ul
          className={cn(
            "mt-5 pt-4 border-t space-y-2.5 text-[13px]",
            landingPreview && "max-sm:mt-3 max-sm:pt-3 max-sm:space-y-1.5",
            darkSurface
              ? "border-[var(--surface-canvas)]/15 text-[var(--surface-canvas)]/90"
              : "border-[var(--border-subtle)] text-[var(--ink-secondary)]"
          )}
        >
          {features.map((item) => (
            <li
              key={item.label}
              className={cn(
                "flex items-start gap-2",
                !item.included &&
                  (darkSurface
                    ? "text-[var(--surface-canvas)]/45"
                    : "text-[var(--ink-muted)]")
              )}
            >
              {item.included ? (
                <Check
                  size={14}
                  strokeWidth={2}
                  absoluteStrokeWidth
                  className={cn(
                    "shrink-0 mt-0.5",
                    darkSurface
                      ? "text-[var(--accent-text-on-ink)]"
                      : "text-[var(--ink-primary)]"
                  )}
                  aria-hidden="true"
                />
              ) : (
                <Minus
                  size={14}
                  strokeWidth={2}
                  absoluteStrokeWidth
                  className={cn(
                    "shrink-0 mt-0.5",
                    darkSurface
                      ? "text-[var(--surface-canvas)]/35"
                      : "text-[var(--border-default)]"
                  )}
                  aria-hidden="true"
                />
              )}
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      </div>

      {href && !onAction ? (
        <Link href={href} className={ctaClasses}>
          {ctaContent}
        </Link>
      ) : (
        <button
          type="button"
          disabled={isInert || disabled}
          onClick={onAction}
          className={ctaClasses}
        >
          {ctaContent}
        </button>
      )}
    </div>
  );
}

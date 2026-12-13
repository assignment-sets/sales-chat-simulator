"use client";

import React from "react";
import { MatrixLoader, ScoreRing, SuccessCheckMark } from "@/components/public/transitions";

export interface AuthShowcasePanelProps {
  mode: "login" | "register";
}

const SHOWCASE_COPY = {
  login: {
    headline: "Drill objections before live calls.",
    subtitle: "Pick up your buyer drills and coaching notes.",
    buyerLine: "“We track renewals in spreadsheets. Why switch?”",
    repLine: "“Manual sheets lag billing. Let’s benchmark one cohort.”",
  },
  register: {
    headline: "Practice against skeptical buyers.",
    subtitle: "Bring your real pitch. Start free on Starter.",
    buyerLine: "“Infosec requires tenant isolation and SOC2 docs.”",
    repLine: "“We enforce row-level isolation with SOC2 Type II.”",
  },
} as const;

export function AuthShowcasePanel({ mode }: AuthShowcasePanelProps) {
  const copy = SHOWCASE_COPY[mode];

  return (
    <aside
      aria-label="Product preview"
      className="hidden lg:flex sticky top-0 h-dvh min-w-0 bg-[var(--surface-ink)] text-[var(--surface-canvas)] relative overflow-hidden"
    >
      {/* Subtle Light Architectural Grid on Deep Ink */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.06] select-none"
      >
        <svg className="h-full w-full stroke-[var(--surface-canvas)]" aria-hidden="true">
          <defs>
            <pattern
              id={`auth-grid-${mode}`}
              width="44"
              height="44"
              patternUnits="userSpaceOnUse"
            >
              <path d="M 44 0 L 0 0 0 44" fill="none" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#auth-grid-${mode})`} />
        </svg>
      </div>

      <div className="relative mx-auto flex h-full w-full max-w-[520px] flex-col justify-between px-10 py-12 xl:px-12 xl:py-14">
      {/* Top Editorial Headline */}
      <div className="relative space-y-3 max-w-[32ch]">
        <h2 className="public-heading text-[28px] xl:text-[32px] font-semibold tracking-[-0.025em] leading-[1.12] text-[var(--surface-canvas)]">
          {copy.headline}
        </h2>
        <p className="public-prose text-[15px] leading-[1.6] text-[var(--surface-canvas)]/75">
          {copy.subtitle}
        </p>
      </div>

      {/* Centerpiece: Concentric Live Turn Miniature */}
      <div className="relative my-10 rounded-2xl border border-white/10 bg-white/[0.04] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--surface-canvas)]/80">
            <MatrixLoader variant="scan" tone="on-ink" />
            <span>Jev turn scoring</span>
          </div>

          <div className="inline-flex items-center gap-2">
            <ScoreRing
              score={5}
              max={5}
              size={18}
              strokeWidth={2.25}
              accentOnMax={false}
              className="text-[var(--accent-text-on-ink)]"
              trackClassName="opacity-25 text-white"
            />
            <span className="font-mono tabular-nums text-[12px] font-semibold text-[var(--surface-canvas)]">
              5 / 5
            </span>
            <span className="text-[12px] font-medium text-[var(--accent-text-on-ink)] inline-flex items-center gap-1">
              <span>Deal advance</span>
              <SuccessCheckMark active size={13} />
            </span>
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl rounded-ss-xs bg-white/[0.06] border border-white/10 px-3.5 py-2.5 text-[13px] leading-[1.55] text-[var(--surface-canvas)]/85 max-w-[90%]">
            {copy.buyerLine}
          </div>
          <div className="flex justify-end">
            <div className="rounded-xl rounded-se-xs bg-[var(--surface-canvas)] text-[var(--ink-primary)] px-3.5 py-2.5 text-[13px] leading-[1.55] font-medium max-w-[90%]">
              {copy.repLine}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Trust Metadata */}
      <p className="relative text-[13px] text-[var(--surface-canvas)]/65 flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span>Free Starter plan</span>
        <span aria-hidden="true">·</span>
        <span>Multi-tenant RLS</span>
        <span aria-hidden="true">·</span>
        <span>Zero model training</span>
      </p>
      </div>
    </aside>
  );
}

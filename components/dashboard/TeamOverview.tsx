"use client";

import { useState, type ReactNode } from "react";
import { Coins, Info, MessageSquare } from "lucide-react";
import type { DashboardAnalytics, DashboardKpiSummary } from "@/app/api/dashboard/route";
import { SubtleNumber } from "@/components/public/transitions/SubtleNumber";
import { Card } from "@/components/ui/shadcn/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/shadcn/tooltip";
import { RatingStars } from "./DashboardUI";

function MetricCard({
  label,
  definition,
  value,
  suffix,
  footer,
}: {
  label: string;
  definition: string;
  value: number | null;
  suffix?: ReactNode;
  footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Card className="min-w-0 justify-between gap-3 rounded-2xl border-transparent bg-[var(--surface-canvas)] surface-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <dt className="text-[0.8125rem] font-medium text-muted-foreground">{label}</dt>
        <Tooltip open={open} onOpenChange={setOpen}>
          <TooltipTrigger
            type="button"
            aria-label={`About ${label.toLowerCase()}`}
            className="-me-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors duration-(--duration-quick) ease-(--ease-out) hover:bg-[var(--surface-subtle)] hover:text-foreground"
            onClick={(event) => {
              // Keep the definition open after a touch tap.
              event.preventDefault();
              setOpen(true);
            }}
          >
            <Info aria-hidden size={14} strokeWidth={1.75} />
          </TooltipTrigger>
          <TooltipContent sideOffset={6} collisionPadding={12} className="dashboard-definition max-w-60 text-sm">
            {definition}
          </TooltipContent>
        </Tooltip>
      </div>

      <dd
        dir="ltr"
        className="flex flex-wrap items-baseline text-[1.75rem] font-semibold tracking-[-0.025em] leading-[1.1] text-[var(--ink-primary)] sm:text-[2rem]"
      >
        {value === null ? (
          <>
            <span aria-hidden="true">&mdash;</span>
            <span className="sr-only">Unavailable</span>
          </>
        ) : (
          <>
            <SubtleNumber value={value} />
            {suffix}
          </>
        )}
      </dd>

      {footer && (
        <div className="text-[0.8125rem] leading-[1.35] text-muted-foreground">{footer}</div>
      )}
    </Card>
  );
}

export function TeamOverview({
  kpis,
  outcomes,
}: {
  kpis: DashboardKpiSummary;
  outcomes?: DashboardAnalytics["outcomes"];
}) {
  const closedCount = outcomes ? outcomes.won + outcomes.lost : 0;
  const winPercent = closedCount > 0 && outcomes ? Math.round((outcomes.won / closedCount) * 100) : 0;
  const participationPercent =
    kpis.totalMembersCount > 0
      ? Math.round((kpis.activeMembersCount / kpis.totalMembersCount) * 100)
      : null;

  return (
    <section aria-label="All-time team results" className="grid gap-3.5">
      <dl className="grid grid-cols-1 gap-3.5 min-[380px]:grid-cols-2 @min-[52rem]/dashboard:grid-cols-4 sm:gap-4">
        <MetricCard
          label="Win rate"
          value={kpis.winRate}
          suffix="%"
          definition="Percentage of closed deals won. Active simulations are excluded."
          footer={
            closedCount > 0 && outcomes ? (
              <div className="space-y-1.5">
                <p>
                  {outcomes.won.toLocaleString()} won · {outcomes.lost.toLocaleString()} lost
                </p>
                <div
                  aria-hidden="true"
                  className="h-1 w-full overflow-hidden rounded-full bg-[color-mix(in_oklch,var(--dashboard-lost)_78%,var(--surface-muted))]"
                >
                  <div
                    className="h-full bg-(--dashboard-won)"
                    style={{ width: `${winPercent}%` }}
                  />
                </div>
              </div>
            ) : (
              "Closed deals won"
            )
          }
        />

        <MetricCard
          label="Avg. score"
          value={kpis.avgScore}
          suffix={
            kpis.avgScore !== null && (
              <span className="ms-1 text-base font-normal text-muted-foreground">/ 5</span>
            )
          }
          definition="Average evaluation score across rated simulations, out of 5."
          footer={
            kpis.avgScore !== null ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="sr-only"> out of 5</span>
                <RatingStars score={kpis.avgScore} />
              </span>
            ) : (
              "No scored sessions yet"
            )
          }
        />

        <MetricCard
          label="Simulations"
          value={kpis.totalSimulations}
          definition="All simulations started in this workspace, including active sessions."
          footer={`${kpis.totalMessages.toLocaleString()} ${kpis.totalMessages === 1 ? "message" : "messages"} exchanged`}
        />

        <MetricCard
          label="Active reps"
          value={kpis.activeMembersCount}
          suffix={
            <span className="ms-1.5 text-base font-normal text-muted-foreground">
              / <SubtleNumber value={kpis.totalMembersCount} />
            </span>
          }
          definition="Team members who started at least one simulation, out of all members."
          footer={
            participationPercent !== null
              ? `${participationPercent}% team participation`
              : "No members yet"
          }
        />
      </dl>

      <dl className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/85 px-4 py-2.5 text-[0.8125rem]">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <div className="flex items-center gap-2">
            <dt className="flex items-center gap-1.5 text-muted-foreground">
              <MessageSquare size={14} strokeWidth={1.75} aria-hidden />
              Messages
            </dt>
            <dd className="font-semibold text-[var(--ink-primary)]">
              <SubtleNumber value={kpis.totalMessages} />
            </dd>
          </div>
          <span aria-hidden="true" className="hidden h-3.5 w-px bg-[var(--border-subtle)] sm:block" />
          <div className="flex items-center gap-2">
            <dt className="flex items-center gap-1.5 text-muted-foreground">
              <Coins size={14} strokeWidth={1.75} aria-hidden />
              AI tokens used
            </dt>
            <dd className="font-semibold text-[var(--ink-primary)]">
              <SubtleNumber value={kpis.totalTokens} />
            </dd>
          </div>
        </div>
        <span className="text-xs text-muted-foreground">All-time workspace totals</span>
      </dl>
    </section>
  );
}

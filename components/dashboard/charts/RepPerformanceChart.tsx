"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { DashboardMemberSummary as Member } from "@/app/api/dashboard/route";
import { Button } from "@/components/ui/shadcn/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Tabs, TabsContent } from "@/components/ui/shadcn/tabs";
import { ChartEmpty, ChartTabs, ComparisonBar, DashboardCard, MemberAvatar, PanelTitle, RatingStars } from "../DashboardUI";

const metrics = {
  winRate: { label: "Win rate", field: "winRate", max: 100 },
  avgScore: { label: "Avg. score", field: "avgScore", max: 5 },
  volume: { label: "Simulations", field: "simulationsCount", max: null },
  tokens: { label: "AI tokens", field: "tokensUsed", max: null },
} as const;

export type PerformanceMetric = keyof typeof metrics;
export type PerformanceView = "top" | "bottom";

export function rankMembers(members: Member[], metric: PerformanceMetric, view: PerformanceView) {
  const { field, max } = metrics[metric];
  const eligible = members.flatMap((member) => {
    const value = member[field];
    return value === null || value < 0 ? [] : [{ member, value }];
  });
  const reference = max ?? eligible.reduce<number>((largest, { value }) => Math.max(largest, value), 1);
  return eligible
    .sort((a, b) => view === "top" ? b.value - a.value : a.value - b.value)
    .slice(0, 5)
    .map(({ member, value }) => ({
      member,
      label: metric === "winRate" ? `${value}%` : metric === "avgScore" ? `${value} / 5` : value.toLocaleString(),
      percent: (value / reference) * 100,
    }));
}

export function RepPerformanceChart({ members, onSelectMember }: {
  members: Member[];
  onSelectMember: (member: Member) => void;
}) {
  const [metric, setMetric] = useState<PerformanceMetric>("winRate");
  const [view, setView] = useState<PerformanceView>("top");
  const rows = rankMembers(members, metric, view);

  return (
    <DashboardCard>
      <Tabs value={view} onValueChange={(value) => setView(value as PerformanceView)} className="flex-1 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PanelTitle>Rep performance</PanelTitle>
          <ChartTabs label="Rankings" options={[["top", "Top performers"], ["bottom", "Needs coaching"]]} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Select value={metric} onValueChange={(value) => setMetric(value as PerformanceMetric)}>
            <SelectTrigger
              aria-label="Performance metric"
              className="h-9 w-36 rounded-lg border-[var(--border-default)] bg-[var(--surface-canvas)] shadow-(--shadow-pill) hover:border-[var(--border-strong)]/35 data-[size=default]:h-9"
            >
              <SelectValue>{metrics[metric].label}</SelectValue>
            </SelectTrigger>
            <SelectContent
              position="popper"
              align="start"
              className="dashboard-options rounded-xl border-0 bg-[var(--surface-canvas)] p-1"
            >
              {Object.entries(metrics).map(([key, { label }]) => (
                <SelectItem key={key} value={key} className="rounded-lg py-2">
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {metric === "winRate" && rows.length > 0 && (
            <div className="flex gap-3 text-[0.8125rem] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-(--dashboard-won)" />
                Won
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-(--dashboard-lost)" />
                Lost
              </span>
            </div>
          )}
        </div>
        <TabsContent key={view} value={view} className="flex min-h-44 flex-1 flex-col">
          {rows.length === 0 ? (
            <ChartEmpty>No results for this metric yet.</ChartEmpty>
          ) : (
            <ol className="divide-y divide-[var(--border-subtle)]">
              {rows.map(({ member, label, percent }, index) => {
                const name = member.fullName || member.email;
                const score = metric === "avgScore" ? member.avgScore : null;
                return (
                  <li key={member.userId}>
                    <Button
                      variant="ghost"
                      className="group h-auto min-h-14 w-full justify-start gap-2.5 rounded-xl px-2 py-2.5 text-start whitespace-normal hover:bg-[var(--surface-subtle)]/80 has-[>svg]:px-2 @min-[25rem]:gap-3"
                      aria-label={`Inspect ${name}, ${metrics[metric].label} ${label}`}
                      disabled={!member.simulationsCount}
                      onClick={() => onSelectMember(member)}
                    >
                      <span className="w-4 text-center text-xs font-medium text-muted-foreground">
                        {index + 1}
                      </span>
                      <MemberAvatar member={member} />
                      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-2 @min-[24rem]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(3.25rem,auto)] @min-[28rem]:gap-x-4">
                        <span className="grid min-w-0 wrap-anywhere">
                          <bdi className="font-medium text-[var(--ink-primary)]">{name}</bdi>
                          <span className="text-xs font-normal text-muted-foreground">
                            {metric === "volume"
                              ? member.role
                              : `${member.simulationsCount.toLocaleString()} ${member.simulationsCount === 1 ? "session" : "sessions"}`}
                          </span>
                        </span>
                        <span className="col-span-full row-start-2 @min-[24rem]:col-span-1 @min-[24rem]:row-auto">
                          {score === null ? (
                            <ComparisonBar percent={percent} winRate={metric === "winRate"} />
                          ) : (
                            <RatingStars score={score} />
                          )}
                        </span>
                        <span
                          dir="ltr"
                          className="max-w-24 text-right font-semibold text-[var(--ink-primary)] wrap-anywhere @min-[28rem]:max-w-36"
                        >
                          {score ?? label}
                        </span>
                      </span>
                      <ChevronRight
                        aria-hidden
                        className="text-muted-foreground motion-safe:transition-transform motion-safe:duration-(--duration-quick) motion-safe:ease-(--ease-out) motion-safe:group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:motion-safe:group-hover:-translate-x-0.5"
                        strokeWidth={1.75}
                      />
                    </Button>
                  </li>
                );
              })}
            </ol>
          )}
        </TabsContent>
      </Tabs>
    </DashboardCard>
  );
}

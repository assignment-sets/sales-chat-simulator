"use client";

import { useState } from "react";
import { Cell, Pie, PieChart } from "recharts";
import type { DashboardAnalytics } from "@/app/api/dashboard/route";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/shadcn/chart";
import { cn } from "@/lib/utils";
import { ChartEmpty, DashboardCard, PanelTitle } from "../DashboardUI";

const config = {
  won: { label: "Won", color: "var(--dashboard-won)" },
  lost: { label: "Lost", color: "var(--dashboard-lost)" },
  active: { label: "Active", color: "var(--dashboard-active)" },
};
const outcomesOrder = ["won", "lost", "active"] as const;
type OutcomeKey = (typeof outcomesOrder)[number];

export function DealOutcomes({ outcomes }: { outcomes: DashboardAnalytics["outcomes"] }) {
  const [hoveredKey, setHoveredKey] = useState<OutcomeKey | null>(null);
  const { total } = outcomes;
  const slices = outcomesOrder.map((key) => ({
    key,
    count: outcomes[key],
    fill: `var(--color-${key})`,
  }));
  const visibleSlices = slices.filter(({ count }) => count > 0);

  return (
    <DashboardCard>
      <div>
        <PanelTitle>Deal outcomes</PanelTitle>
        <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">All time</p>
      </div>
      {total === 0 ? (
        <ChartEmpty>No deals to show yet.</ChartEmpty>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 @min-[21rem]:flex-row @min-[25rem]:gap-7">
          <div className="relative size-40 shrink-0 @min-[21rem]:h-48 @min-[21rem]:w-[46%] @min-[21rem]:max-w-48">
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <strong className="text-[1.75rem] font-semibold tracking-[-0.025em] leading-none text-[var(--ink-primary)] @min-[25rem]:text-[2rem]">
                {total.toLocaleString()}
              </strong>
              <span className="mt-1 text-xs text-muted-foreground">
                {total === 1 ? "session" : "sessions"}
              </span>
            </div>
            <ChartContainer config={config} className="size-full aspect-auto" dir="ltr">
              <PieChart accessibilityLayer aria-label="Share of all sessions by outcome">
                <ChartTooltip
                  cursor={false}
                  isAnimationActive={false}
                  content={
                    <ChartTooltipContent
                      hideLabel
                      nameKey="key"
                      className="rounded-xl border-0 bg-[var(--surface-canvas)] px-3 py-2 text-[0.8125rem] surface-elevated [&_span.font-mono]:font-sans"
                    />
                  }
                />
                <Pie
                  data={visibleSlices}
                  dataKey="count"
                  nameKey="key"
                  startAngle={90}
                  endAngle={-270}
                  innerRadius="72%"
                  outerRadius="94%"
                  paddingAngle={visibleSlices.length > 1 ? 3 : 0}
                  cornerRadius={5}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {visibleSlices.map((slice) => (
                    <Cell
                      key={slice.key}
                      fill={slice.fill}
                      fillOpacity={hoveredKey && hoveredKey !== slice.key ? 0.4 : 1}
                    />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>
          </div>

          <dl className="grid w-full grid-cols-3 gap-2 text-[0.8125rem] @min-[21rem]:max-w-60 @min-[21rem]:grid-cols-1 @min-[21rem]:gap-0 @min-[21rem]:divide-y @min-[21rem]:divide-[var(--border-subtle)]">
            {slices.map(({ key, count }) => {
              const dimmed = hoveredKey !== null && hoveredKey !== key;
              return (
                <div
                  key={key}
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") setHoveredKey(key);
                  }}
                  onPointerLeave={() => setHoveredKey(null)}
                  className={cn(
                    "flex flex-col items-center justify-between gap-1 rounded-lg px-2 py-2 transition-[opacity,background-color] duration-(--duration-quick) ease-(--ease-out) @min-[21rem]:-mx-2 @min-[21rem]:flex-row @min-[21rem]:py-3",
                    dimmed ? "opacity-55" : "opacity-100",
                    hoveredKey === key && "bg-[var(--surface-subtle)]/80"
                  )}
                >
                  <dt className="flex items-center gap-2 text-[var(--ink-secondary)]">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: config[key].color }}
                    />
                    {config[key].label}
                  </dt>
                  <dd className="flex flex-wrap items-baseline justify-center gap-x-1.5 font-semibold text-[var(--ink-primary)] @min-[21rem]:justify-end">
                    {count.toLocaleString()}
                    <span className="text-end font-normal text-muted-foreground @min-[21rem]:w-10">
                      {Math.round((count / total) * 100)}%
                    </span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      )}
    </DashboardCard>
  );
}

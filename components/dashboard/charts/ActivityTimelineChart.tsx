"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Rectangle,
  XAxis,
  YAxis,
  type BarShapeProps,
} from "recharts";
import type { DashboardActivityPoint } from "@/app/api/dashboard/route";
import { ChartContainer, ChartTooltip } from "@/components/ui/shadcn/chart";
import { ChartEmpty, DashboardCard, PanelTitle } from "../DashboardUI";

const activityConfig = {
  wonCount: { label: "Won", color: "var(--dashboard-won)" },
  remaining: { label: "Other", color: "var(--dashboard-track)" },
};

export function activitySeries(timeline: DashboardActivityPoint[]) {
  return timeline.map((day) => ({ ...day, remaining: day.count - day.wonCount }));
}

function WonBarShape(props: BarShapeProps) {
  const { x, y, width, height, fill, payload } = props;
  const hasRemaining =
    Boolean(payload) && typeof payload.remaining === "number" && payload.remaining > 0;

  return (
    <Rectangle
      x={x}
      y={y}
      width={width}
      height={height}
      fill={fill}
      radius={hasRemaining ? [0, 0, 0, 0] : [5, 5, 0, 0]}
    />
  );
}

export function ActivityTimelineChart({ timeline }: { timeline: DashboardActivityPoint[] }) {
  const total = timeline.reduce((sum, day) => sum + day.count, 0);
  const won = timeline.reduce((sum, day) => sum + day.wonCount, 0);
  const other = Math.max(0, total - won);
  const peak = Math.max(0, ...timeline.map((day) => day.count));
  const yMax = Math.max(3, peak);

  return (
    <DashboardCard>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2.5">
        <div>
          <PanelTitle>Practice activity</PanelTitle>
          <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">Last 14 days</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-xs bg-(--dashboard-won)" />
            <span className="font-medium text-[var(--ink-primary)]">{won.toLocaleString()}</span> won
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-xs bg-(--dashboard-track)" />
            <span className="font-medium text-[var(--ink-primary)]">{other.toLocaleString()}</span> other
          </span>
          <span className="hidden text-muted-foreground/80 @min-[28rem]:inline">
            · {total.toLocaleString()} total
          </span>
        </div>
      </div>

      <div className="flex h-52 min-w-0 items-stretch" dir="ltr">
        {total === 0 ? (
          <ChartEmpty>No simulations in the last 14 days.</ChartEmpty>
        ) : (
          <ChartContainer config={activityConfig} className="aspect-auto h-full w-full text-xs">
            <BarChart
              accessibilityLayer
              aria-label="Daily simulations and wins"
              data={activitySeries(timeline)}
              margin={{ top: 10, right: 8, bottom: 0, left: 0 }}
              maxBarSize={24}
              barCategoryGap="30%"
            >
              <CartesianGrid vertical={false} stroke="var(--border-subtle)" strokeDasharray="3 4" />
              <XAxis
                dataKey="label"
                axisLine={{ stroke: "var(--border-subtle)" }}
                tickLine={false}
                tickMargin={10}
                minTickGap={20}
                interval="preserveStartEnd"
              />
              <YAxis
                width={30}
                domain={[0, yMax]}
                allowDecimals={false}
                tickCount={Math.min(4, yMax + 1)}
                axisLine={false}
                tickLine={false}
                tickMargin={8}
              />
              <ChartTooltip
                isAnimationActive={false}
                cursor={{ fill: "var(--surface-subtle)", radius: 6 }}
                content={({ active, payload }) => {
                  const day: DashboardActivityPoint | undefined = payload?.[0]?.payload;
                  if (!active || !day) return null;
                  const dayOther = Math.max(0, day.count - day.wonCount);
                  return (
                    <div className="grid min-w-36 gap-1.5 rounded-xl bg-[var(--surface-canvas)] px-3.5 py-2.5 text-[0.8125rem] tabular-nums surface-elevated">
                      <strong className="font-semibold text-[var(--ink-primary)]">{day.label}</strong>
                      <div className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <span className="size-2 rounded-xs bg-(--dashboard-won)" />
                          Won
                        </span>
                        <span className="font-medium text-[var(--ink-primary)]">
                          {day.wonCount.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <span className="size-2 rounded-xs bg-(--dashboard-track)" />
                          Other
                        </span>
                        <span className="font-medium text-[var(--ink-primary)]">
                          {dayOther.toLocaleString()}
                        </span>
                      </div>
                      <div className="border-t border-[var(--border-subtle)] pt-1 text-xs text-muted-foreground">
                        {day.count.toLocaleString()} {day.count === 1 ? "simulation" : "simulations"} total
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="wonCount"
                stackId="sessions"
                fill="var(--color-wonCount)"
                shape={WonBarShape}
                isAnimationActive={false}
              />
              <Bar
                dataKey="remaining"
                stackId="sessions"
                fill="var(--color-remaining)"
                radius={[5, 5, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ChartContainer>
        )}
      </div>
    </DashboardCard>
  );
}

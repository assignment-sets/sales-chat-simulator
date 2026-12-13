"use client";

import { Star } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, Rectangle, XAxis, YAxis, type BarShapeProps } from "recharts";
import type { DashboardAnalytics } from "@/app/api/dashboard/route";
import { ChartContainer, ChartTooltip } from "@/components/ui/shadcn/chart";
import { Tabs, TabsContent } from "@/components/ui/shadcn/tabs";
import { cn } from "@/lib/utils";
import { ChartEmpty, ChartTabs, ComparisonBar, DashboardCard, PanelTitle, scoreBand } from "../DashboardUI";

const scoreConfig = {
  low: { color: "var(--dashboard-lost)" },
  fair: { color: "var(--dashboard-mid)" },
  high: { color: "var(--dashboard-won)" },
};

const bandStarColors = {
  low: "text-(--dashboard-lost)",
  fair: "text-(--dashboard-mid)",
  high: "text-(--dashboard-won)",
};

export function scoreSeries(distribution: DashboardAnalytics["scoreDistribution"]) {
  return [1, 2, 3, 4, 5].map((score) => {
    const { count = 0, percentage = 0 } = distribution.find((row) => row.score === score) ?? {};
    const band = scoreBand(score);
    return { score, count, percentage, band, fill: `var(--color-${band})` };
  });
}

function ScoreBarShape(props: BarShapeProps) {
  const { x, y, width, height, fill } = props;
  if (!height || height <= 0) {
    return <Rectangle x={x} y={y} width={width} height={0} fill="transparent" />;
  }
  return <Rectangle x={x} y={y} width={width} height={height} fill={fill} radius={[6, 6, 0, 0]} />;
}

function ScoreDistribution({ distribution }: { distribution: DashboardAnalytics["scoreDistribution"] }) {
  const scores = scoreSeries(distribution);
  const total = scores.reduce((sum, row) => sum + row.count, 0);
  if (!total) return <ChartEmpty>No simulations have been scored yet.</ChartEmpty>;

  return (
    <>
      <p className="text-[0.8125rem] text-muted-foreground">
        {total.toLocaleString()} scored {total === 1 ? "session" : "sessions"}
      </p>
      <ChartContainer
        config={scoreConfig}
        className="mt-1 min-h-40 max-h-64 w-full flex-1 aspect-auto text-sm"
        dir="ltr"
      >
        <BarChart
          accessibilityLayer
          aria-label="Sessions by evaluation score"
          data={scores}
          margin={{ top: 24, left: 4, right: 4, bottom: 0 }}
          maxBarSize={36}
          barCategoryGap="26%"
        >
          <CartesianGrid vertical={false} stroke="var(--border-subtle)" strokeDasharray="3 4" />
          <XAxis hide dataKey="score" />
          <YAxis
            hide
            allowDecimals={false}
            domain={[0, (dataMax: number) => Math.max(dataMax, 3)]}
          />
          <ChartTooltip
            isAnimationActive={false}
            cursor={{ fill: "var(--surface-subtle)", radius: 8 }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload;
              if (!active || !point) return null;
              return (
                <div className="grid gap-1 rounded-xl bg-[var(--surface-canvas)] px-3.5 py-2.5 text-[0.8125rem] tabular-nums surface-elevated">
                  <strong className="font-semibold text-[var(--ink-primary)]">
                    Score {point.score} of 5
                  </strong>
                  <span className="text-muted-foreground">
                    <span className="font-medium text-[var(--ink-primary)]">
                      {point.count.toLocaleString()}
                    </span>{" "}
                    {point.count === 1 ? "session" : "sessions"} ({point.percentage}%)
                  </span>
                </div>
              );
            }}
          />
          <Bar
            dataKey="count"
            shape={ScoreBarShape}
            background={{ fill: "var(--dashboard-slot)", radius: 6 }}
            isAnimationActive={false}
          >
            <LabelList
              dataKey="count"
              position="top"
              offset={8}
              fill="var(--ink-primary)"
              fontSize={13}
              fontWeight={600}
              formatter={(value) => (Number(value) > 0 ? String(value) : "")}
            />
          </Bar>
        </BarChart>
      </ChartContainer>
      <dl dir="ltr" className="grid grid-cols-5 border-t border-[var(--border-subtle)] pt-2.5 text-center">
        {scores.map(({ score, count, percentage, band }) => (
          <div key={score}>
            <dt className="flex items-center justify-center gap-1 text-sm font-medium text-[var(--ink-primary)]">
              <span className="sr-only">Score </span>
              {score}
              <Star size={12} fill="currentColor" className={bandStarColors[band]} aria-hidden />
            </dt>
            <dd className="mt-0.5 text-xs text-muted-foreground">
              <span className="sr-only">
                {count} {count === 1 ? "session" : "sessions"},{" "}
              </span>
              {percentage}%
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export function ScenarioScoreChart({
  scoreDistribution,
  scenarioBreakdown,
}: Pick<DashboardAnalytics, "scoreDistribution" | "scenarioBreakdown">) {
  const maximum = Math.max(1, ...scenarioBreakdown.map((row) => row.count));

  return (
    <DashboardCard>
      <Tabs defaultValue="scores" className="flex-1 gap-4 text-sm">
        <div className="flex flex-col items-start justify-between gap-3 @min-[28rem]:flex-row @min-[28rem]:items-center">
          <PanelTitle>Evaluation insights</PanelTitle>
          <ChartTabs label="Evaluation insights" options={[["scores", "Scores"], ["scenarios", "Scenarios"]]} />
        </div>
        <TabsContent value="scores" className="min-h-60 data-[state=active]:flex data-[state=active]:flex-col">
          <ScoreDistribution distribution={scoreDistribution} />
        </TabsContent>
        <TabsContent value="scenarios" className="min-h-60 data-[state=active]:flex data-[state=active]:flex-col">
          {scenarioBreakdown.length === 0 ? (
            <ChartEmpty>No scenarios recorded yet.</ChartEmpty>
          ) : (
            <dl className="divide-y divide-[var(--border-subtle)]">
              {scenarioBreakdown.map(({ productName, count, winRate }) => (
                <div
                  key={productName}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3 first:pt-1 last:pb-1"
                >
                  <dt className="min-w-0 font-medium text-[var(--ink-primary)] wrap-anywhere">
                    <bdi>{productName}</bdi>
                  </dt>
                  <dd className="flex flex-wrap items-baseline gap-x-3 text-[0.8125rem] text-muted-foreground">
                    <span>
                      {count.toLocaleString()} {count === 1 ? "session" : "sessions"}
                    </span>
                    <span
                      className={cn(
                        "min-w-16 text-end font-medium",
                        winRate === null
                          ? "text-muted-foreground"
                          : winRate >= 50
                            ? "text-(--dashboard-won-text)"
                            : "text-(--dashboard-lost-text)"
                      )}
                    >
                      {winRate === null ? "—" : `${winRate}% won`}
                    </span>
                  </dd>
                  <dd className="w-full">
                    <ComparisonBar percent={(count / maximum) * 100} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </TabsContent>
      </Tabs>
    </DashboardCard>
  );
}

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DashboardMemberSummary } from "@/app/api/dashboard/route";
import { TooltipProvider } from "@/components/ui/shadcn/tooltip";
import { TeamOverview } from "@/components/dashboard/TeamOverview";
import { RatingStars, scoreBand } from "@/components/dashboard/DashboardUI";
import { ActivityTimelineChart, activitySeries } from "@/components/dashboard/charts/ActivityTimelineChart";
import { DealOutcomes } from "@/components/dashboard/charts/DealOutcomes";
import { rankMembers, RepPerformanceChart } from "@/components/dashboard/charts/RepPerformanceChart";
import { ScenarioScoreChart, scoreSeries } from "@/components/dashboard/charts/ScenarioScoreChart";

const members: DashboardMemberSummary[] = Array.from({ length: 8 }, (_, index) => ({
  userId: String(index),
  email: `rep${index}@example.test`,
  fullName: `Rep ${index}`,
  role: "member",
  joinedAt: "2026-12-01",
  simulationsCount: index,
  messagesCount: index * 2,
  tokensUsed: index * 10,
  winRate: index ? (index - 1) * 10 : null,
  avgScore: index ? 5 - index / 2 : null,
  lastActiveAt: null,
}));

describe("Dashboard rankings", () => {
  it.each([
    ["winRate", "top", "76543"],
    ["winRate", "bottom", "12345"],
    ["avgScore", "top", "12345"],
    ["avgScore", "bottom", "76543"],
    ["volume", "top", "76543"],
    ["tokens", "bottom", "01234"],
  ] as const)("ranks the five eligible reps for %s (%s)", (metric, view, expected) => {
    const rows = rankMembers(members, metric, view);
    expect(rows.map(({ member }) => member.userId).join("")).toBe(expected);
    expect(members[0].userId).toBe("0");
  });

  it("uses the whole team as the volume reference and shows a true zero", () => {
    const rows = rankMembers(members, "volume", "bottom");
    expect(rows[0].percent).toBe(0);
    expect(rows[4].percent).toBeCloseTo(400 / 7);
    expect(rankMembers(members, "winRate", "bottom")[0]).toMatchObject({ label: "0%", percent: 0 });
  });

  it("links eligible results to inspection and omits reps with no win rate", () => {
    const html = renderToStaticMarkup(createElement(RepPerformanceChart, {
      members: members.slice(0, 2), onSelectMember: vi.fn(),
    }));
    expect(html).toContain('aria-label="Inspect Rep 1, Win rate 0%"');
    expect(html).not.toContain("Inspect Rep 0");
    expect(html).toContain("Needs coaching");
  });

  it("shows fractional ratings on the same five-point scale as the distribution", () => {
    expect([1, 2.9, 3, 3.9, 4, 5].map(scoreBand)).toEqual(["low", "low", "fair", "fair", "high", "high"]);
    const html = renderToStaticMarkup(createElement(RatingStars, { score: 3.5 }));
    expect(html.match(/inset\(0 0%/g)).toHaveLength(3);
    expect(html).toContain("inset(0 50%");
    expect(html.match(/inset\(0 100%/g)).toHaveLength(1);
  });
});

describe("Dashboard metrics", () => {
  it("keeps all five score positions and shares even when a score has no sessions", () => {
    const scores = scoreSeries([
      { score: 5, count: 2, percentage: 67 },
      { score: 1, count: 1, percentage: 33 },
    ]);
    expect(scores.map(({ count }) => count)).toEqual([1, 0, 0, 0, 2]);
    expect(scores.map(({ percentage }) => percentage)).toEqual([33, 0, 0, 0, 67]);
    expect(scores.map(({ fill }) => fill)).toEqual([
      "var(--color-low)", "var(--color-low)", "var(--color-fair)", "var(--color-high)", "var(--color-high)",
    ]);
  });

  it("stacks wins within daily totals, including days where every simulation was won", () => {
    const day = { date: "2026-12-01", label: "Dec 1", count: 5, wonCount: 2 };
    const daily = activitySeries([day, { ...day, wonCount: 5 }]);
    expect(daily.map(({ remaining }) => remaining)).toEqual([3, 0]);
    for (const row of daily) expect(row.remaining + row.wonCount).toBe(row.count);
  });

  it("shows zero win rate, unavailable score and exact token totals", () => {
    const html = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(TeamOverview, {
      kpis: {
        winRate: 0, avgScore: null, activeMembersCount: 1, totalMembersCount: 2,
        totalMessages: 2, totalSimulations: 1, totalTokens: 12345678901,
      },
    })));
    expect(html).toContain('>0</span>%');
    expect(html).toContain("—");
    expect(html).toContain("12,345,678,901");
  });

  it("displays outcome shares of all sessions separately from the closed-deal win rate", () => {
    const html = renderToStaticMarkup(createElement(DealOutcomes, {
      outcomes: { won: 3, lost: 1, active: 6, total: 10, winRate: 75 },
    }));
    for (const share of ["30%", "10%", "60%"]) expect(html).toContain(share);
    expect(html).not.toContain("75%");
  });

  it("explains missing data for each default analytics panel", () => {
    expect(renderToStaticMarkup(createElement(ActivityTimelineChart, {
      timeline: [{ date: "2026-12-01", label: "Dec 1", count: 0, wonCount: 0 }],
    }))).toContain("No simulations in the last 14 days");
    expect(renderToStaticMarkup(createElement(DealOutcomes, {
      outcomes: { won: 0, lost: 0, active: 0, total: 0, winRate: null },
    }))).toContain("No deals");
    expect(renderToStaticMarkup(createElement(RepPerformanceChart, {
      members: [members[0]], onSelectMember: vi.fn(),
    }))).toContain("No results for this metric");
    expect(renderToStaticMarkup(createElement(ScenarioScoreChart, {
      scoreDistribution: [], scenarioBreakdown: [],
    }))).toContain("No simulations have been scored");
  });
});

import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupMockAuth } from "../utils/mock-supabase";
import * as cacheModule from "@/lib/cache";
import { dashboardKey } from "@/lib/cache/keys";
import { CACHE_TTLS } from "@/lib/cache/policies";
import * as dashboardModule from "@/lib/dashboard";
import type { DashboardPayload } from "@/lib/dashboard";

class NextRedirectError extends Error {
  readonly url: string;
  constructor(url: string) {
    super(`NEXT_REDIRECT:${url}`);
    this.url = url;
  }
}

const redirectMock = vi.fn((url: string): never => {
  throw new NextRedirectError(url);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

import DashboardPage from "@/app/dashboard/page";
import DashboardLoading from "@/app/dashboard/loading";
import { TeamDashboard } from "@/components/dashboard/TeamDashboard";

const samplePayload: DashboardPayload = {
  kpis: {
    totalSimulations: 12,
    totalMessages: 84,
    totalTokens: 9200,
    activeMembersCount: 2,
    totalMembersCount: 3,
    winRate: 75,
    avgScore: 4.3,
  },
  analytics: {
    outcomes: {
      won: 6,
      lost: 2,
      active: 4,
      total: 12,
      winRate: 75,
    },
    scoreDistribution: [
      { score: 1, count: 0, percentage: 0 },
      { score: 2, count: 0, percentage: 0 },
      { score: 3, count: 1, percentage: 13 },
      { score: 4, count: 4, percentage: 50 },
      { score: 5, count: 3, percentage: 37 },
    ],
    activityTimeline: [
      { date: "2026-12-14", label: "Dec 14", count: 3, wonCount: 2 },
    ],
    scenarioBreakdown: [
      {
        productName: "Enterprise Cloud",
        count: 8,
        wonCount: 5,
        winRate: 71,
        avgScore: 4.4,
      },
    ],
  },
  members: [
    {
      userId: "user-owner-1",
      email: "alice@acme.com",
      fullName: "Alice Owner",
      role: "owner",
      joinedAt: "2026-01-01T00:00:00Z",
      simulationsCount: 7,
      messagesCount: 50,
      tokensUsed: 5200,
      winRate: 80,
      avgScore: 4.5,
      lastActiveAt: "2026-12-14T10:00:00Z",
    },
  ],
  organization: {
    id: "org-team-1",
    name: "Acme Sales",
    slug: "acme-sales",
  },
};

describe("DashboardPage server component", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    redirectMock.mockClear();
  });

  it("loads initialData via cached + loadDashboard for authorized owner/admin on team/scale tier", async () => {
    const { mockClient } = setupMockAuth({
      userId: "user-admin-1",
      role: "admin",
      planTier: "team",
      orgId: "org-team-1",
    });

    const loadSpy = vi
      .spyOn(dashboardModule, "loadDashboard")
      .mockResolvedValue(samplePayload);
    const cachedSpy = vi
      .spyOn(cacheModule, "cached")
      .mockImplementation(async (_key, _ttl, loader) => loader());

    const element = await DashboardPage();

    expect(cachedSpy).toHaveBeenCalledWith(
      dashboardKey("org-team-1"),
      CACHE_TTLS.dashboard,
      expect.any(Function)
    );
    expect(loadSpy).toHaveBeenCalledWith(mockClient, "org-team-1");
    expect(isValidElement(element)).toBe(true);
    expect(element.type).toBe(TeamDashboard);
    expect(element.props).toEqual({
      initialData: samplePayload,
      initialLoadFailed: false,
    });
  });

  it("redirects non-admin members to /chats without loading dashboard data", async () => {
    setupMockAuth({
      userId: "user-member-1",
      role: "member",
      planTier: "scale",
      orgId: "org-scale-1",
    });

    const cachedSpy = vi.spyOn(cacheModule, "cached");
    const loadSpy = vi.spyOn(dashboardModule, "loadDashboard");

    await expect(DashboardPage()).rejects.toMatchObject({ url: "/chats" });
    expect(redirectMock).toHaveBeenCalledWith("/chats");
    expect(cachedSpy).not.toHaveBeenCalled();
    expect(loadSpy).not.toHaveBeenCalled();
  });

  it("renders the upgrade gate on starter tier without loading dashboard data", async () => {
    setupMockAuth({
      userId: "user-owner-1",
      role: "owner",
      planTier: "starter",
      orgId: "org-starter-1",
    });

    const cachedSpy = vi.spyOn(cacheModule, "cached");
    const loadSpy = vi.spyOn(dashboardModule, "loadDashboard");

    const element = await DashboardPage();
    const html = renderToStaticMarkup(element);

    expect(cachedSpy).not.toHaveBeenCalled();
    expect(loadSpy).not.toHaveBeenCalled();
    expect(html).toContain("Team dashboard");
    expect(html).toContain("View plans and pricing");
    expect(html).toContain("/pricing");
  });

  it("gracefully passes initialData={null} and initialLoadFailed={true} when loader fails", async () => {
    setupMockAuth({
      userId: "user-owner-1",
      role: "owner",
      planTier: "scale",
      orgId: "org-fail-1",
    });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(cacheModule, "cached").mockRejectedValue(
      new dashboardModule.DashboardLoadError("Failed to fetch organization chats")
    );

    const element = await DashboardPage();

    expect(errorSpy).toHaveBeenCalled();
    expect(isValidElement(element)).toBe(true);
    expect(element.type).toBe(TeamDashboard);
    expect(element.props).toEqual({
      initialData: null,
      initialLoadFailed: true,
    });
  });
});

describe("TeamDashboard initial render states", () => {
  it("renders KPIs and dashboard content immediately when initialData is provided (no loading spinner)", () => {
    const html = renderToStaticMarkup(
      createElement(TeamDashboard, {
        initialData: samplePayload,
        initialLoadFailed: false,
      })
    );

    expect(html).toContain("Team dashboard");
    expect(html).toContain("Alice Owner");
    expect(html).toContain("75");
    expect(html).toContain("9,200");
    expect(html).not.toContain("Loading team results");
    expect(html).not.toContain("Team dashboard unavailable");
  });

  it("renders the unavailable / Try again state immediately when initialLoadFailed is true", () => {
    const html = renderToStaticMarkup(
      createElement(TeamDashboard, {
        initialData: null,
        initialLoadFailed: true,
      })
    );

    expect(html).toContain("Team dashboard unavailable");
    expect(html).toContain("Try again");
    expect(html).not.toContain("Loading team results");
  });

  it("defaults to loading spinner when rendered without props (backward compatible)", () => {
    const html = renderToStaticMarkup(createElement(TeamDashboard));
    expect(html).toContain("Loading team results");
  });

  it("DashboardLoading matches the TeamDashboard loading fallback", () => {
    const html = renderToStaticMarkup(createElement(DashboardLoading));
    expect(html).toContain("team-dashboard");
    expect(html).toContain("Loading team results");
  });
});

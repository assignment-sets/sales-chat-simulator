"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Direction } from "radix-ui";
import type {
  DashboardAnalytics,
  DashboardKpiSummary,
  DashboardMemberSummary,
} from "@/lib/dashboard";
import { Loader } from "@/components/ui/Loader";
import { Button } from "@/components/ui/shadcn/button";
import { Empty, EmptyDescription, EmptyTitle } from "@/components/ui/shadcn/empty";
import { TooltipProvider } from "@/components/ui/shadcn/tooltip";
import { notify } from "@/lib/toast";
import { ActivityTimelineChart } from "./charts/ActivityTimelineChart";
import { DealOutcomes } from "./charts/DealOutcomes";
import { RepPerformanceChart } from "./charts/RepPerformanceChart";
import { ScenarioScoreChart } from "./charts/ScenarioScoreChart";
import { ChartEmpty, DashboardCard } from "./DashboardUI";
import { MemberSimulationsModal } from "./MemberSimulationsModal";
import { TeamMembers } from "./TeamMembers";
import { TeamOverview } from "./TeamOverview";

export interface DashboardData {
  kpis: DashboardKpiSummary;
  analytics?: DashboardAnalytics;
  members: DashboardMemberSummary[];
}

export interface TeamDashboardProps {
  initialData?: DashboardData | null;
  initialLoadFailed?: boolean;
}

export function TeamDashboard({
  initialData,
  initialLoadFailed = false,
}: TeamDashboardProps) {
  const [data, setData] = useState<DashboardData | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData && !initialLoadFailed);
  const [selected, setSelected] = useState<DashboardMemberSummary | null>(null);
  const [inspecting, setInspecting] = useState(false);

  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/dashboard", { signal: controller.signal });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.error || "Could not load team results.");
        }
        const result: DashboardData = await response.json();
        if (!controller.signal.aborted) setData(result);
      } catch (error) {
        if (!controller.signal.aborted) {
          notify.error(error instanceof Error ? error.message : "Could not load team results.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [loading]);

  function inspect(member: DashboardMemberSummary) {
    setSelected(member);
    setInspecting(true);
  }

  if (!data) {
    return (
      <div className="team-dashboard grid flex-1 place-items-center p-4 sm:p-6">
        {loading ? <Loader size="lg" label="Loading team results…" /> : (
          <Empty>
            <EmptyTitle>Team dashboard unavailable</EmptyTitle>
            <EmptyDescription>We couldn’t load your team’s results.</EmptyDescription>
            <Button variant="outline" onClick={() => setLoading(true)}>Try again</Button>
          </Empty>
        )}
      </div>
    );
  }

  const { kpis, analytics, members } = data;
  const dir = typeof document !== "undefined" && document.dir === "rtl" ? "rtl" : "ltr";

  return (
    <Direction.Provider dir={dir}>
      <TooltipProvider delayDuration={250}>
        <div className="team-dashboard flex-1 px-3.5 py-5 min-[375px]:px-4 sm:px-6 sm:py-7 lg:px-8 lg:py-8">
          <div className="@container/dashboard t-fade-in mx-auto grid max-w-7xl gap-4 sm:gap-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-[1.375rem] font-semibold tracking-[-0.02em] leading-[1.2] @min-[36rem]/dashboard:text-[1.625rem]">
                  Team dashboard
                </h1>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Performance, 14-day practice cadence, and rep coaching
                </p>
              </div>
              <Button
                variant="outline"
                aria-label="Refresh"
                disabled={loading}
                aria-busy={loading}
                onClick={() => setLoading(true)}
                className="h-9 rounded-lg border-[var(--border-default)] bg-[var(--surface-canvas)] ps-3 pe-3.5 shadow-(--shadow-pill) hover:bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]/35"
              >
                {loading ? <Loader className="size-4" size="sm" tone="ink" srLabel="Refreshing" /> : <RefreshCw aria-hidden strokeWidth={1.75} />}
                <span className="hidden @min-[21rem]/dashboard:inline">Refresh</span>
              </Button>
            </div>
            <TeamOverview kpis={kpis} outcomes={analytics?.outcomes} />
            {analytics ? (
              <>
                <div className="grid gap-4 sm:gap-5 @min-[52rem]/dashboard:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
                  <ActivityTimelineChart timeline={analytics.activityTimeline} />
                  <DealOutcomes outcomes={analytics.outcomes} />
                </div>
                <div className="grid gap-4 sm:gap-5 @min-[52rem]/dashboard:grid-cols-2">
                  <RepPerformanceChart members={members} onSelectMember={inspect} />
                  <ScenarioScoreChart scoreDistribution={analytics.scoreDistribution} scenarioBreakdown={analytics.scenarioBreakdown} />
                </div>
              </>
            ) : (
              <DashboardCard>
                <ChartEmpty>Analytics are unavailable. Refresh to try again.</ChartEmpty>
              </DashboardCard>
            )}
            <TeamMembers members={members} onSelectMember={inspect} />
          </div>
          <MemberSimulationsModal
            isOpen={inspecting}
            onClose={() => setInspecting(false)}
            userId={selected?.userId ?? null}
            userEmail={selected?.email ?? ""}
            userName={selected?.fullName}
          />
        </div>
      </TooltipProvider>
    </Direction.Provider>
  );
}

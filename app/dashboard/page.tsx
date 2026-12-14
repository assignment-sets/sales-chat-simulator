import "./dashboard.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Card } from "@/components/ui/shadcn/card";
import { getRequestOrgContext } from "@/lib/server-context";
import { hasFeature } from "@/lib/plans";
import { cached } from "@/lib/cache";
import { dashboardKey } from "@/lib/cache/keys";
import { CACHE_TTLS } from "@/lib/cache/policies";
import { loadDashboard, type DashboardPayload } from "@/lib/dashboard";
import { TeamDashboard } from "@/components/dashboard/TeamDashboard";

export default async function DashboardPage() {
  const { supabase, user, activeContext } = await getRequestOrgContext();

  if (!user) {
    redirect("/login");
  }

  if (!activeContext) {
    redirect("/chats");
  }

  if (activeContext.role !== "owner" && activeContext.role !== "admin") {
    redirect("/chats");
  }

  const canAccessDashboard = hasFeature(
    activeContext.organization.plan_tier,
    "team_dashboard"
  );

  if (!canAccessDashboard) {
    return (
      <div className="team-dashboard flex flex-1 flex-col items-center justify-center p-4 sm:p-6">
        <Card className="my-auto w-full max-w-md items-center gap-4 rounded-2xl bg-[var(--surface-canvas)] surface-card p-6 text-center sm:p-8">
          <LockKeyhole aria-hidden size={26} strokeWidth={1.75} className="text-(--accent-text)" />
          <h1 className="text-2xl font-semibold tracking-tight">Team dashboard</h1>
          <p className="text-sm leading-relaxed text-balance text-muted-foreground">
            Compare rep performance, track wins and review transcripts with a Team or Scale plan.
          </p>
          <div className="mt-2 flex w-full flex-col justify-center gap-3 sm:flex-row">
            <Button variant="outline" className="h-10 rounded-lg" asChild>
              <Link href="/chats">Back to Practice</Link>
            </Button>
            <Button className="h-10 rounded-lg" asChild>
              <Link href="/pricing">View plans and pricing</Link>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  let initialData: DashboardPayload | null = null;
  let initialLoadFailed = false;

  try {
    initialData = await cached(
      dashboardKey(activeContext.organization.id),
      CACHE_TTLS.dashboard,
      () => loadDashboard(supabase, activeContext.organization.id)
    );
  } catch (error) {
    console.error("[DashboardPage] Failed to load dashboard:", error);
    initialLoadFailed = true;
  }

  return (
    <TeamDashboard
      initialData={initialData}
      initialLoadFailed={initialLoadFailed}
    />
  );
}

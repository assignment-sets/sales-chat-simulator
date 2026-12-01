import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { getActiveOrganization } from "@/lib/tenant";
import { cached } from "@/lib/cache";
import { pricingKey } from "@/lib/cache/keys";
import { CACHE_TTLS } from "@/lib/cache/policies";
import { PricingView } from "@/components/pricing/PricingView";
import { constructPublicMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = constructPublicMetadata({
  title: "Plans & Pricing",
  description:
    "Predictable simulation quotas and team seat plans for individuals and growing sales teams.",
  path: "/pricing",
});

export default async function PricingPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <PricingView
        organizationName="Public"
        currentTier={null}
        simulationsUsedThisMonth={0}
        seatsUsed={0}
        isAuthenticated={false}
      />
    );
  }

  const activeContext = await getActiveOrganization(
    supabase,
    user.id,
    user.email
  );

  if (!activeContext) {
    redirect("/chats");
  }

  const { organization } = activeContext;

  // Org-scoped usage counters, cached briefly: every write that changes them
  // invalidates `pricingKey(orgId)`.
  const loadUsage = async () => {
    const [simsRes, seatsRes] = await Promise.all([
      supabase.rpc("get_org_monthly_simulation_count", {
        target_org_id: organization.id,
      }),
      supabase.rpc("get_org_seat_count", {
        target_org_id: organization.id,
      }),
    ]);

    if (simsRes.error || !Number.isSafeInteger(simsRes.data) || (simsRes.data ?? -1) < 0) {
      console.error("Failed to load workspace simulation usage", simsRes.error);
      throw new Error("Unable to load workspace usage");
    }

    if (seatsRes.error || !Number.isSafeInteger(seatsRes.data) || (seatsRes.data ?? -1) < 0) {
      console.error("Failed to load workspace seat usage", seatsRes.error);
      throw new Error("Unable to load workspace usage");
    }

    return {
      simulationsUsedThisMonth: simsRes.data as number,
      seatsUsed: seatsRes.data as number,
    };
  };

  const { simulationsUsedThisMonth, seatsUsed } = await cached(
    pricingKey(organization.id),
    CACHE_TTLS.pricing,
    loadUsage
  );

  return (
    <PricingView
      organizationId={organization.id}
      organizationName={organization.name}
      currentTier={organization.plan_tier}
      simulationsUsedThisMonth={simulationsUsedThisMonth}
      seatsUsed={seatsUsed}
    />
  );
}

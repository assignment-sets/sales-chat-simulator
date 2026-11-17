import { describe, expect, it, vi } from "vitest";
import PricingPage from "@/app/pricing/page";
import { setupMockAuth } from "../utils/mock-supabase";

vi.mock("@/components/pricing/PricingView", () => ({ PricingView: () => null }));
vi.mock("@/lib/cache", () => ({ cached: (_key: string, _ttl: number, load: () => unknown) => load() }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("REDIRECT"); } }));

describe("workspace pricing usage under restricted chat visibility", () => {
  it("shows the workspace aggregate even when no chat rows are visible", async () => {
    setupMockAuth({ role: "member", planTier: "starter", tables: { chats: [], organization_members: [{ id: "m1" }] },
      rpcHandlers: { get_org_monthly_simulation_count: () => ({ data: 7 }) },
    });
    const result = await PricingPage();
    expect(result.props.simulationsUsedThisMonth).toBe(7);
  });

  it("does not cache a false zero on aggregate failure", async () => {
    setupMockAuth({ rpcHandlers: { get_org_monthly_simulation_count: () => ({ error: { message: "unavailable" } }) } });
    await expect(PricingPage()).rejects.toThrow("Unable to load workspace usage");
  });
});

import { describe, expect, it, vi } from "vitest";
import PricingPage from "@/app/pricing/page";
import { setupMockAuth } from "../utils/mock-supabase";

vi.mock("@/components/pricing/PricingView", () => ({ PricingView: () => null }));
vi.mock("@/lib/cache", () => ({ cached: (_key: string, _ttl: number, load: () => unknown) => load() }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("REDIRECT"); } }));

describe("workspace pricing usage under restricted chat and invitation visibility", () => {
  it("shows workspace simulation and seat aggregates even when chat and invitation rows are hidden", async () => {
    setupMockAuth({
      role: "member",
      planTier: "starter",
      tables: {
        chats: [],
        organization_members: [{ id: "m1" }],
        organization_invitations: [],
      },
      rpcHandlers: {
        get_org_monthly_simulation_count: () => ({ data: 7 }),
        get_org_seat_count: () => ({ data: 4 }),
      },
    });
    const result = await PricingPage();
    expect(result.props.simulationsUsedThisMonth).toBe(7);
    expect(result.props.seatsUsed).toBe(4);
  });

  it("does not cache a false zero on simulation aggregate failure", async () => {
    setupMockAuth({
      rpcHandlers: {
        get_org_monthly_simulation_count: () => ({ error: { message: "unavailable" } }),
        get_org_seat_count: () => ({ data: 2 }),
      },
    });
    await expect(PricingPage()).rejects.toThrow("Unable to load workspace usage");
  });

  it("does not cache a false zero on seat aggregate failure", async () => {
    setupMockAuth({
      rpcHandlers: {
        get_org_monthly_simulation_count: () => ({ data: 5 }),
        get_org_seat_count: () => ({ error: { message: "unavailable" } }),
      },
    });
    await expect(PricingPage()).rejects.toThrow("Unable to load workspace usage");
  });
});

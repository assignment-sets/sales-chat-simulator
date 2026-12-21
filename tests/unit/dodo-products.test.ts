import { describe, it, expect, afterEach } from "vitest";
import {
  DODO_PRODUCTS,
  getDodoProductByTier,
  getDodoProductById,
  resolveDodoProductId,
} from "@/lib/dodo/products";

const originalEnv = {
  DODO_PAYMENTS_ENVIRONMENT: process.env.DODO_PAYMENTS_ENVIRONMENT,
  DODO_PRODUCT_ID_SOLO: process.env.DODO_PRODUCT_ID_SOLO,
  DODO_PRODUCT_ID_TEAM: process.env.DODO_PRODUCT_ID_TEAM,
  DODO_PRODUCT_ID_SCALE: process.env.DODO_PRODUCT_ID_SCALE,
};

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("Dodo Products Configuration", () => {
  it("defines all three subscription tiers with valid product IDs and pricing", () => {
    expect(DODO_PRODUCTS.solo).toBeDefined();
    expect(DODO_PRODUCTS.team).toBeDefined();
    expect(DODO_PRODUCTS.scale).toBeDefined();

    expect(DODO_PRODUCTS.solo.productId).toMatch(/^pdt_/);
    expect(DODO_PRODUCTS.solo.usdPriceCents).toBe(500);
    expect(DODO_PRODUCTS.solo.inrPricePaise).toBe(39900);

    expect(DODO_PRODUCTS.team.productId).toMatch(/^pdt_/);
    expect(DODO_PRODUCTS.team.usdPriceCents).toBe(2900);
    expect(DODO_PRODUCTS.team.inrPricePaise).toBe(199900);

    expect(DODO_PRODUCTS.scale.productId).toMatch(/^pdt_/);
    expect(DODO_PRODUCTS.scale.usdPriceCents).toBe(7900);
    expect(DODO_PRODUCTS.scale.inrPricePaise).toBe(549900);
  });

  it("retrieves product by tier ID", () => {
    const solo = getDodoProductByTier("solo");
    expect(solo.name).toBe("Chat2Sell Solo");

    const team = getDodoProductByTier("team");
    expect(team.name).toBe("Chat2Sell Team");

    const scale = getDodoProductByTier("scale");
    expect(scale.name).toBe("Chat2Sell Scale");
  });

  it("retrieves product by Dodo product ID", () => {
    const soloId = DODO_PRODUCTS.solo.productId;
    const product = getDodoProductById(soloId);
    expect(product).toBeDefined();
    expect(product?.tierId).toBe("solo");

    const unknown = getDodoProductById("pdt_unknown");
    expect(unknown).toBeUndefined();
  });

  it("reads product IDs dynamically from environment variables", () => {
    process.env.DODO_PAYMENTS_ENVIRONMENT = "live_mode";
    process.env.DODO_PRODUCT_ID_SOLO = "pdt_live_solo_test";
    process.env.DODO_PRODUCT_ID_TEAM = "pdt_live_team_test";
    process.env.DODO_PRODUCT_ID_SCALE = "pdt_live_scale_test";

    expect(DODO_PRODUCTS.solo.productId).toBe("pdt_live_solo_test");
    expect(getDodoProductByTier("team").productId).toBe("pdt_live_team_test");
    expect(getDodoProductById("pdt_live_scale_test")?.tierId).toBe("scale");
    expect(getDodoProductById("pdt_0NrCqCpQLfiaQSDlhGxoC")).toBeUndefined();
  });

  it("fails fast in live_mode when a product ID env var is missing", () => {
    process.env.DODO_PAYMENTS_ENVIRONMENT = "live_mode";
    delete process.env.DODO_PRODUCT_ID_SOLO;
    delete process.env.DODO_PRODUCT_ID_TEAM;
    delete process.env.DODO_PRODUCT_ID_SCALE;

    expect(() => resolveDodoProductId("solo")).toThrow(
      /DODO_PRODUCT_ID_SOLO must be configured when DODO_PAYMENTS_ENVIRONMENT is live_mode/
    );
    expect(() => DODO_PRODUCTS.team.productId).toThrow(/DODO_PRODUCT_ID_TEAM/);
  });

  it("falls back to test-mode defaults outside live_mode when env vars are unset", () => {
    process.env.DODO_PAYMENTS_ENVIRONMENT = "test_mode";
    delete process.env.DODO_PRODUCT_ID_SOLO;
    delete process.env.DODO_PRODUCT_ID_TEAM;
    delete process.env.DODO_PRODUCT_ID_SCALE;

    expect(resolveDodoProductId("solo")).toBe("pdt_0NrCqCpQLfiaQSDlhGxoC");
    expect(resolveDodoProductId("team")).toBe("pdt_0NrCqCw137x2o5PtfWW3E");
    expect(resolveDodoProductId("scale")).toBe("pdt_0NrCqD1GfGTlFxBTIfmdg");
  });
});

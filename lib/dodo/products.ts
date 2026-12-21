export type DodoTierId = 'solo' | 'team' | 'scale';

export interface DodoPlanProduct {
  tierId: DodoTierId;
  productId: string;
  name: string;
  description: string;
  usdPriceCents: number;
  inrPricePaise: number;
}

const PRODUCT_ID_ENV_KEYS: Record<DodoTierId, string> = {
  solo: 'DODO_PRODUCT_ID_SOLO',
  team: 'DODO_PRODUCT_ID_TEAM',
  scale: 'DODO_PRODUCT_ID_SCALE',
};

const TEST_DEFAULT_PRODUCT_IDS: Record<DodoTierId, string> = {
  solo: 'pdt_0NrCqCpQLfiaQSDlhGxoC',
  team: 'pdt_0NrCqCw137x2o5PtfWW3E',
  scale: 'pdt_0NrCqD1GfGTlFxBTIfmdg',
};

/**
 * Resolves the Dodo product ID for a tier from environment variables.
 * Falls back to test-mode IDs only outside live_mode; fails fast in live_mode.
 */
export function resolveDodoProductId(tierId: DodoTierId): string {
  const envKey = PRODUCT_ID_ENV_KEYS[tierId];
  const configured = process.env[envKey]?.trim();
  if (configured) {
    return configured;
  }

  if (process.env.DODO_PAYMENTS_ENVIRONMENT === 'live_mode') {
    throw new Error(
      `${envKey} must be configured when DODO_PAYMENTS_ENVIRONMENT is live_mode.`
    );
  }

  return TEST_DEFAULT_PRODUCT_IDS[tierId];
}

export const DODO_PRODUCTS: Record<DodoTierId, DodoPlanProduct> = {
  solo: {
    tierId: 'solo',
    get productId(): string {
      return resolveDodoProductId('solo');
    },
    name: 'Chat2Sell Solo',
    description: 'For solo SDRs, indie sales reps, and freelancers (50 simulations/month, 1 seat)',
    usdPriceCents: 500,
    inrPricePaise: 39900,
  },
  team: {
    tierId: 'team',
    get productId(): string {
      return resolveDodoProductId('team');
    },
    name: 'Chat2Sell Team',
    description: 'For small sales pods and SDR teams (200 simulations/month, up to 10 seats, team dashboard & benchmarks)',
    usdPriceCents: 2900,
    inrPricePaise: 199900,
  },
  scale: {
    tierId: 'scale',
    get productId(): string {
      return resolveDodoProductId('scale');
    },
    name: 'Chat2Sell Scale',
    description: 'For scaling sales organizations and revenue teams (600 simulations/month, up to 50 seats)',
    usdPriceCents: 7900,
    inrPricePaise: 549900,
  },
};

/**
 * Helper to look up Dodo product configuration by tier ID ('solo' | 'team' | 'scale').
 */
export function getDodoProductByTier(tierId: DodoTierId): DodoPlanProduct {
  return DODO_PRODUCTS[tierId];
}

/**
 * Helper to look up Dodo product configuration by Dodo product ID (pdt_...).
 */
export function getDodoProductById(productId: string): DodoPlanProduct | undefined {
  return Object.values(DODO_PRODUCTS).find((p) => p.productId === productId);
}

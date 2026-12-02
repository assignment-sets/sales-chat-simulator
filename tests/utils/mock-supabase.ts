import { vi } from "vitest";
import { OrgRole, Organization } from "@/lib/tenant";
import { PlanTier, normalizePlanTier } from "@/lib/plans";

export interface MockUserContext {
  userId?: string;
  email?: string;
  role?: OrgRole;
  orgId?: string;
  orgName?: string;
  planTier?: PlanTier | "pro";
  dodoCustomerId?: string | null;
  tables?: Record<string, any[]>;
  rpcHandlers?: Record<string, (params: any) => Promise<{ data?: any; error?: any }> | { data?: any; error?: any }>;
}

export interface MockSupabaseOptions {
  userContext?: MockUserContext | null; // null represents unauthenticated
  tables?: Record<string, any[]>;
  rpcHandlers?: Record<string, (params: any) => Promise<{ data?: any; error?: any }> | { data?: any; error?: any }>;
}

/**
 * Creates a chainable query builder mock that mimics Supabase's PostgREST query chain.
 */
export function createMockQueryBuilder(initialData: any = null, error: any = null) {
  let resolvedData = initialData;
  let resolvedError = error;
  let countResult: number | null = null;

  const builder: any = {
    select: vi.fn((_columns?: string, options?: { count?: string; head?: boolean }) => {
      if (options?.count) {
        countResult = Array.isArray(resolvedData) ? resolvedData.length : (resolvedData ? 1 : 0);
      }
      return builder;
    }),
    insert: vi.fn((payload: any) => {
      resolvedData = Array.isArray(payload) ? payload : [payload];
      return builder;
    }),
    upsert: vi.fn((payload: any) => {
      resolvedData = Array.isArray(payload) ? payload : [payload];
      return builder;
    }),
    update: vi.fn((payload: any) => {
      resolvedData = payload;
      return builder;
    }),
    delete: vi.fn(() => builder),
    eq: vi.fn((_col: string, _val: any) => builder),
    neq: vi.fn((_col: string, _val: any) => builder),
    not: vi.fn((_col: string, _operator?: any, _val?: any) => builder),
    or: vi.fn((_filters: string) => builder),
    ilike: vi.fn((_col: string, _val: any) => builder),
    in: vi.fn((_col: string, _vals: any[]) => builder),
    gte: vi.fn((_col: string, _val: any) => builder),
    lte: vi.fn((_col: string, _val: any) => builder),
    order: vi.fn((_col: string, _opts?: any) => builder),
    limit: vi.fn((_num: number) => builder),
    single: vi.fn(async () => {
      if (resolvedError) return { data: null, error: resolvedError };
      const item = Array.isArray(resolvedData) ? resolvedData[0] : resolvedData;
      return { data: item ?? null, error: null };
    }),
    maybeSingle: vi.fn(async () => {
      if (resolvedError) return { data: null, error: resolvedError };
      const item = Array.isArray(resolvedData) ? resolvedData[0] : resolvedData;
      return { data: item ?? null, error: null };
    }),
    then: (onfulfilled: any, onrejected: any) => {
      const result = {
        data: resolvedData,
        error: resolvedError,
        count: countResult,
      };
      return Promise.resolve(result).then(onfulfilled, onrejected);
    },
  };

  return builder;
}

/**
 * Global shared mock state for tests so vi.mock hoists cleanly without closure reference issues.
 */
export const testState = {
  activeClient: null as any,
  activeContext: null as any,
  adminClient: null as any,
};

export const mockCookieStore = {
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
  getAll: vi.fn(() => []),
};

/**
 * Constructs a mock Supabase client with auth and query methods.
 */
export function createMockSupabaseClient(options: MockSupabaseOptions = {}) {
  const user =
    options.userContext === null
      ? null
      : {
          id: options.userContext?.userId || "test-user-id",
          email: options.userContext?.email || "test@saleschat.io",
          user_metadata: {
            full_name: "Test User",
          },
        };

  const client = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user },
        error: user ? null : { message: "Invalid session" },
      })),
      signInWithPassword: vi.fn(async () => ({
        data: { user, session: user ? { access_token: "mock-token" } : null },
        error: user ? null : { message: "Invalid email or password" },
      })),
      signUp: vi.fn(async () => ({
        data: { user, session: user ? { access_token: "mock-token" } : null },
        error: null,
      })),
      signOut: vi.fn(async () => ({ error: null })),
      resetPasswordForEmail: vi.fn(async (_email: string, _opts?: any) => ({
        data: {},
        error: null,
      })),
      updateUser: vi.fn(async (_attrs: any) => ({
        data: { user },
        error: null,
      })),
      resend: vi.fn(async (_opts: any) => ({
        data: {},
        error: null,
      })),
      verifyOtp: vi.fn(async (_params: any) => ({
        data: { user, session: user ? { access_token: "mock-token" } : null },
        error: null,
      })),
      exchangeCodeForSession: vi.fn(async (_code: string) => ({
        data: { user, session: user ? { access_token: "mock-token" } : null },
        error: null,
      })),
      admin: {
        deleteUser: vi.fn(async (_uid: string) => ({ data: {}, error: null })),
      },
    },
    from: vi.fn((tableName: string) => {
      const tableData = options.tables?.[tableName] ?? [];
      return createMockQueryBuilder(tableData);
    }),
    rpc: vi.fn(async (fnName: string, params: any) => {
      if (options.rpcHandlers && options.rpcHandlers[fnName]) {
        return options.rpcHandlers[fnName](params);
      }
      if (fnName === "get_org_monthly_simulation_count") return { data: 0, error: null };
      if (fnName === "can_write_organization") return { data: true, error: null };
      if (fnName === "get_org_effective_entitlement") {
        const orgs = options.tables?.organizations ?? [];
        const matched = orgs.find((o: any) => o.id === params?.p_org_id) ?? orgs[0];
        return { data: matched?.plan_tier ?? "starter", error: null };
      }
      if (fnName === "get_my_org_entitlements") {
        const orgs = options.tables?.organizations ?? [];
        return {
          data: orgs.map((o: any) => ({
            organization_id: o.id,
            effective_plan_tier: o.plan_tier ?? "starter",
          })),
          error: null,
        };
      }
      return { data: null, error: null };
    }),
  };

  return client;
}

/**
 * Convenience helper to set up authenticated user and active organization context.
 */
export function setupMockAuth(options: MockUserContext | null = {}) {
  if (options === null) {
    const mockClient = createMockSupabaseClient({ userContext: null });
    testState.activeClient = mockClient;
    testState.activeContext = null;
    return { mockClient, user: null, activeContext: null };
  }

  const userId = options.userId || "test-user-id";
  const email = options.email || "test@saleschat.io";
  const role: OrgRole = options.role || "owner";
  const orgId = options.orgId || "test-org-id";
  const orgName = options.orgName || "Acme Sales";
  const planTier: PlanTier = normalizePlanTier(options.planTier || "starter");

  const organization: Organization = {
    id: orgId,
    name: orgName,
    slug: "acme-sales",
    plan_tier: planTier,
    dodo_customer_id: options.dodoCustomerId ?? null,
    dodo_subscription_id: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const member = {
    id: "test-member-id",
    organization_id: orgId,
    user_id: userId,
    role,
    created_at: new Date().toISOString(),
  };

  const allOrganizations = [
    {
      id: "mem-1",
      organization_id: orgId,
      user_id: userId,
      role,
      created_at: new Date().toISOString(),
      organization,
    },
  ];

  const defaultTables: Record<string, any[]> = {
    organizations: [organization],
    organization_members: [member],
    chats: [],
    messages: [],
    ...options.tables,
  };

  const mockClient = createMockSupabaseClient({
    userContext: { userId, email, role, orgId, orgName, planTier },
    tables: options.tables ?? defaultTables,
    rpcHandlers: options.rpcHandlers,
  });

  const activeContext = {
    organization,
    role,
    membership: member,
    user: { id: userId, email },
    allOrganizations,
  };

  testState.activeClient = mockClient;
  testState.activeContext = activeContext;

  return {
    mockClient,
    userId,
    user: { id: userId, email },
    organization,
    membership: member,
    activeContext,
  };
}

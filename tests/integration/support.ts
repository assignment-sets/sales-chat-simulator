import type { User } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, vi } from "vitest";

export const SUPABASE_URL = "https://mock-project.supabase.co";
export const SUPABASE_AUTH_COOKIE = "sb-mock-project-auth-token";
export const SESSION_ACCESS_TOKEN = "integration-access-token";
export const DODO_WEBHOOK_KEY = "whsec_" + Buffer.from("integration-webhook-signing-key").toString("base64");

// Set fixture credentials before importing routes, even when Vite loads .env.
Object.assign(process.env, {
  APP_ENV: "development",
  NEXT_PUBLIC_APP_ENV: "development",
  NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "integration-publishable-key",
  SUPABASE_SECRET_KEY: "integration-service-key",
  SUPABASE_SERVICE_ROLE_KEY: "integration-service-key",
  GROQ_API_KEY: "integration-groq-key",
  GROQ_BASE_URL: "https://api.groq.com",
  GROQ_MODEL: "qwen/qwen3.8-27b",
  JEV_API_KEY: "integration-jev-key",
  TYPESAFE_BASE_URL: "https://api.typesafe.ai",
  DODO_PAYMENTS_API_KEY: "integration-dodo-key",
  DODO_PAYMENTS_ENVIRONMENT: "test_mode",
  DODO_PAYMENTS_WEBHOOK_KEY: DODO_WEBHOOK_KEY,
  UPSTASH_REDIS_REST_URL: "",
  UPSTASH_REDIS_REST_TOKEN: "",
  KV_REST_API_URL: "",
  KV_REST_API_TOKEN: "",
  CACHE_DISABLED: "true",
  RATE_LIMIT_DISABLED: "true",
  AI_CEILING_DISABLED: "false",
  ALLOW_SELF_SERVE_TIER_SWITCH: "false",
});
delete process.env.DODO_PAYMENTS_BASE_URL;
delete process.env.DODO_PAYMENTS_CUSTOM_HEADERS;
delete process.env.GROQ_CUSTOM_HEADERS;
delete process.env.NEXT_PUBLIC_APP_URL;
delete process.env.SKIP_ENV_VALIDATION;
delete process.env.VERCEL_ENV;

export const cookieStore = new NextRequest("https://saleschat.test").cookies;

vi.mock("next/headers", () => ({
  cookies: async () => cookieStore,
  headers: async () => new Headers(),
}));

export function setSession(user: Partial<User> & Pick<User, "id">): User {
  const authUser: User = {
    aud: "authenticated",
    role: "authenticated",
    email: "rep@example.test",
    app_metadata: { provider: "email" },
    user_metadata: {},
    created_at: "2026-01-01T00:00:00.000Z",
    ...user,
  };
  const session = {
    access_token: SESSION_ACCESS_TOKEN,
    refresh_token: "integration-refresh-token",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: "bearer",
    user: authUser,
  };
  cookieStore.set(SUPABASE_AUTH_COOKIE, "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"));
  return authUser;
}

type HttpHandler = (request: Request) => Response | undefined | Promise<Response | undefined>;

let handler: HttpHandler | undefined;
const transportErrors: unknown[] = [];

export function mockHttp(handle: HttpHandler) {
  handler = handle;
}

// SDK singletons can capture fetch during import. Keep this wrapper stable.
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  try {
    const response = await handler?.(request);
    if (!response) {
      throw new Error(`No integration fixture for ${request.method} ${request.url}`);
    }
    return response;
  } catch (error) {
    transportErrors.push(error);
    throw error;
  }
};

afterEach(() => {
  handler = undefined;
  cookieStore.clear();
  // Some SDKs convert transport errors into result objects. Surface them here.
  const errors = transportErrors.splice(0);
  if (errors.length > 0) {
    throw errors[0];
  }
});

import { z } from "zod";

/**
 * Server environment schema.
 * These variables are secret and must only be accessed in Node.js server runtime.
 */
export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_ENV: z.enum(["development", "staging", "production"]).default("development"),
  VERCEL_ENV: z.string().optional(),
  GROQ_API_KEY: z.string().min(1, "GROQ_API_KEY is required"),
  GROQ_MODEL: z.string().min(1).default("qwen/qwen3.8-27b"),
  GROQ_TIMEOUT_MS: z.string().optional(),
  GROQ_MAX_RETRIES: z.string().optional(),
  GROQ_INPUT_PRICE_PER_MTOK: z.string().optional(),
  GROQ_OUTPUT_PRICE_PER_MTOK: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  JEV_API_KEY: z.string().min(1).optional(),
  TYPESAFE_API_KEY: z.string().min(1).optional(),
  UPSTASH_REDIS_REST_URL: z.string().url("UPSTASH_REDIS_REST_URL must be a valid URL").optional().or(z.literal("")),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  KV_REST_API_URL: z.string().url("KV_REST_API_URL must be a valid URL").optional().or(z.literal("")),
  KV_REST_API_TOKEN: z.string().optional(),
  KV_REST_API_READ_ONLY_TOKEN: z.string().optional(),
  KV_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  RATE_LIMIT_DISABLED: z.enum(["true", "false"]).optional(),
  CACHE_DISABLED: z.enum(["true", "false"]).optional(),
  AI_CEILING_DISABLED: z.enum(["true", "false"]).optional(),
  ALLOW_SELF_SERVE_TIER_SWITCH: z.enum(["true", "false"]).optional(),
  DODO_PAYMENTS_API_KEY: z.string().optional(),
  DODO_PAYMENTS_ENVIRONMENT: z.enum(["test_mode", "live_mode"]).default("test_mode"),
  DODO_PAYMENTS_WEBHOOK_KEY: z.string().optional(),
  DODO_PRODUCT_ID_SOLO: z.string().optional(),
  DODO_PRODUCT_ID_TEAM: z.string().optional(),
  DODO_PRODUCT_ID_SCALE: z.string().optional(),
});

/**
 * Client environment schema.
 * These variables are public and exposed to the browser.
 */
export const clientEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL"),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is required"),
  NEXT_PUBLIC_APP_URL: z.string().url("NEXT_PUBLIC_APP_URL must be a valid URL").optional().or(z.literal("")),
  NEXT_PUBLIC_APP_ENV: z.enum(["development", "staging", "production"]).optional(),
});

const REDIS_PLACEHOLDER_VALUES = new Set([
  "https://your-database.upstash.io",
  "your-upstash-rest-token",
]);

function isConfiguredRedisValue(value: string | undefined): boolean {
  if (!value) {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return !REDIS_PLACEHOLDER_VALUES.has(normalized) && !normalized.includes("placeholder");
}

function isProductionEnvFlags(envObj: {
  NODE_ENV?: string;
  APP_ENV?: string;
  VERCEL_ENV?: string;
}): boolean {
  return (
    envObj.NODE_ENV === "production" ||
    envObj.APP_ENV === "production" ||
    envObj.VERCEL_ENV === "production"
  );
}

/**
 * Combined environment schema.
 * Any other standard process.env variables are passed through.
 */
export const envSchema = serverEnvSchema
  .merge(clientEnvSchema)
  .passthrough()
  .superRefine((data, ctx) => {
    if (!isProductionEnvFlags(data)) {
      return;
    }

    if (data.ALLOW_SELF_SERVE_TIER_SWITCH === "true") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ALLOW_SELF_SERVE_TIER_SWITCH"],
        message:
          "ALLOW_SELF_SERVE_TIER_SWITCH cannot be enabled in production (NODE_ENV, APP_ENV, or VERCEL_ENV is production)",
      });
    }

    if (data.RATE_LIMIT_DISABLED === "true") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["RATE_LIMIT_DISABLED"],
        message:
          "RATE_LIMIT_DISABLED cannot be enabled in production (NODE_ENV, APP_ENV, or VERCEL_ENV is production)",
      });
    }

    if (data.AI_CEILING_DISABLED === "true") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["AI_CEILING_DISABLED"],
        message:
          "AI_CEILING_DISABLED cannot be enabled in production (NODE_ENV, APP_ENV, or VERCEL_ENV is production)",
      });
    }

    const hasUpstashPair =
      isConfiguredRedisValue(data.UPSTASH_REDIS_REST_URL) &&
      isConfiguredRedisValue(data.UPSTASH_REDIS_REST_TOKEN);
    const hasKvPair =
      isConfiguredRedisValue(data.KV_REST_API_URL) &&
      isConfiguredRedisValue(data.KV_REST_API_TOKEN);

    if (!hasUpstashPair && !hasKvPair) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["UPSTASH_REDIS_REST_URL"],
        message:
          "A valid, non-placeholder Redis credential pair (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN or KV_REST_API_URL + KV_REST_API_TOKEN) is required in production",
      });
    }

    if (data.DODO_PAYMENTS_ENVIRONMENT === "live_mode") {
      const productIdVars = [
        ["DODO_PRODUCT_ID_SOLO", data.DODO_PRODUCT_ID_SOLO],
        ["DODO_PRODUCT_ID_TEAM", data.DODO_PRODUCT_ID_TEAM],
        ["DODO_PRODUCT_ID_SCALE", data.DODO_PRODUCT_ID_SCALE],
      ] as const;

      for (const [key, value] of productIdVars) {
        const trimmed = value?.trim() ?? "";
        if (!trimmed || !trimmed.startsWith("pdt_") || trimmed.toLowerCase().includes("placeholder")) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} must be a valid live Dodo product ID (starting with pdt_) when DODO_PAYMENTS_ENVIRONMENT is live_mode`,
          });
        }
      }
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type ClientEnv = z.infer<typeof clientEnvSchema>;
export type Env = z.infer<typeof envSchema>;

export function formatErrors(errors: z.ZodError): string {
  return errors.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
}

let parsedEnv: Env | null = null;

/**
 * Validates environment variables at application boot time.
 * If rawEnv is omitted, process.env is validated and the result is cached.
 */
export function validateEnv(rawEnv: Record<string, string | undefined> = process.env): Env {
  const skipRequested =
    rawEnv.SKIP_ENV_VALIDATION === "true" || rawEnv.SKIP_ENV_VALIDATION === "1";
  if (skipRequested && !isProductionEnvFlags(rawEnv)) {
    return rawEnv as unknown as Env;
  }

  const isServer = typeof window === "undefined";
  const schema = isServer ? envSchema : clientEnvSchema;

  const result = schema.safeParse(rawEnv);

  if (!result.success) {
    const formatted = formatErrors(result.error);
    const message = `❌ Invalid or missing environment variables at startup:\n${formatted}`;
    console.error(message);
    throw new Error(message);
  }

  if (rawEnv === process.env) {
    parsedEnv = result.data as Env;
  }
  return result.data as Env;
}

/**
 * Typed environment accessor.
 * Validates on first access if not already validated.
 */
export const env: Env = new Proxy({} as Env, {
  get(_target, prop: string) {
    if (!parsedEnv) {
      parsedEnv = validateEnv();
    }
    return parsedEnv[prop as keyof Env];
  },
});

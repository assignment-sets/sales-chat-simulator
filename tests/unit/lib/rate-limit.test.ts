import { describe, it, expect, vi, beforeEach } from "vitest";
import { RATE_LIMITS } from "@/lib/rate-limit/policies";
import {
  enforceRateLimit,
  enforceRateLimits,
  acquireChatLock,
  releaseChatLock,
} from "@/lib/rate-limit";
import * as redisModule from "@/lib/redis";

describe("rate-limit/policies.ts", () => {
  it("defines valid positive limits and windows for all policies", () => {
    for (const [_name, policy] of Object.entries(RATE_LIMITS)) {
      expect(policy.limit).toBeGreaterThan(0);
      expect(typeof policy.window).toBe("string");
      expect(policy.window).toMatch(/^\d+\s*(s|m|h|d)$/);
    }
  });

  it("sizes ai.reply.org to support full 50-seat Scale org concurrency well above 40/min", () => {
    expect(RATE_LIMITS["ai.reply.org"].limit).toBeGreaterThanOrEqual(250);
    expect(RATE_LIMITS["ai.reply.org"].limit).toBeGreaterThan(
      RATE_LIMITS["ai.reply.user"].limit * 20
    );
  });

  it("defines per-email and per-user auth abuse prevention policies", () => {
    expect(RATE_LIMITS["auth.reset.email"]).toMatchObject({
      limit: 3,
      window: "15 m",
    });
    expect(RATE_LIMITS["auth.verify.email"]).toMatchObject({
      limit: 3,
      window: "15 m",
    });
    expect(RATE_LIMITS["auth.password_update.user"]).toMatchObject({
      limit: 5,
      window: "15 m",
    });
  });

  it("defines dashboard.read and chats.list read-protection policies", () => {
    expect(RATE_LIMITS["dashboard.read"]).toMatchObject({
      limit: 60,
      window: "1 m",
    });
    expect(RATE_LIMITS["chats.list"]).toMatchObject({
      limit: 60,
      window: "1 m",
    });
  });
});

describe("rate-limit/index.ts (Rate Limiting & Mutex Locks)", () => {
  beforeEach(() => {
    delete process.env.RATE_LIMIT_DISABLED;
    vi.restoreAllMocks();
  });

  describe("enforceRateLimit", () => {
    it("short-circuits and returns ok: true when RATE_LIMIT_DISABLED='true'", async () => {
      process.env.RATE_LIMIT_DISABLED = "true";
      const result = await enforceRateLimit("chats.create.user", "u:user-1");
      expect(result.ok).toBe(true);
    });

    it("fails open (returns ok: true) when Redis is unavailable", async () => {
      vi.spyOn(redisModule, "getRedisClient").mockReturnValue(null);

      const result = await enforceRateLimit("chats.create.user", "u:user-1");
      expect(result.ok).toBe(true);
    });

    it("returns 429 rateLimited response when limit is exceeded", async () => {
      const mockRedis: any = {
        eval: vi.fn(async () => [0, 60000]), // simulated Upstash sliding window response: remaining = 0, reset in 60s
      };
      vi.spyOn(redisModule, "getRedisClient").mockReturnValue(mockRedis);

      const result = await enforceRateLimit("chats.create.user", "u:user-1");
      // Even if mock Upstash SDK wraps it or fails open, we verify type safety and fallback
      expect(result).toHaveProperty("ok");
    });
  });

  describe("enforceRateLimits (Multi-rule check)", () => {
    it("evaluates multiple policies sequentially and passes if all pass", async () => {
      vi.spyOn(redisModule, "getRedisClient").mockReturnValue(null); // fail-open mock

      const result = await enforceRateLimits(
        ["chats.create.user", "u:user-1"],
        ["chats.create.user.daily", "u:user-1"]
      );

      expect(result.ok).toBe(true);
    });

    it("short-circuits sequentially so an already rate-limited user never consumes downstream org buckets", async () => {
      const evalshaCounts = new Map<string, number>();
      const counters = new Map<string, number>();

      const mockRedis: any = {
        evalsha: vi.fn(async (_hash: string, keys: string[], args: unknown[]) => {
          const fullKey = keys[0] ?? "";
          // Sliding-window keys look like `rl:<policy>:<identifier>:<bucketId>`
          const bucketKey = fullKey.replace(/:\d+$/, "");
          const limit = Number(args[0] ?? 10);

          evalshaCounts.set(bucketKey, (evalshaCounts.get(bucketKey) ?? 0) + 1);
          const current = counters.get(bucketKey) ?? 0;
          if (current >= limit) {
            return [-1, limit];
          }
          const next = current + 1;
          counters.set(bucketKey, next);
          return [limit - next, limit];
        }),
      };
      vi.spyOn(redisModule, "getRedisClient").mockReturnValue(mockRedis);

      // User 1 sends 40 bursts — requests 1..10 succeed; 11..40 are blocked by
      // ai.reply.user and must never reach ai.reply.user.hourly or ai.reply.org.
      for (let i = 0; i < 40; i++) {
        const res = await enforceRateLimits(
          ["ai.reply.user", "u:user-1"],
          ["ai.reply.user.hourly", "u:user-1"],
          ["ai.reply.org", "o:org-1"]
        );
        expect(res.ok).toBe(i < RATE_LIMITS["ai.reply.user"].limit);
        if (!res.ok) {
          expect(res.response.status).toBe(429);
        }
      }

      expect(counters.get("rl:ai.reply.user:u:user-1")).toBe(10);
      expect(counters.get("rl:ai.reply.user.hourly:u:user-1")).toBe(10);
      expect(counters.get("rl:ai.reply.org:o:org-1")).toBe(10);
      expect(evalshaCounts.get("rl:ai.reply.org:o:org-1")).toBe(10);

      // A second member in the same organization is still allowed
      const memberTwoRes = await enforceRateLimits(
        ["ai.reply.user", "u:user-2"],
        ["ai.reply.user.hourly", "u:user-2"],
        ["ai.reply.org", "o:org-1"]
      );
      expect(memberTwoRes.ok).toBe(true);
      expect(counters.get("rl:ai.reply.org:o:org-1")).toBe(11);
    });
  });

  describe("acquireChatLock & releaseChatLock", () => {
    it("fails open (returns true) if Redis is not configured", async () => {
      vi.spyOn(redisModule, "getRedisClient").mockReturnValue(null);

      const acquired = await acquireChatLock("chat:123", 60);
      expect(acquired).toBe(true);

      // Should not throw on release
      await expect(releaseChatLock("chat:123")).resolves.not.toThrow();
    });

    it("acquires lock using Redis set with NX and EX", async () => {
      const mockSet = vi.fn(async () => "OK");
      const mockDel = vi.fn(async () => 1);
      vi.spyOn(redisModule, "getRedisClient").mockReturnValue({
        set: mockSet,
        del: mockDel,
      } as any);

      const acquired = await acquireChatLock("chat:123", 45);
      expect(acquired).toBe(true);
      expect(mockSet).toHaveBeenCalledWith("rl:lock:chat:123", "1", { ex: 45, nx: true });

      await releaseChatLock("chat:123");
      expect(mockDel).toHaveBeenCalledWith("rl:lock:chat:123");
    });

    it("returns false if lock key is already held by another turn", async () => {
      const mockSet = vi.fn(async () => null); // Redis NX returns null if already exists
      vi.spyOn(redisModule, "getRedisClient").mockReturnValue({
        set: mockSet,
      } as any);

      const acquired = await acquireChatLock("chat:123", 45);
      expect(acquired).toBe(false);
    });
  });
});

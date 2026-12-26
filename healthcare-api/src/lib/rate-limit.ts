import type { Redis } from "ioredis";

export type RateLimiter = {
  /** Counts one attempt and returns true while the caller is within the limit. */
  allow(key: string, limit: number, windowSeconds: number): Promise<boolean>;
};

const COUNT = `
local n = redis.call("INCR", KEYS[1])
if n == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
return n`;

export function createMemoryRateLimiter(now = Date.now): RateLimiter {
  const windows = new Map<string, { count: number; endsAt: number }>();
  return {
    async allow(key, limit, windowSeconds) {
      if (windows.size > 10_000) for (const [name, { endsAt }] of windows) if (endsAt <= now()) windows.delete(name);
      const current = windows.get(key);
      const active = current && current.endsAt > now() ? current : { count: 0, endsAt: now() + windowSeconds * 1000 };
      active.count += 1;
      windows.set(key, active);
      return active.count <= limit;
    },
  };
}

/** Shared between API processes. If Redis is down, each process keeps its own count instead of allowing everything. */
export function createRedisRateLimiter(redis: Redis): RateLimiter {
  const fallback = createMemoryRateLimiter();
  return {
    async allow(key, limit, windowSeconds) {
      try {
        return Number(await redis.eval(COUNT, 1, `rate:${key}`, windowSeconds)) <= limit;
      } catch {
        return fallback.allow(key, limit, windowSeconds);
      }
    },
  };
}

import type { Redis } from "ioredis";

/** Keeps a text for a while, then forgets it. For things that may be lost without harm. */
export type TemporaryStore = {
  put(key: string, value: string, seconds: number): Promise<void>;
  get(key: string): Promise<string | null>;
};

/** Shared between API processes. */
export const createRedisStore = (redis: Redis): TemporaryStore => ({
  put: async (key, value, seconds) => void (await redis.set(`kept:${key}`, value, "EX", seconds)),
  get: (key) => redis.get(`kept:${key}`),
});

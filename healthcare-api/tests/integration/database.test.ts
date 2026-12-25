import { afterAll, describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, defaultPermissions, ROLE_KEYS, ROLES } from "../../src/modules/access/catalogue.js";
import { createRedis } from "../../src/lib/dependencies.js";
import { createLogger } from "../../src/lib/logger.js";
import { createRedisRateLimiter } from "../../src/lib/rate-limit.js";
import { createHarness } from "./support/harness.js";

const { db, close } = createHarness();
const redis = createRedis(process.env.REDIS_URL ?? "", createLogger("silent"));
afterAll(async () => {
  redis.disconnect();
  await close();
});

describe("database rights", () => {
  it("runs MySQL 8.4", async () => {
    const rows = await db.$queryRaw<{ version: string }[]>`SELECT VERSION() AS version`;
    expect(rows[0]?.version).toMatch(/^8\.4\./);
  });

  it("does not let the API account change the structure or read the migration history", async () => {
    await expect(db.$executeRawUnsafe("CREATE TABLE not_allowed (id INT)")).rejects.toThrow(/denied/i);
    await expect(db.$queryRawUnsafe("SELECT * FROM _prisma_migrations")).rejects.toThrow(/denied/i);
  });

  it.each(["audit_logs", "consents", "organisation_reviews", "product_approvals", "recalls", "stock_movements", "page_versions"])("lets the API add and read %s, but never change or delete it", async (table) => {
    await db.$queryRawUnsafe(`SELECT id FROM ${table} LIMIT 1`);
    await expect(db.$executeRawUnsafe(`UPDATE ${table} SET created_at = NOW()`)).rejects.toThrow(/denied/i);
    await expect(db.$executeRawUnsafe(`DELETE FROM ${table}`)).rejects.toThrow(/denied/i);
    await expect(db.$executeRawUnsafe(`TRUNCATE TABLE ${table}`)).rejects.toThrow(/denied/i);
  });
});

describe("roles and permissions in the database", () => {
  it("match the permission catalogue", async () => {
    const permissions = await db.permission.findMany();
    expect(permissions.map(({ key }) => key).sort()).toEqual([...ALL_PERMISSIONS].sort());
    const roles = await db.role.findMany({ include: { permissions: { include: { permission: true } } } });
    for (const key of ROLE_KEYS) {
      const role = roles.find((item) => item.key === key);
      expect(role).toMatchObject(ROLES[key]);
      expect(role?.permissions.map((item) => item.permission.key).sort()).toEqual([...defaultPermissions(key)].sort());
    }
  });
});

describe("rate limiter", () => {
  it("counts in Redis and keeps limiting when Redis is lost", async () => {
    if (redis.status !== "ready") await new Promise((resolve) => redis.once("ready", resolve));
    const limiter = createRedisRateLimiter(redis);
    const key = `test:${Date.now()}`;
    expect([await limiter.allow(key, 2, 10), await limiter.allow(key, 2, 10), await limiter.allow(key, 2, 10)]).toEqual([true, true, false]);
    expect(await redis.ttl(`rate:${key}`)).toBeGreaterThan(0);

    redis.disconnect();
    expect([await limiter.allow(key, 1, 10), await limiter.allow(key, 1, 10)]).toEqual([true, false]);
  });
});

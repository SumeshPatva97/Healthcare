import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../../src/config/env.js";
import { createDatabase, createRedis } from "../../src/lib/dependencies.js";
import { createLogger } from "../../src/lib/logger.js";

process.loadEnvFile(".env");
const env = loadEnv(process.env);
const database = createDatabase(env.DATABASE_URL);
const redis = createRedis(env.REDIS_URL, createLogger("silent"));
const KEY = "integration-test";

const clean = () => database.setting.deleteMany({ where: { key: KEY } });
beforeAll(clean);
afterAll(async () => {
  await clean();
  await database.$disconnect();
  redis.disconnect();
});

describe("local database and Redis", () => {
  it("runs MySQL 8.4", async () => {
    const rows = await database.$queryRaw<{ version: string }[]>`SELECT VERSION() AS version`;
    expect(rows[0]?.version).toMatch(/^8\.4\./);
  });

  it("saves a setting and rejects a duplicate key", async () => {
    await database.setting.create({ data: { key: KEY, value: { enabled: true } } });
    const saved = await database.setting.findUnique({ where: { key: KEY } });
    expect(saved?.value).toEqual({ enabled: true });
    await expect(database.setting.create({ data: { key: KEY, value: 1 } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("does not let the API account change the structure", async () => {
    await expect(database.$executeRawUnsafe("CREATE TABLE not_allowed (id INT)")).rejects.toThrow(/denied/i);
  });

  it("reaches Redis", async () => {
    if (redis.status !== "ready") await new Promise((resolve) => redis.once("ready", resolve));
    expect(await redis.ping()).toBe("PONG");
  });
});

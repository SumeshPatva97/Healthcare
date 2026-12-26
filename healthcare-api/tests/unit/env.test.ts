import { describe, expect, it } from "vitest";
import { loadEnv } from "../../src/config/env.js";

const valid = {
  STOREFRONT_ORIGIN: "http://localhost:3000/",
  ADMIN_ORIGIN: "http://localhost:3001",
  DATABASE_URL: "mysql://app:pw@127.0.0.1:3307/healtheasy",
  REDIS_URL: "redis://127.0.0.1:6379",
  SIGNING_KEY: "a".repeat(64),
  DATA_ENCRYPTION_KEY: "b".repeat(64),
  INTERNAL_API_KEY: "c".repeat(64),
};

describe("configuration", () => {
  it("applies defaults and normalises origins", () => {
    expect(loadEnv(valid)).toMatchObject({ PORT: 4000, STOREFRONT_ORIGIN: "http://localhost:3000" });
  });

  it("names every problem without printing the value", () => {
    const load = () => loadEnv({ ...valid, REDIS_URL: undefined, DATABASE_URL: "postgres://app:hunter2@db/x" });
    expect(load).toThrow(/DATABASE_URL/);
    expect(load).toThrow(/REDIS_URL/);
    expect(load).not.toThrow(/hunter2/);
  });

  it("refuses to run test adapters in production", () => {
    expect(() => loadEnv({ ...valid, NODE_ENV: "production" })).toThrow(/MESSAGE_ADAPTER.*\n.*DOCUMENT_ADAPTER/);
  });
});

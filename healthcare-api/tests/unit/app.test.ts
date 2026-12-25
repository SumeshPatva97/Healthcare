import { Writable } from "node:stream";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/http/app.js";
import { createLogger } from "../../src/lib/logger.js";

const up = async () => {};
const down = async () => {
  throw new Error("connect ECONNREFUSED mysql://user:hunter2@db");
};

function setup({ database = up, redis = up } = {}) {
  const logs: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logs.push(String(chunk));
      done();
    },
  });
  const app = createApp({
    logger: createLogger("info", stream),
    allowedOrigins: ["http://localhost:3000"],
    health: { database, redis },
  });
  return { app, logs };
}

describe("health", () => {
  it("reports ready when everything is reachable", async () => {
    const response = await request(setup().app).get("/v1/health/ready").expect(200);
    expect(response.body).toEqual({ status: "up", checks: { database: "up", redis: "up" } });
  });

  it("stays ready without Redis", async () => {
    const response = await request(setup({ redis: down }).app).get("/v1/health/ready").expect(200);
    expect(response.body.checks).toEqual({ database: "up", redis: "down" });
  });

  it("is not ready without the database and hides the reason", async () => {
    const response = await request(setup({ database: down }).app).get("/v1/health/ready").expect(503);
    expect(response.text).not.toContain("hunter2");
  });

  it("does not hang when a dependency never answers", async () => {
    const never = () => new Promise<void>(() => {});
    await request(setup({ database: never }).app).get("/v1/health/ready").expect(503);
  });
});

describe("errors", () => {
  it("uses the shared format with a matching request ID", async () => {
    const response = await request(setup().app).get("/v1/nothing").expect(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(response.body.error.requestId).toBe(response.headers["x-request-id"]);
  });

  it("rejects invalid JSON and oversized bodies", async () => {
    const { app } = setup();
    const invalid = await request(app).post("/v1/nothing").type("json").send("{oops").expect(400);
    expect(invalid.body.error.code).toBe("MALFORMED_REQUEST");
    const large = JSON.stringify({ text: "x".repeat(150_000) });
    const tooLarge = await request(app).post("/v1/nothing").type("json").send(large).expect(413);
    expect(tooLarge.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });
});

describe("browser and log safety", () => {
  it("allows only known origins", async () => {
    const { app } = setup();
    const known = await request(app).get("/v1/health/live").set("Origin", "http://localhost:3000");
    expect(known.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    const unknown = await request(app).get("/v1/health/live").set("Origin", "https://evil.example");
    expect(unknown.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("keeps cookies, tokens and query strings out of the logs", async () => {
    const { app, logs } = setup();
    await request(app)
      .get("/v1/health/live?email=person@example.com")
      .set("Cookie", "session=secret-cookie")
      .set("Authorization", "Bearer secret-token");
    expect(logs.join("")).toContain("/v1/health/live");
    expect(logs.join("")).not.toMatch(/secret-cookie|secret-token|person@example\.com/);
  });

  it("removes secret fields from logged objects", () => {
    const lines: string[] = [];
    const logger = createLogger("info", { write: (line: string) => void lines.push(line) });
    logger.info({ password: "p1", user: { otp: "123456", nested: { token: "t1" } } }, "test");
    expect(lines.join("")).not.toMatch(/"p1"|123456|"t1"/);
  });
});

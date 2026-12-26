import express, { type Request } from "express";
import { readFileSync } from "node:fs";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAnswerMemory } from "../../src/lib/answer-memory.js";
import { allRoutes } from "../../src/http/app.js";
import { errorHandler } from "../../src/http/error-handler.js";
import { z } from "../../src/http/openapi.js";
import { buildOpenApiDocument, buildRouter, type RouteDefinition } from "../../src/http/routes.js";
import { offlineServices } from "./support.js";

const route = (overrides: Partial<RouteDefinition>): RouteDefinition => ({
  method: "get",
  path: "/v1/store/example",
  summary: "Example",
  access: { kind: "public" },
  responses: { 200: { description: "OK", schema: z.object({}) } },
  handler: () => ({}),
  ...overrides,
});

describe("route access", () => {
  it("refuses to register a public admin route", () => {
    expect(() => buildRouter([route({ path: "/v1/admin/orders" })])).toThrow(/staff permission/);
  });

  it("refuses to register an unsigned webhook", () => {
    expect(() => buildRouter([route({ path: "/v1/webhooks/razorpay" })])).toThrow(/signature/);
  });

  it("limits own-account access to the login area", () => {
    expect(() => buildRouter([route({ path: "/v1/admin/orders", access: { kind: "staff-self" } })])).toThrow(/staff permission/);
    expect(() => buildRouter([route({ access: { kind: "staff", permission: "orders:read" } })])).toThrow(/outside/);
  });

  it("remembers only what anyone may read", () => {
    expect(() => buildRouter([route({ remember: true, access: { kind: "shopper" } })])).toThrow(/remembered/);
    expect(() => buildRouter([route({ remember: true, method: "post" })])).toThrow(/remembered/);
  });

  it("gives a remembered answer to visitors, and never to or from someone who is logged in", async () => {
    let asked = 0;
    const list = route({
      path: "/v1/store/things", access: { kind: "visitor" }, remember: true, query: z.object({ page: z.coerce.number().default(1) }),
      responses: { 200: { description: "ok", schema: z.object({ asked: z.number(), business: z.boolean() }) } },
      handler: ({ customer }: { customer: object | null }) => ({ asked: ++asked, business: customer !== null }),
    } as unknown as Partial<RouteDefinition>);
    const guard = { meta: () => ({ requestId: "1", ip: null, userAgent: null }), authorise: async (req: Request) => ({ customer: req.get("x-business") ? {} : null }), verify: () => ({}) };
    const app = express().use(buildRouter([list], guard, createAnswerMemory({ seconds: 10, most: 10 })));
    const ask = async (query = "", headers = {}) => (await request(app).get(`/v1/store/things${query}`).set(headers)).body;
    expect(await ask("", { "x-business": "1" })).toEqual({ asked: 1, business: true });
    expect(await ask()).toEqual({ asked: 2, business: false });
    // The same question, whatever else is in the address.
    expect(await ask("?page=1&other=x")).toEqual({ asked: 2, business: false });
    expect(await ask("", { "x-business": "1" })).toEqual({ asked: 3, business: true });
    expect(await ask("?page=2")).toEqual({ asked: 4, business: false });
  });

  it("removes fields that the response does not declare", async () => {
    const app = express();
    app.use(buildRouter([route({ responses: { 200: { description: "OK", schema: z.object({ name: z.string() }) } }, handler: () => ({ name: "A", passwordHash: "x" }) })]));
    const response = await request(app).get("/v1/store/example").expect(200);
    expect(response.body).toEqual({ name: "A" });
  });

  it("refuses duplicate routes", () => {
    expect(() => buildRouter([route({}), route({})])).toThrow(/twice/);
  });

  it("denies protected routes without running the handler", async () => {
    const handler = vi.fn();
    const app = express();
    app.use((req, _res, next) => {
      req.id = "test";
      next();
    });
    app.use(
      buildRouter([
        route({ path: "/v1/admin/orders", access: { kind: "staff", permission: "orders:read" }, handler }),
        route({ path: "/v1/store/account", access: { kind: "customer" }, handler }),
      ]),
    );
    app.use(errorHandler);
    await request(app).get("/v1/admin/orders").expect(401);
    await request(app).get("/v1/store/account").expect(401);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("OpenAPI file", () => {
  it("matches the code", () => {
    const current = buildOpenApiDocument(allRoutes(offlineServices()));
    const saved = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8"));
    expect(saved, "Run: npm run openapi").toEqual(JSON.parse(JSON.stringify(current)));
    const nullable = Object.entries(current.components?.schemas ?? {}).filter(([, schema]) => Array.isArray((schema as { type?: unknown }).type));
    expect(nullable.map(([name]) => name), "Use orNull() around a named schema instead of .nullable()").toEqual([]);
  });
});

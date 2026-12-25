import express from "express";
import { readFileSync } from "node:fs";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { allRoutes } from "../../src/http/app.js";
import { errorHandler } from "../../src/http/error-handler.js";
import { z } from "../../src/http/openapi.js";
import { buildOpenApiDocument, buildRouter, type RouteDefinition } from "../../src/http/routes.js";

const route = (overrides: Partial<RouteDefinition>): RouteDefinition => ({
  method: "get",
  path: "/v1/store/example",
  summary: "Example",
  access: { kind: "public" },
  responses: { 200: { description: "OK", schema: z.object({}) } },
  handler: (_req, res) => void res.json({}),
  ...overrides,
});

describe("route access", () => {
  it("refuses to register a public admin route", () => {
    expect(() => buildRouter([route({ path: "/v1/admin/orders" })])).toThrow(/staff permission/);
  });

  it("refuses to register an unsigned webhook", () => {
    expect(() => buildRouter([route({ path: "/v1/webhooks/razorpay" })])).toThrow(/signature/);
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
    const noop = async () => {};
    const current = buildOpenApiDocument(allRoutes({ database: noop, redis: noop }));
    const saved = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8"));
    expect(saved, "Run: npm run openapi").toEqual(JSON.parse(JSON.stringify(current)));
  });
});

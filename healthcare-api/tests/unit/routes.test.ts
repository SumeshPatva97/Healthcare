import express from "express";
import { readFileSync } from "node:fs";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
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

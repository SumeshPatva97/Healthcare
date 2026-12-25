import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import { Router, type Request, type Response } from "express";
import type { ZodType } from "zod";
import { AppError } from "../lib/errors.js";
import { z } from "./openapi.js";

type Area = "health" | "store" | "admin" | "webhooks";
type Action = "create" | "read" | "update" | "delete" | "export" | "approve" | "assign";

/** Who may call a route. There is no default, so forgetting it is a compile error. */
export type Access =
  | { kind: "public" }
  | { kind: "customer" }
  | { kind: "staff"; permission: `${string}:${Action}` }
  | { kind: "signature" };

export type RouteDefinition = {
  method: "get" | "post" | "put" | "patch" | "delete";
  path: `/v1/${Area}/${string}`;
  summary: string;
  access: Access;
  responses: Record<number, { description: string; schema: ZodType }>;
  handler: (req: Request, res: Response) => Promise<void> | void;
};

export const errorSchema = z
  .object({
    error: z.object({
      code: z.string(),
      message: z.string(),
      requestId: z.string(),
      fields: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
    }),
  })
  .openapi("Error");

const PUBLIC_ADMIN_ROUTES = new Set([
  "/v1/admin/auth/login",
  "/v1/admin/auth/two-factor",
  "/v1/admin/auth/accept-invite",
]);

export function assertSafeAccess({ method, path, access }: RouteDefinition): void {
  const name = `${method.toUpperCase()} ${path}`;
  if (path.startsWith("/v1/admin/") && access.kind !== "staff" && !PUBLIC_ADMIN_ROUTES.has(path)) {
    throw new Error(`${name} is an admin route and must declare a staff permission`);
  }
  if (path.startsWith("/v1/webhooks/") && access.kind !== "signature") {
    throw new Error(`${name} is a webhook and must verify a signature`);
  }
}

export function buildRouter(routes: RouteDefinition[]): Router {
  const router = Router();
  const seen = new Set<string>();

  for (const route of routes) {
    assertSafeAccess(route);
    const name = `${route.method} ${route.path}`;
    if (seen.has(name)) throw new Error(`Route registered twice: ${name}`);
    seen.add(name);

    const expressPath = route.path.replace(/\{(\w+)\}/g, ":$1");
    router[route.method](expressPath, async (req, res) => {
      // Login arrives in Phase 2. Until then every protected route is refused.
      if (route.access.kind !== "public") throw new AppError("UNAUTHENTICATED", "Please log in.");
      await route.handler(req, res);
    });
  }
  return router;
}

export function buildOpenApiDocument(routes: RouteDefinition[]) {
  const registry = new OpenAPIRegistry();
  registry.register("Error", errorSchema);

  for (const route of routes) {
    registry.registerPath({
      method: route.method,
      path: route.path,
      summary: route.summary,
      responses: Object.fromEntries(
        Object.entries(route.responses).map(([status, { description, schema }]) => [
          status,
          { description, content: { "application/json": { schema } } },
        ]),
      ),
    });
  }

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: "3.1.0",
    info: { title: "Healtheasy API", version: "0.1.0" },
  });
}

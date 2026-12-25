import { z } from "../../http/openapi.js";
import type { RouteDefinition } from "../../http/routes.js";
import type { HealthCheck } from "../../lib/dependencies.js";

const state = z.enum(["up", "down"]);

const liveSchema = z.object({ status: z.literal("up") }).openapi("Liveness");
const readySchema = z
  .object({ status: state, checks: z.object({ database: state, redis: state }) })
  .openapi("Readiness");

export type HealthChecks = { database: HealthCheck; redis: HealthCheck };

const TIMEOUT_MS = 3_000;

async function probe(check: HealthCheck): Promise<"up" | "down"> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Health check timed out")), TIMEOUT_MS);
  });
  try {
    await Promise.race([check(), timeout]);
    return "up";
  } catch {
    return "down";
  } finally {
    clearTimeout(timer);
  }
}

export function healthRoutes(checks: HealthChecks): RouteDefinition[] {
  return [
    {
      method: "get",
      path: "/v1/health/live",
      summary: "Is the API process running?",
      access: { kind: "public" },
      responses: { 200: { description: "Running", schema: liveSchema } },
      handler: (_req, res) => {
        res.json({ status: "up" });
      },
    },
    {
      method: "get",
      path: "/v1/health/ready",
      summary: "Can the API reach its database and Redis?",
      access: { kind: "public" },
      responses: {
        200: { description: "Ready. Redis may be down, because core data does not depend on it.", schema: readySchema },
        503: { description: "The database is unavailable", schema: readySchema },
      },
      handler: async (_req, res) => {
        const [database, redis] = await Promise.all([probe(checks.database), probe(checks.redis)]);
        res.status(database === "up" ? 200 : 503).json({ status: database, checks: { database, redis } });
      },
    },
  ];
}

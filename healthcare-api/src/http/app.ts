import { randomUUID } from "node:crypto";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { healthRoutes, type HealthChecks } from "../modules/health/routes.js";
import { errorHandler, notFound } from "./error-handler.js";
import { buildRouter, type RouteDefinition } from "./routes.js";

export type AppOptions = {
  logger: Logger;
  allowedOrigins: string[];
  health: HealthChecks;
};

export function allRoutes(health: HealthChecks): RouteDefinition[] {
  return [...healthRoutes(health)];
}

export function createApp({ logger, allowedOrigins, health }: AppOptions) {
  const app = express();
  app.disable("x-powered-by");

  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
      // Query strings and headers can hold personal data, so only the path is logged.
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          path: req.url.split("?")[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: allowedOrigins, credentials: true, exposedHeaders: ["X-Request-Id"] }));
  app.use(express.json({ limit: "100kb" }));

  app.use(buildRouter(allRoutes(health)));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

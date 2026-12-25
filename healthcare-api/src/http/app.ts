import { randomUUID } from "node:crypto";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Services } from "../lib/services.js";
import { customerAccountRoutes } from "../modules/customers/account-routes.js";
import { customerAuthRoutes } from "../modules/customers/auth-routes.js";
import { healthRoutes } from "../modules/health/routes.js";
import { organisationAdminRoutes } from "../modules/organisations/admin-routes.js";
import { businessApplicationRoutes } from "../modules/organisations/store-routes.js";
import { privacyAdminRoutes } from "../modules/privacy/admin-routes.js";
import { privacyStoreRoutes } from "../modules/privacy/store-routes.js";
import { staffAuthRoutes } from "../modules/staff/auth-routes.js";
import { employeeRoutes } from "../modules/staff/employee-routes.js";
import { roleRoutes } from "../modules/staff/role-routes.js";
import { errorHandler, notFound } from "./error-handler.js";
import { createGuard } from "./guard.js";
import { buildRouter, type RouteDefinition } from "./routes.js";

export function allRoutes(services: Services): RouteDefinition[] {
  return [
    healthRoutes,
    customerAuthRoutes,
    customerAccountRoutes,
    businessApplicationRoutes,
    privacyStoreRoutes,
    staffAuthRoutes,
    employeeRoutes,
    roleRoutes,
    organisationAdminRoutes,
    privacyAdminRoutes,
  ].flatMap((routes) => routes(services));
}

export function createApp(services: Services) {
  const app = express();
  app.disable("x-powered-by");

  app.use(
    pinoHttp({
      logger: services.logger,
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
  app.use((_req, res, next) => {
    // Answers depend on who is asking, so nothing is cached unless a route says so.
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  const { storefrontOrigin, adminOrigin } = services.config;
  app.use(cors({ origin: [storefrontOrigin, adminOrigin], credentials: true, exposedHeaders: ["X-Request-Id"] }));

  app.use(buildRouter(allRoutes(services), createGuard(services)));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

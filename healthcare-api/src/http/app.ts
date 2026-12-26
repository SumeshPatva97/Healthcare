import { randomUUID } from "node:crypto";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Services } from "../lib/services.js";
import { auditAdminRoutes } from "../modules/audit/admin-routes.js";
import { cartRoutes } from "../modules/cart/store-routes.js";
import { importRoutes } from "../modules/catalogue/import-routes.js";
import { productRoutes } from "../modules/catalogue/product-routes.js";
import { storeCatalogueRoutes } from "../modules/catalogue/store-routes.js";
import { taxonomyRoutes } from "../modules/catalogue/taxonomy-routes.js";
import { pageRoutes } from "../modules/cms/page-routes.js";
import { siteRoutes } from "../modules/cms/site-routes.js";
import { contentRoutes } from "../modules/cms/store-routes.js";
import { customerAccountRoutes } from "../modules/customers/account-routes.js";
import { customerAdminRoutes } from "../modules/customers/admin-routes.js";
import { customerAuthRoutes } from "../modules/customers/auth-routes.js";
import { deliveryRoutes } from "../modules/delivery/store-routes.js";
import { grievanceAdminRoutes } from "../modules/grievances/admin-routes.js";
import { grievanceStoreRoutes } from "../modules/grievances/store-routes.js";
import { healthRoutes } from "../modules/health/routes.js";
import { invoiceAdminRoutes } from "../modules/invoices/admin-routes.js";
import { leadAdminRoutes } from "../modules/leads/admin-routes.js";
import { leadStoreRoutes } from "../modules/leads/store-routes.js";
import { mediaRoutes } from "../modules/media/routes.js";
import { notificationAdminRoutes } from "../modules/notifications/admin-routes.js";
import { orderAdminRoutes } from "../modules/orders/admin-routes.js";
import { orderStoreRoutes } from "../modules/orders/store-routes.js";
import { organisationAdminRoutes } from "../modules/organisations/admin-routes.js";
import { businessApplicationRoutes } from "../modules/organisations/store-routes.js";
import { paymentAdminRoutes } from "../modules/payments/admin-routes.js";
import { webhookRoutes } from "../modules/payments/webhook-routes.js";
import { pricingRoutes } from "../modules/pricing/routes.js";
import { taxRoutes } from "../modules/pricing/tax-routes.js";
import { privacyAdminRoutes } from "../modules/privacy/admin-routes.js";
import { privacyStoreRoutes } from "../modules/privacy/store-routes.js";
import { quoteAdminRoutes } from "../modules/quotes/admin-routes.js";
import { quoteStoreRoutes } from "../modules/quotes/store-routes.js";
import { reportAdminRoutes } from "../modules/reports/admin-routes.js";
import { dashboardAdminRoutes } from "../modules/reports/dashboard-routes.js";
import { exportAdminRoutes } from "../modules/reports/export-routes.js";
import { returnAdminRoutes } from "../modules/returns/admin-routes.js";
import { returnStoreRoutes } from "../modules/returns/store-routes.js";
import { reviewAdminRoutes } from "../modules/reviews/admin-routes.js";
import { reviewStoreRoutes } from "../modules/reviews/store-routes.js";
import { settingsRoutes } from "../modules/settings/routes.js";
import { staffAuthRoutes } from "../modules/staff/auth-routes.js";
import { employeeRoutes } from "../modules/staff/employee-routes.js";
import { roleRoutes } from "../modules/staff/role-routes.js";
import { stockRoutes } from "../modules/stock/routes.js";
import { wishlistRoutes } from "../modules/wishlist/store-routes.js";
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
    storeCatalogueRoutes,
    contentRoutes,
    wishlistRoutes,
    reviewStoreRoutes,
    leadStoreRoutes,
    deliveryRoutes,
    staffAuthRoutes,
    employeeRoutes,
    roleRoutes,
    organisationAdminRoutes,
    privacyAdminRoutes,
    taxonomyRoutes,
    productRoutes,
    importRoutes,
    pricingRoutes,
    taxRoutes,
    stockRoutes,
    mediaRoutes,
    pageRoutes,
    siteRoutes,
    settingsRoutes,
    reviewAdminRoutes,
    leadAdminRoutes,
    customerAdminRoutes,
    cartRoutes,
    orderStoreRoutes,
    quoteStoreRoutes,
    returnStoreRoutes,
    grievanceStoreRoutes,
    orderAdminRoutes,
    paymentAdminRoutes,
    invoiceAdminRoutes,
    quoteAdminRoutes,
    returnAdminRoutes,
    grievanceAdminRoutes,
    notificationAdminRoutes,
    dashboardAdminRoutes,
    reportAdminRoutes,
    exportAdminRoutes,
    auditAdminRoutes,
    webhookRoutes,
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

  app.use(buildRouter(allRoutes(services), createGuard(services), services.memory));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

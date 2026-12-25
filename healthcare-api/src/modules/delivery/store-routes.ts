import { pincode } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Services } from "../../lib/services.js";

export function deliveryRoutes({ courier, logger }: Services): RouteDefinition[] {
  return [
    defineRoute({
      method: "get",
      path: "/v1/store/delivery-check",
      summary: "Whether a PIN code can be reached, and in about how many days",
      access: { kind: "public" },
      rateLimit: { limit: 60, windowSeconds: 600 },
      query: z.object({ pincode }),
      responses: {
        200: {
          description: "`UNKNOWN` means the delivery company could not be asked",
          schema: z.object({ status: z.enum(["DELIVERABLE", "NOT_DELIVERABLE", "UNKNOWN"]), minDays: z.number().nullable(), maxDays: z.number().nullable() }).openapi("DeliveryCheck"),
        },
      },
      async handler({ query }) {
        const none = { minDays: null, maxDays: null };
        try {
          const estimate = await courier.estimate(query.pincode);
          return estimate.deliverable ? { status: "DELIVERABLE", minDays: estimate.minDays, maxDays: estimate.maxDays } : { status: "NOT_DELIVERABLE", ...none };
        } catch (error) {
          logger.warn({ err: error }, "The delivery check failed");
          return { status: "UNKNOWN", ...none };
        }
      },
    }),
  ];
}

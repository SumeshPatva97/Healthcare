import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { Services } from "../../lib/services.js";
import { receiveCourierMessage } from "../orders/dispatch.js";
import { receiveMessage } from "./messages.js";

export function webhookRoutes(services: Services): RouteDefinition[] {
  return [
    defineRoute({
      method: "post",
      path: "/v1/webhooks/payments",
      summary: "Messages from the payment provider",
      access: { kind: "signature", from: "payments" },
      responses: { 204: { description: "Handled, or handled before" } },
      handler: ({ message }) => receiveMessage(services, message),
    }),
    defineRoute({
      method: "post",
      path: "/v1/webhooks/courier",
      summary: "Tracking messages from the delivery company",
      access: { kind: "signature", from: "courier" },
      responses: { 204: { description: "Handled, or handled before" } },
      handler: ({ message }) => receiveCourierMessage(services, message),
    }),
  ];
}

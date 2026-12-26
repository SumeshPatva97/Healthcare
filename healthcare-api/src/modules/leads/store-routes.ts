import { email, phone, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found } from "../access/actor.js";
import { receiveLead } from "./leads.js";

const SOURCES = { CONTACT: "CONTACT_FORM", PRODUCT: "PRODUCT_FORM", FEEDBACK: "FEEDBACK_FORM" } as const;

export function leadStoreRoutes({ db, rateLimiter }: Services): RouteDefinition[] {
  return [
    defineRoute({
      method: "post",
      path: "/v1/store/enquiries",
      summary: "Send a question or feedback to staff",
      access: { kind: "public" },
      rateLimit: { limit: 10, windowSeconds: 3600 },
      body: z
        .object({
          kind: z.enum(["CONTACT", "PRODUCT", "FEEDBACK"]),
          name: text(120),
          email,
          phone: phone.nullable(),
          message: text(3000),
          productId: publicId.nullable(),
          /** Hidden from people. Programs that fill in every box give themselves away here. */
          website: z.string().max(300),
        })
        .refine(({ kind, productId }) => (kind === "PRODUCT") === (productId !== null), { path: ["productId"], message: "Choose the product you are asking about." }),
      responses: { 202: { description: "Received" } },
      async handler({ body: { website, productId, kind, ...person } }) {
        if (website) return;
        if (!(await rateLimiter.allow(`enquiry:${person.email}`, 5, 86_400))) throw new AppError("RATE_LIMITED", "You have sent several messages today. We will answer them soon.");
        const product = productId ? found(await db.product.findFirst({ where: { publicId: productId, status: "PUBLISHED" } }), "product") : null;
        await busyTransaction(db, (tx) => receiveLead(tx, { ...person, source: SOURCES[kind], product }));
      },
    }),
  ];
}

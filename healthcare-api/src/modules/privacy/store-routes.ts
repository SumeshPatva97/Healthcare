import { dateTime, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { ConsentPurpose, DataRequestStatus, DataRequestType, type DataRequest } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { writeAudit } from "../audit/audit.js";
import { customerActor, lockCustomer } from "../customers/helpers.js";
import { currentConsents, recordConsents, type ConsentChoices } from "./consents.js";

const REPLY_WITHIN_MS = 30 * 24 * 60 * 60_000;

const consentsView = z
  .object({
    data: z.array(z.object({ purpose: z.enum(ConsentPurpose), granted: z.boolean(), version: z.string().nullable(), changedAt: dateTime.nullable() })),
  })
  .openapi("Consents");

const requestView = z
  .object({
    id: publicId,
    type: z.enum(DataRequestType),
    status: z.enum(DataRequestStatus),
    details: z.string().nullable(),
    resolution: z.string().nullable(),
    createdAt: dateTime,
    dueAt: dateTime,
    resolvedAt: dateTime.nullable(),
  })
  .openapi("PrivacyRequest");

const show = (row: DataRequest) => ({
  id: row.publicId,
  type: row.type,
  status: row.status,
  details: row.details,
  resolution: row.resolution,
  createdAt: row.createdAt.toISOString(),
  dueAt: row.dueAt.toISOString(),
  resolvedAt: row.resolvedAt?.toISOString() ?? null,
});

export function privacyStoreRoutes({ db }: Services): RouteDefinition[] {
  return [
    defineRoute({
      method: "get",
      path: "/v1/store/account/consents",
      summary: "What the customer has agreed to",
      access: { kind: "customer" },
      responses: { 200: { description: "The current choices", schema: consentsView } },
      handler: async ({ customer }) => ({ data: await currentConsents(db, customer.id) }),
    }),
    defineRoute({
      method: "put",
      path: "/v1/store/account/consents",
      summary: "Choose which marketing messages to receive",
      access: { kind: "customer" },
      body: z.object({ marketingEmail: z.boolean(), marketingSms: z.boolean() }),
      responses: { 200: { description: "The current choices", schema: consentsView } },
      handler: ({ customer, body, meta }) =>
        db.$transaction(async (tx) => {
          await lockCustomer(tx, customer.id);
          const before = await currentConsents(tx, customer.id);
          const wanted = { MARKETING_EMAIL: body.marketingEmail, MARKETING_SMS: body.marketingSms };
          const changed: ConsentChoices = Object.fromEntries(
            Object.entries(wanted).filter(([purpose, granted]) => before.find((row) => row.purpose === purpose)?.granted !== granted),
          );
          if (Object.keys(changed).length === 0) return { data: before };
          await recordConsents(tx, customer.id, "account", changed);
          await writeAudit(tx, meta, { actor: customerActor(customer), action: "customer.consents_changed", entity: { type: "customer", id: customer.publicId }, changes: changed });
          return { data: await currentConsents(tx, customer.id) };
        }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/privacy-requests",
      summary: "The customer's data requests",
      access: { kind: "customer" },
      responses: { 200: { description: "Newest first", schema: z.object({ data: z.array(requestView) }) } },
      async handler({ customer }) {
        const rows = await db.dataRequest.findMany({ where: { customerId: customer.id }, orderBy: { id: "desc" }, take: 50 });
        return { data: rows.map(show) };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/privacy-requests",
      summary: "Ask to see, correct or delete personal data",
      access: { kind: "customer" },
      body: z
        .object({ type: z.enum(DataRequestType, "Choose what you need."), details: z.string().trim().max(1000, "Use 1000 characters or fewer.").optional() })
        .refine(({ type, details }) => type !== "CORRECTION" || Boolean(details), { path: ["details"], message: "Tell us what needs correcting." }),
      responses: { 201: { description: "The saved request", schema: requestView } },
      handler: ({ customer, body, meta }) =>
        db.$transaction(async (tx) => {
          await lockCustomer(tx, customer.id);
          const open = await tx.dataRequest.findFirst({ where: { customerId: customer.id, type: body.type, status: "OPEN" } });
          if (open) throw new AppError("CONFLICT", "You already have an open request of this type.");
          const row = await tx.dataRequest.create({
            data: { customerId: customer.id, type: body.type, details: body.details || null, dueAt: new Date(Date.now() + REPLY_WITHIN_MS) },
          });
          await writeAudit(tx, meta, { actor: customerActor(customer), action: "privacy_request.created", entity: { type: "privacy_request", id: row.publicId }, changes: { type: body.type } });
          return show(row);
        }),
    }),
  ];
}

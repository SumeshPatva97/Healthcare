import { randomUUID } from "node:crypto";
import { dateTime, email, idParams, listOf, orNull, pageOf, pageQuery, phone, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, Reply, type RouteDefinition, type Shopper } from "../../http/routes.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { safeEqual } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found } from "../access/actor.js";
import { notify, notifyStaff } from "../notifications/notify.js";
import { accessKey, documentNumber, heldBy, keyQuery } from "../orders/holder.js";
import { readSetting } from "../settings/settings.js";
import { grievanceCategory, grievanceFields, lockGrievance, nextMonth, toFields } from "./grievances.js";

const summaryView = z.object(grievanceFields).openapi("ComplaintSummary");
const detailView = z
  .object({
    ...grievanceFields,
    order: orNull(z.object({ id: publicId, number: z.string() })),
    messages: z.array(z.object({ fromTeam: z.boolean(), body: z.string(), createdAt: dateTime })),
  })
  .openapi("Complaint");

const include = { order: true, messages: { where: { internal: false }, orderBy: { id: "asc" } } } satisfies Prisma.GrievanceInclude;
const toDetail = (row: Prisma.GrievanceGetPayload<{ include: typeof include }>) => ({
  ...toFields(row),
  order: row.order && { id: row.order.publicId, number: row.order.number },
  messages: row.messages.map(({ staffId, body, createdAt }) => ({ fromTeam: staffId !== null, body, createdAt: createdAt.toISOString() })),
});

const ACKNOWLEDGE_MS = 48 * 60 * 60_000;

export function grievanceStoreRoutes({ db, keys, rateLimiter }: Services): RouteDefinition[] {
  /** Limits a query to a complaint this person may open: their own, or a guest's with the key from its link. */
  const openedBy = ({ customer }: Shopper, id: string, key: string | undefined): Prisma.GrievanceWhereInput & { publicId: string } => {
    const ways: Prisma.GrievanceWhereInput[] = customer ? [{ customerId: customer.id }] : [];
    if (key && safeEqual(key, accessKey(keys, "grievance", id))) ways.push({ customerId: null });
    return { publicId: id, OR: ways.length ? ways : [{ id: 0n }] };
  };

  return [
    defineRoute({
      method: "get",
      path: "/v1/store/support",
      summary: "Who to contact, and the person responsible for complaints",
      access: { kind: "public" },
      responses: { 200: { description: "Empty where the owner has not filled it in", schema: z.object({ legalName: z.string(), email: z.string(), phone: z.string(), grievanceOfficer: z.string() }).openapi("Support") } },
      handler: () => readSetting(db, "business"),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/grievances",
      summary: "Send a complaint",
      access: { kind: "shopper" },
      rateLimit: { limit: 10, windowSeconds: 3600 },
      body: z.object({
        category: grievanceCategory,
        subject: text(200),
        // Leaves room for an order number in front of it.
        message: text(2900),
        name: text(120),
        email,
        phone: phone.nullable(),
        orderNumber: text(40).nullable(),
        /** Hidden from people. Programs that fill in every box give themselves away here. */
        website: z.string().max(300),
      }),
      responses: { 201: { description: "Received. A guest needs the key to open it again.", schema: z.object({ id: publicId, number: z.string(), key: z.string().nullable() }) } },
      async handler({ customer, body: { website, message, orderNumber, ...details } }) {
        const [id, number] = [randomUUID(), documentNumber("HC")];
        const answer = { id, number, key: customer ? null : accessKey(keys, "grievance", id) };
        if (website) return answer;
        if (!(await rateLimiter.allow(`grievance:${details.email}`, 5, 86_400))) throw new AppError("RATE_LIMITED", "You have sent several complaints today. We will answer them soon.");

        // A guest cannot prove here that an order is theirs, so its number only goes into the text for staff to check.
        const named = customer && orderNumber ? await db.order.findUnique({ where: { number: orderNumber.toUpperCase() } }) : null;
        const order = named && (await db.order.findFirst({ where: heldBy(keys, { customer, guest: null }, named.publicId, undefined) }));
        const now = new Date();
        await db.$transaction(async (tx) => {
          await tx.grievance.create({
            data: {
              ...details,
              publicId: id,
              number,
              customerId: customer?.id ?? null,
              orderId: order?.id ?? null,
              acknowledgeBy: new Date(now.getTime() + ACKNOWLEDGE_MS),
              resolveBy: nextMonth(now),
              messages: { create: { body: orderNumber && !order ? `Order number: ${orderNumber}\n\n${message}` : message } },
            },
          });
          await notify(tx, { template: "grievance.received", about: { grievance: id }, to: { email: details.email } });
          await notifyStaff(tx, { template: "staff.new_grievance", about: { grievance: id } });
        });
        return answer;
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/grievances",
      summary: "The customer's own complaints, newest first",
      access: { kind: "customer" },
      query: z.object({ page: pageQuery.page, pageSize: pageQuery.pageSize }),
      responses: { 200: { description: "Complaints", schema: listOf(summaryView) } },
      async handler({ customer, query }) {
        const { page, pageSize } = query;
        const where = { customerId: customer.id };
        const [rows, total] = await Promise.all([db.grievance.findMany({ where, orderBy: { id: "desc" }, ...pageOf(query) }), db.grievance.count({ where })]);
        return { data: rows.map(toFields), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/grievances/{id}",
      summary: "One complaint with its answers",
      access: { kind: "shopper" },
      params: idParams,
      query: keyQuery,
      responses: { 200: { description: "The complaint", schema: detailView } },
      handler: async ({ customer, guest, params, query }) =>
        toDetail(found(await db.grievance.findFirst({ where: openedBy({ customer, guest }, params.id, query.key), include }), "complaint")),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/grievances/{id}/messages",
      summary: "Reply to a complaint. A reply to a settled one opens it again.",
      access: { kind: "shopper" },
      rateLimit: { limit: 20, windowSeconds: 3600 },
      params: idParams,
      query: keyQuery,
      body: z.object({ message: text(3000) }),
      responses: { 201: { description: "Sent", schema: detailView } },
      handler: ({ customer, guest, params, query, body }) =>
        busyTransaction(db, async (tx) => {
          const row = await lockGrievance(tx, openedBy({ customer, guest }, params.id, query.key));
          const message = await tx.grievanceMessage.create({ data: { grievanceId: row.id, body: body.message } });
          // The month starts again, or a complaint opened late would be overdue at once.
          const reopened = row.status === "RESOLVED" && { resolvedAt: null, resolveBy: nextMonth(new Date()) };
          const saved = await tx.grievance.update({ where: { id: row.id }, data: { status: "OPEN", ...reopened }, include });
          await notifyStaff(tx, { template: "staff.new_grievance", about: { grievance: row.publicId }, key: String(message.id) });
          return new Reply(201, toDetail(saved));
        }),
    }),
  ];
}

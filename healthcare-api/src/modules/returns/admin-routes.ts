import { dateTime, day, idParams, listOf, optionalText, pageOf, pageQuery, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { ReturnReason, ReturnStatus, type Prisma } from "../../generated/prisma/client.js";
import { toDay } from "../../lib/dates.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found, staffActor } from "../access/actor.js";
import { assignedScope, can, type StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit, type RequestMeta } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { createDocumentLinks, documentLinkQuery, documentLinkView } from "../documents/links.js";
import { notify } from "../notifications/notify.js";
import { lockOrder } from "../orders/lifecycle.js";
import { orderInclude, paymentMethod, type FullOrder } from "../orders/views.js";
import { createRefund, refundable } from "../payments/refunds.js";
import { recordMovement } from "../stock/stock.js";

const summaryView = z
  .object({
    id: publicId,
    status: z.enum(ReturnStatus),
    reason: z.enum(ReturnReason),
    order: z.object({ id: publicId, number: z.string(), buyer: z.string() }),
    units: z.number(),
    createdAt: dateTime,
  })
  .openapi("ReturnSummary");
const detailView = summaryView
  .extend({
    details: z.string(),
    email: z.string(),
    phone: z.string(),
    paymentMethod,
    deliveredAt: dateTime.nullable(),
    items: z.array(
      z.object({
        itemId: publicId,
        name: z.string(),
        sku: z.string(),
        quantity: z.number(),
        orderedQuantity: z.number(),
        /** Units whose price can still be given back. */
        refundableQuantity: z.number(),
        /** The batches that were sent. Returned units go back to these. */
        batches: z.array(z.object({ batchNumber: z.string(), expiresOn: day, sent: z.number(), returned: z.number() })),
      }),
    ),
    photos: z.array(z.object({ id: publicId })),
    /** What the buyer was told. */
    decisionNote: z.string().nullable(),
    decidedBy: z.string().nullable(),
    decidedAt: dateTime.nullable(),
    needsPickup: z.boolean().nullable(),
    completedAt: dateTime.nullable(),
    inspections: z.array(z.object({ itemId: publicId, batchNumber: z.string(), sellable: z.number(), discarded: z.number(), note: z.string().nullable(), by: z.string(), createdAt: dateTime })),
    /** The delivery charge that can still be given back, with GST. */
    refundableShippingPaise: z.number(),
    refunds: z.array(z.object({ id: publicId, amountPaise: z.number(), status: z.enum(["REQUESTED", "APPROVED", "COMPLETED", "REJECTED"]) })),
  })
  .openapi("Return");

const include = {
  order: { include: { ...orderInclude, customer: { select: { name: true } } } },
  decidedBy: { select: { name: true } },
  items: {
    include: {
      orderItem: { include: { batches: { include: { level: { include: { batch: true } } }, orderBy: { id: "asc" } } } },
      inspections: { include: { level: { include: { batch: true } }, staff: { select: { name: true } } }, orderBy: { id: "asc" } },
    },
    orderBy: { id: "asc" },
  },
  photos: { orderBy: { id: "asc" } },
  refunds: { orderBy: { id: "asc" } },
} satisfies Prisma.ReturnRequestInclude;
type FullReturn = Prisma.ReturnRequestGetPayload<{ include: typeof include }>;

const iso = (date: Date | null) => date?.toISOString() ?? null;
type SummaryRow = Pick<FullReturn, "publicId" | "status" | "reason" | "createdAt"> & {
  items: { quantity: number }[];
  order: Pick<FullOrder, "publicId" | "number" | "businessName" | "email"> & { customer: { name: string } | null };
};
const showSummary = ({ order, ...row }: SummaryRow) => ({
  id: row.publicId,
  status: row.status,
  reason: row.reason,
  order: { id: order.publicId, number: order.number, buyer: order.businessName ?? order.customer?.name ?? order.email },
  units: row.items.reduce((sum, { quantity }) => sum + quantity, 0),
  createdAt: row.createdAt.toISOString(),
});

/** Units of each sent batch that have already come back, in any return of the order. */
async function returnedByLevel(tx: Transaction, orderId: bigint): Promise<Map<string, number>> {
  const rows = await tx.returnInspection.findMany({ where: { returnItem: { returnRequest: { orderId } } }, include: { returnItem: true } });
  const units = new Map<string, number>();
  for (const { returnItem, levelId, sellable, discarded } of rows) {
    const key = `${returnItem.orderItemId}:${levelId}`;
    units.set(key, (units.get(key) ?? 0) + sellable + discarded);
  }
  return units;
}

async function show(tx: Transaction, row: FullReturn) {
  const returned = await returnedByLevel(tx, row.orderId);
  const left = refundable(row.order);
  return {
    ...showSummary(row),
    details: row.details,
    email: row.order.email,
    phone: row.order.phone,
    paymentMethod: row.order.paymentMethod,
    deliveredAt: iso(row.order.deliveredAt),
    items: row.items.map(({ orderItem, quantity }) => ({
      itemId: orderItem.publicId,
      name: `${orderItem.productName}, ${orderItem.variantName}`,
      sku: orderItem.sku,
      quantity,
      orderedQuantity: orderItem.quantity,
      refundableQuantity: left.find(({ item }) => item === orderItem.publicId)?.quantity ?? 0,
      batches: orderItem.batches.map(({ level, levelId, quantity: sent }) => ({
        batchNumber: level.batch.batchNumber,
        expiresOn: toDay(level.batch.expiresOn),
        sent,
        returned: returned.get(`${orderItem.id}:${levelId}`) ?? 0,
      })),
    })),
    photos: row.photos.map(({ publicId: id }) => ({ id })),
    decisionNote: row.decisionNote,
    decidedBy: row.decidedBy?.name ?? null,
    decidedAt: iso(row.decidedAt),
    needsPickup: row.needsPickup,
    completedAt: iso(row.completedAt),
    inspections: row.items.flatMap(({ orderItem, inspections }) =>
      inspections.map(({ level, staff, sellable, discarded, note, createdAt }) => ({ itemId: orderItem.publicId, batchNumber: level.batch.batchNumber, sellable, discarded, note, by: staff.name, createdAt: createdAt.toISOString() })),
    ),
    refundableShippingPaise: left.find(({ item }) => item === null)?.amountPaise ?? 0,
    refunds: row.refunds.map(({ publicId: id, amountPaise, status }) => ({ id, amountPaise, status })),
  };
}

const units = z.number().int().min(0).max(1_000_000);
const inspectionInput = z
  .object({
    itemId: publicId,
    /** Can be sold again. */
    sellable: units,
    discarded: units,
    /** Needed when more than one batch was sent. */
    batchNumber: z.string().trim().max(60).optional(),
    note: optionalText(500),
  })
  .refine(({ sellable, discarded }) => sellable + discarded > 0, { path: ["sellable"], message: "Enter how many units came back." });
type Inspection = z.output<typeof inspectionInput>;

/** Finds the batch behind each line, and checks that exactly the returned units are accounted for. */
function planInspections(row: FullReturn, inspections: Inspection[], returned: Map<string, number>) {
  const planned = inspections.map((line, index) => {
    const item = row.items.find(({ orderItem }) => orderItem.publicId === line.itemId);
    if (!item) throw fieldError(`inspections.${index}.itemId`, "This product is not part of the return.");
    const { batches } = item.orderItem;
    if (!line.batchNumber && batches.length > 1) throw fieldError(`inspections.${index}.batchNumber`, "Choose the batch printed on the pack.");
    const batch = line.batchNumber ? batches.find(({ level }) => level.batch.batchNumber === line.batchNumber) : batches[0];
    if (!batch) throw fieldError(`inspections.${index}.batchNumber`, "This batch was not sent with this order.");
    const key = `${item.orderItemId}:${batch.levelId}`;
    const total = (returned.get(key) ?? 0) + line.sellable + line.discarded;
    if (total > batch.quantity) throw fieldError(`inspections.${index}.batchNumber`, `Only ${batch.quantity} units of this batch were sent.`);
    returned.set(key, total);
    return { ...line, returnItemId: item.id, levelId: batch.levelId };
  });
  for (const { id, quantity, orderItem } of row.items) {
    const counted = planned.filter(({ returnItemId }) => returnItemId === id).reduce((sum, { sellable, discarded }) => sum + sellable + discarded, 0);
    if (counted !== quantity) throw new AppError("CONFLICT", `${orderItem.productName}: ${quantity} units are being returned, but ${counted} were inspected.`);
  }
  // Always the same order, so two returns with the same batches do not wait for each other.
  return planned.sort((a, b) => (a.levelId < b.levelId ? -1 : 1));
}

export function returnAdminRoutes(services: Services): RouteDefinition[] {
  const { db } = services;
  const links = createDocumentLinks(services);
  const photoParams = z.object({ id: publicId, photoId: publicId });

  const find = async (tx: Transaction, staff: StaffPrincipal, id: string): Promise<FullReturn> =>
    found(await tx.returnRequest.findFirst({ where: { publicId: id, order: assignedScope(staff) }, include }), "return");
  const photoOf = (row: FullReturn, id: string) => found(row.photos.find((photo) => photo.publicId === id), "photo");

  type Caller = { staff: StaffPrincipal; meta: RequestMeta; params: { id: string } };
  type Change = { action: string; data: Prisma.ReturnRequestUncheckedUpdateInput; changes: Record<string, unknown> };

  /** Locks the order, changes a return this employee may see, and records it. */
  const change = ({ staff, meta, params }: Caller, plan: (tx: Transaction, row: FullReturn, order: FullOrder) => Promise<Change>) =>
    busyTransaction(db, async (tx) => {
      const order = await lockOrder(tx, { returns: { some: { publicId: params.id } }, ...assignedScope(staff) });
      const row = await find(tx, staff, params.id);
      const { action, data, changes } = await plan(tx, row, order);
      await tx.returnRequest.update({ where: { id: row.id }, data });
      await writeAudit(tx, meta, { actor: staffActor(staff), action, entity: { type: "return", id: row.publicId }, changes: { order: order.number, ...changes } });
      return show(tx, await find(tx, staff, params.id));
    });

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/returns",
      summary: "List returns, newest first",
      access: { kind: "staff", permission: "returns:read" },
      query: z.object({ ...pageQuery, status: z.enum(ReturnStatus).optional() }),
      responses: { 200: { description: "Returns of orders the caller may see", schema: listOf(summaryView) } },
      async handler({ staff, query }) {
        const { q, status, page, pageSize } = query;
        const where: Prisma.ReturnRequestWhereInput = {
          AND: [
            { order: assignedScope(staff) },
            status ? { status } : {},
            q ? { order: { OR: [{ number: { contains: q } }, { email: { contains: q } }, { phone: { contains: q } }, { businessName: { contains: q } }] } } : {},
          ],
        };
        const withOrder = { order: { include: { customer: { select: { name: true } } } }, items: { select: { quantity: true } } } as const;
        const [rows, total] = await Promise.all([
          db.returnRequest.findMany({ where, include: withOrder, orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...pageOf(query) }),
          db.returnRequest.count({ where }),
        ]);
        return { data: rows.map(showSummary), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/returns/{id}",
      summary: "One return with its photos, batches and refunds",
      access: { kind: "staff", permission: "returns:read" },
      params: idParams,
      responses: { 200: { description: "The return", schema: detailView } },
      handler: async ({ staff, params }) => show(db, await find(db, staff, params.id)),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/returns/{id}/approve",
      summary: "Agree to a return, with or without picking up the goods",
      access: { kind: "staff", permission: "returns:approve" },
      params: idParams,
      body: z.object({ note: optionalText(1000), needsPickup: z.boolean() }),
      responses: { 200: { description: "Approved", schema: detailView } },
      handler: ({ body: { note, needsPickup }, ...caller }) =>
        change(caller, async (tx, row, order) => {
          if (row.status !== "REQUESTED") throw new AppError("CONFLICT", "This return has already been decided. Refresh the page.");
          const steps = needsPickup ? "Please keep the goods packed. We will arrange the pickup and pay for it." : "You do not have to send the goods back.";
          await notify(tx, { template: "return.approved", about: { order: order.publicId }, key: row.publicId, to: { email: order.email }, extra: { reason: [steps, note].filter(Boolean).join(" ") } });
          return {
            action: "return.approved",
            data: { status: "APPROVED", decisionNote: note, needsPickup, decidedById: caller.staff.id, decidedAt: new Date() },
            changes: { status: { from: row.status, to: "APPROVED" }, needsPickup },
          };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/returns/{id}/reject",
      summary: "Refuse a return, or close an approved one whose goods never came back",
      access: { kind: "staff", permission: "returns:approve" },
      params: idParams,
      body: z.object({ note: text(1000) }),
      responses: { 200: { description: "Rejected", schema: detailView } },
      handler: ({ body: { note }, ...caller }) =>
        change(caller, async (tx, row, order) => {
          if (row.status !== "REQUESTED" && row.status !== "APPROVED") throw new AppError("CONFLICT", "This return is already closed. Refresh the page.");
          await notify(tx, { template: "return.rejected", about: { order: order.publicId }, key: row.publicId, to: { email: order.email }, extra: { reason: note } });
          return {
            action: "return.rejected",
            data: { status: "REJECTED", decisionNote: note, decidedById: caller.staff.id, decidedAt: new Date(), destinationEncrypted: null },
            changes: { status: { from: row.status, to: "REJECTED" } },
          };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/returns/{id}/complete",
      summary: "Record the inspection, put sellable units back in stock and start the refund",
      access: { kind: "staff", permission: "returns:update" },
      params: idParams,
      body: z.object({
        /** Every returned unit when the goods came back, and none when they did not have to. */
        inspections: z.array(inspectionInput).max(200),
        /** Nothing chosen closes the return without a refund. */
        refund: z.object({ items: z.array(z.object({ itemId: publicId, quantity: z.number().int().min(1) })).max(200), shipping: z.boolean() }),
      }),
      responses: { 200: { description: "Completed. The refund may wait for a second person.", schema: detailView } },
      handler: ({ body: { inspections, refund }, ...caller }) =>
        change(caller, async (tx, row, order) => {
          const { staff } = caller;
          if (row.status !== "APPROVED") throw new AppError("CONFLICT", "Only an approved return can be completed. Refresh the page.");
          if (!row.needsPickup && inspections.length) throw new AppError("CONFLICT", "These goods did not have to come back, so there is nothing to inspect.");

          const planned = row.needsPickup ? planInspections(row, inspections, await returnedByLevel(tx, order.id)) : [];
          for (const { returnItemId, levelId, sellable, discarded, note } of planned) {
            await tx.returnInspection.create({ data: { returnItemId, levelId, sellable, discarded, note, staffId: staff.id } });
            if (sellable) await recordMovement(tx, { levelId, type: "RETURN", quantity: sellable, reason: "Returned and inspected", reference: order.number, staffId: staff.id });
          }

          const items = refund.items.map(({ itemId, quantity }, index) => {
            const item = row.items.find(({ orderItem }) => orderItem.publicId === itemId);
            if (!item) throw fieldError(`refund.items.${index}.itemId`, "This product is not part of the return.");
            if (quantity > item.quantity) throw fieldError(`refund.items.${index}.quantity`, `Only ${item.quantity} units are being returned.`);
            return { orderItemId: item.orderItemId, quantity };
          });
          if (new Set(items.map(({ orderItemId }) => orderItemId)).size !== items.length) throw fieldError("refund.items", "List each product once.");
          const paidBack =
            items.length || refund.shipping
              ? await createRefund(tx, {
                  order,
                  reason: `Return: ${row.reason.toLowerCase().replaceAll("_", " ")}`,
                  items,
                  shipping: refund.shipping,
                  requestedBy: staff,
                  needsApproval: !can(staff, "refunds:create"),
                  returnRequestId: row.id,
                  destinationEncrypted: row.destinationEncrypted,
                })
              : null;
          return {
            action: "return.completed",
            // The refund keeps its own copy of where to send the money.
            data: { status: "COMPLETED", completedAt: new Date(), destinationEncrypted: null },
            changes: {
              status: { from: row.status, to: "COMPLETED" },
              sellable: planned.reduce((sum, { sellable }) => sum + sellable, 0),
              discarded: planned.reduce((sum, { discarded }) => sum + discarded, 0),
              refund: paidBack && { id: paidBack.publicId, amountPaise: paidBack.amountPaise },
            },
          };
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/returns/{id}/photos/{photoId}/link",
      summary: "Create a one-minute link to a photo, for the caller only",
      access: { kind: "staff", permission: "returns:read" },
      params: photoParams,
      responses: { 200: { description: "The link. Opening it is recorded.", schema: documentLinkView } },
      handler: ({ staff, params, meta }) =>
        db.$transaction(async (tx) => {
          photoOf(await find(tx, staff, params.id), params.photoId);
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "return.photo_opened", entity: { type: "return", id: params.id }, changes: { photo: params.photoId } });
          return links.create(staff, params.photoId, `/v1/admin/returns/${params.id}/photos/${params.photoId}/content`);
        }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/returns/{id}/photos/{photoId}/content",
      summary: "Download a photo through its link",
      access: { kind: "staff", permission: "returns:read" },
      params: photoParams,
      query: documentLinkQuery,
      responses: { 200: { description: "The file" } },
      async handler({ staff, params, query, res }) {
        const row = await find(db, staff, params.id);
        const photo = photoOf(row, params.photoId);
        const fileName = `${row.order.number}-photo-${row.photos.indexOf(photo) + 1}.${photo.mimeType === "image/png" ? "png" : "jpg"}`;
        return links.open(staff, { ...photo, fileName }, query, res);
      },
    }),
  ];
}

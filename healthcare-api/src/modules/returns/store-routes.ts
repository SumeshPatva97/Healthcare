import { dateTime, idParams, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { ReturnReason, ReturnStatus, type Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found } from "../access/actor.js";
import { fieldError } from "../customers/helpers.js";
import { checkDocument, storeDocument } from "../documents/upload.js";
import { notify, notifyStaff } from "../notifications/notify.js";
import { heldBy, keyQuery } from "../orders/holder.js";
import { lockOrder } from "../orders/lifecycle.js";
import type { FullOrder } from "../orders/views.js";
import { encryptDestination, refundDestination } from "../payments/destination.js";
import { readSetting } from "../settings/settings.js";
import { MAX_PHOTOS, usablePhotosFrom } from "./photos.js";
import { returnUntil } from "./rules.js";

const returnView = z
  .object({
    id: publicId,
    status: z.enum(ReturnStatus),
    reason: z.enum(ReturnReason),
    details: z.string(),
    items: z.array(z.object({ itemId: publicId, name: z.string(), quantity: z.number() })),
    photoCount: z.number(),
    /** What staff told the buyer. */
    note: z.string().nullable(),
    /** Empty until staff have decided. */
    needsPickup: z.boolean().nullable(),
    createdAt: dateTime,
    completedAt: dateTime.nullable(),
  })
  .openapi("StoreReturn");

const include = { items: { include: { orderItem: true }, orderBy: { id: "asc" } }, photos: { select: { id: true } } } satisfies Prisma.ReturnRequestInclude;
const show = (row: Prisma.ReturnRequestGetPayload<{ include: typeof include }>) => ({
  ...row,
  id: row.publicId,
  items: row.items.map(({ orderItem, quantity }) => ({ itemId: orderItem.publicId, name: `${orderItem.productName}, ${orderItem.variantName}`, quantity })),
  photoCount: row.photos.length,
  note: row.decisionNote,
  createdAt: row.createdAt.toISOString(),
  completedAt: row.completedAt?.toISOString() ?? null,
});

const returnInput = z.object({
  reason: z.enum(ReturnReason, "Choose what is wrong."),
  details: text(2000),
  items: z
    .array(z.object({ itemId: publicId, quantity: z.number().int().min(1) }))
    .min(1, "Choose the products you want to return.")
    .max(200)
    .refine((items) => new Set(items.map(({ itemId }) => itemId)).size === items.length, "List each product once."),
  photoIds: z.array(publicId).min(1, "Add at least one photo.").max(MAX_PHOTOS, `Add up to ${MAX_PHOTOS} photos.`).transform((ids) => [...new Set(ids)]),
  /** Where to send the money when the order was not paid online. */
  destination: refundDestination.nullable(),
});

async function assertReturnable(tx: Transaction, order: Pick<FullOrder, "status" | "deliveredAt">) {
  if (order.status !== "DELIVERED" || !order.deliveredAt) throw new AppError("CONFLICT", "You can ask for a return after the order has been delivered.");
  const { returnDays } = await readSetting(tx, "checkout");
  if (returnUntil(order.deliveredAt, returnDays) < new Date()) throw new AppError("CONFLICT", "The time to return this order has passed. Contact us if something is wrong.");
}

export function returnStoreRoutes(services: Services): RouteDefinition[] {
  const { db, documents, keys } = services;

  return [
    defineRoute({
      method: "post",
      path: "/v1/store/orders/{id}/return-photos",
      summary: "Add a JPEG or PNG photo for a return, up to 5 MB",
      access: { kind: "shopper" },
      rateLimit: { limit: 60, windowSeconds: 3600 },
      rawBodyLimit: "5mb",
      params: idParams,
      query: keyQuery,
      responses: { 201: { description: "Use the ID in the return. Photos that are not used are removed after a day.", schema: z.object({ id: publicId }) } },
      async handler({ customer, guest, params, query, req }) {
        const file = checkDocument(req.body, "photo");
        if (!file.mimeType.startsWith("image/")) throw fieldError("file", "Use a JPEG or PNG photo.");
        const where = heldBy(keys, { customer, guest }, params.id, query.key);
        await assertReturnable(db, found(await db.order.findFirst({ where }), "order"));

        // The file is saved first, so a record never points to a missing file.
        const { storageKey, mimeType } = await storeDocument(services, file);
        try {
          const { photo, replaced } = await busyTransaction(db, async (tx) => {
            const order = await lockOrder(tx, where);
            // Someone who starts again must not be stuck with the photos of the first try.
            const unused = await tx.returnPhoto.findMany({ where: { orderId: order.id, returnRequestId: null }, orderBy: { id: "desc" } });
            const oldest = unused.slice(MAX_PHOTOS - 1);
            await tx.returnPhoto.deleteMany({ where: { id: { in: oldest.map(({ id }) => id) } } });
            return { photo: await tx.returnPhoto.create({ data: { orderId: order.id, storageKey, mimeType } }), replaced: oldest };
          });
          for (const { storageKey: old } of replaced) await documents.delete(old);
          return { id: photo.publicId };
        } catch (error) {
          await documents.delete(storageKey);
          throw error;
        }
      },
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/orders/{id}/return-photos/{photoId}",
      summary: "Remove a photo that has not been sent yet",
      access: { kind: "shopper" },
      params: z.object({ id: publicId, photoId: publicId }),
      query: keyQuery,
      responses: { 204: { description: "Removed" } },
      async handler({ customer, guest, params, query }) {
        const storageKey = await busyTransaction(db, async (tx) => {
          const order = await lockOrder(tx, heldBy(keys, { customer, guest }, params.id, query.key));
          const photo = found(await tx.returnPhoto.findFirst({ where: { publicId: params.photoId, orderId: order.id, returnRequestId: null } }), "photo");
          await tx.returnPhoto.delete({ where: { id: photo.id } });
          return photo.storageKey;
        });
        await documents.delete(storageKey);
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/orders/{id}/returns",
      summary: "Ask to return damaged, wrong, defective or expired products",
      access: { kind: "shopper" },
      rateLimit: { limit: 20, windowSeconds: 3600 },
      params: idParams,
      query: keyQuery,
      body: returnInput,
      responses: { 201: { description: "The request. Sending the same one twice returns the first.", schema: returnView } },
      async handler({ customer, guest, params, query, body }) {
        const { reason, details, items, photoIds } = body;
        return busyTransaction(db, async (tx) => {
          const order = await lockOrder(tx, heldBy(keys, { customer, guest }, params.id, query.key));
          const photos = await tx.returnPhoto.findMany({ where: { publicId: { in: photoIds }, orderId: order.id }, include: { returnRequest: { include } } });

          // Photos belong to one return, so a second click is recognised by them.
          const earlier = photos[0]?.returnRequest;
          const same = (row: NonNullable<typeof earlier>) =>
            row.details === details && row.reason === reason && row.items.length === items.length &&
            items.every(({ itemId, quantity }) => row.items.some((item) => item.orderItem.publicId === itemId && item.quantity === quantity));
          if (earlier && photos.length === photoIds.length && photos.every(({ returnRequestId }) => returnRequestId === earlier.id) && same(earlier)) return show(earlier);

          await assertReturnable(tx, order);
          if (photos.length !== photoIds.length || photos.some(({ returnRequestId, createdAt }) => returnRequestId !== null || createdAt < usablePhotosFrom())) {
            throw fieldError("photoIds", "Some photos are no longer available. Add them again.");
          }
          const returned = await tx.returnItem.groupBy({ by: ["orderItemId"], where: { returnRequest: { orderId: order.id, status: { not: "REJECTED" } } }, _sum: { quantity: true } });
          const chosen = items.map(({ itemId, quantity }, index) => {
            const item = order.items.find((row) => row.publicId === itemId);
            if (!item) throw fieldError(`items.${index}.itemId`, "This product is not part of the order.");
            const left = item.quantity - (returned.find(({ orderItemId }) => orderItemId === item.id)?._sum.quantity ?? 0);
            if (quantity > left) throw fieldError(`items.${index}.quantity`, left > 0 ? `You can return up to ${left} of this product.` : "All units of this product are already being returned.");
            return { orderItemId: item.id, quantity };
          });
          const online = order.paymentMethod === "ONLINE";
          if (!online && !body.destination) throw fieldError("destination", "Tell us where to send your refund.");

          const request = await tx.returnRequest.create({
            data: {
              orderId: order.id,
              reason,
              details,
              destinationEncrypted: online ? null : encryptDestination(keys, order.publicId, body.destination!),
              items: { create: chosen },
              photos: { connect: photos.map(({ id }) => ({ id })) },
            },
            include,
          });
          const about = { order: order.publicId };
          await notify(tx, { template: "return.requested", about, key: request.publicId, to: { email: order.email } });
          await notifyStaff(tx, { template: "staff.new_return", about, key: request.publicId });
          return show(request);
        });
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/orders/{id}/returns",
      summary: "Returns of one order, newest first",
      access: { kind: "shopper" },
      params: idParams,
      query: keyQuery,
      responses: { 200: { description: "Returns with their status", schema: z.object({ data: z.array(returnView) }) } },
      async handler({ customer, guest, params, query }) {
        const order = found(await db.order.findFirst({ where: heldBy(keys, { customer, guest }, params.id, query.key) }), "order");
        const rows = await db.returnRequest.findMany({ where: { orderId: order.id }, include, orderBy: { id: "desc" } });
        return { data: rows.map(show) };
      },
    }),
  ];
}
